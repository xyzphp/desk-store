package build

import (
	"crypto/ed25519"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/xyzphp/desk-store/pkg/appspec"
)

// SignOptions 控制签名。
type SignOptions struct {
	OutDir     string
	PrivateKey string // base64 编码的 32 字节种子
	ConfigPath string // 外部应用登记配置，默认为 store.config.json
	// RequireConfigured 要求签名公钥已写入 store.config.json；发布时开启，
	// 本地联调时关闭，签名公钥会追加到输出的 store.json。
	RequireConfigured bool
}

// Sign 为输出目录中所有未签名的版本签名，并校验已有签名。
func Sign(options SignOptions) (int, error) {
	private, err := appspec.ParsePrivateKey(options.PrivateKey)
	if err != nil {
		return 0, err
	}
	public := private.Public().(ed25519.PublicKey)
	apiDir := APIDir(options.OutDir)
	var info appspec.StoreInfo
	if err := readJSON(filepath.Join(apiDir, "store.json"), &info); err != nil {
		return 0, err
	}
	if options.ConfigPath == "" {
		options.ConfigPath = "store.config.json"
	}
	config, err := LoadConfig(options.ConfigPath)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return 0, err
	}
	keyID := appspec.KeyID(public)
	configured := false
	for _, key := range info.Keys {
		if key.ID == keyID {
			configured = true
		}
	}
	if !configured {
		if options.RequireConfigured {
			return 0, fmt.Errorf("签名公钥 %s 不在 store.config.json 的 keys 中", keyID)
		}
		info.Keys = append(info.Keys, appspec.NewPublicKey(public))
		if err := writeJSON(filepath.Join(apiDir, "store.json"), info); err != nil {
			return 0, err
		}
	}
	files, err := filepath.Glob(filepath.Join(apiDir, "apps", "*.json"))
	if err != nil {
		return 0, err
	}
	signed := 0
	for _, file := range files {
		var detail appspec.AppDetail
		if err := readJSON(file, &detail); err != nil {
			return 0, err
		}
		registered := false
		for _, source := range config.ExternalApps {
			if source.Slug != detail.Slug {
				continue
			}
			origin := detail.ExternalSource
			if origin == nil || source.Repository != origin.Repository || source.StoreID != origin.StoreID ||
				source.DataURL != origin.DataURL || !slices.Equal(source.Keys, origin.Keys) {
				return 0, fmt.Errorf("%s 的外部来源与当前登记不符", detail.Slug)
			}
			registered = true
		}
		if detail.ExternalSource != nil && !registered && !detail.Withdrawn {
			return 0, fmt.Errorf("%s 缺少外部来源登记", detail.Slug)
		}
		for i := range detail.Versions {
			version := &detail.Versions[i]
			if err := verifyPublisher(detail, *version); err != nil {
				return 0, err
			}
			if detail.ExternalSource != nil && !registered && version.Signature == nil {
				return 0, fmt.Errorf("%s 已退出登记，不能签署新版本", detail.Slug)
			}
			record := version.Record(info.ID, detail.Slug)
			if version.Signature == nil {
				signature := appspec.Sign(private, record)
				version.Signature = &signature
				signed++
				continue
			}
			if err := appspec.Verify(info.Keys, record, *version.Signature); err != nil {
				return 0, fmt.Errorf("%s@%s 的已有签名无效：%w", detail.Slug, version.Version, err)
			}
		}
		if err := writeJSON(file, detail); err != nil {
			return 0, err
		}
	}
	if data, err := os.ReadFile(filepath.Join(apiDir, appspec.AdvisoriesFile)); err == nil {
		if err := os.WriteFile(filepath.Join(apiDir, appspec.AdvisoriesSignatureFile), appspec.SignAdvisories(private, data), 0o644); err != nil {
			return 0, err
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return 0, err
	}
	return signed, nil
}

// VerifyOutput 校验输出目录中每个版本都有有效签名，且本地存在的安装包哈希一致。
func VerifyOutput(outDir string) error {
	apiDir := APIDir(outDir)
	var info appspec.StoreInfo
	if err := readJSON(filepath.Join(apiDir, "store.json"), &info); err != nil {
		return err
	}
	if info.Scope == appspec.StoreScopeApp {
		var index appspec.Index
		if err := readJSON(filepath.Join(apiDir, "index.json"), &index); err != nil {
			return err
		}
		if len(index.Apps) != 1 {
			return fmt.Errorf("单应用来源（scope=app）的 index.json 必须恰好包含 1 个应用，当前为 %d 个", len(index.Apps))
		}
	}
	if info.Advisories != "" {
		data, err := os.ReadFile(filepath.Join(apiDir, filepath.FromSlash(info.Advisories)))
		if err != nil {
			return fmt.Errorf("store.json 声明了安全通告，但读取失败：%w", err)
		}
		signature, err := os.ReadFile(filepath.Join(apiDir, filepath.FromSlash(info.Advisories)) + ".sig")
		if err != nil {
			return errors.New("安全通告缺少签名文件")
		}
		if err := appspec.VerifyAdvisories(info.Keys, data, signature); err != nil {
			return err
		}
	}
	files, err := filepath.Glob(filepath.Join(apiDir, "apps", "*.json"))
	if err != nil {
		return err
	}
	for _, file := range files {
		var detail appspec.AppDetail
		if err := readJSON(file, &detail); err != nil {
			return err
		}
		for _, version := range detail.Versions {
			if err := verifyPublisher(detail, version); err != nil {
				return err
			}
			if version.Signature == nil {
				return fmt.Errorf("%s@%s 没有签名", detail.Slug, version.Version)
			}
			if err := appspec.Verify(info.Keys, version.Record(info.ID, detail.Slug), *version.Signature); err != nil {
				return fmt.Errorf("%s@%s：%w", detail.Slug, version.Version, err)
			}
			if strings.HasPrefix(version.URL, "packages/") {
				data, err := os.ReadFile(filepath.Join(apiDir, filepath.FromSlash(version.URL)))
				if err == nil && appspec.SHA256(data) != version.SHA256 {
					return fmt.Errorf("%s@%s 的安装包哈希不一致", detail.Slug, version.Version)
				}
			}
		}
	}
	return nil
}

func verifyPublisher(detail appspec.AppDetail, version appspec.Version) error {
	if detail.ExternalSource == nil {
		if version.PublisherSignature != nil {
			return fmt.Errorf("%s 缺少外部发布方信息", detail.Slug)
		}
		return nil
	}
	if version.PublisherSignature == nil {
		if version.Signature == nil {
			return fmt.Errorf("%s@%s 缺少发布方签名", detail.Slug, version.Version)
		}
		return nil // 转为外部登记前的版本继续通过已有商店签名校验。
	}
	origin := detail.ExternalSource
	if err := appspec.Verify(origin.Keys, version.Record(origin.StoreID, detail.Slug), *version.PublisherSignature); err != nil {
		return fmt.Errorf("%s@%s 发布方签名无效：%w", detail.Slug, version.Version, err)
	}
	return nil
}

func readJSON(file string, target any) error {
	raw, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(raw, target); err != nil {
		return errors.New(file + " 无法解析：" + err.Error())
	}
	return nil
}

package appspec

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/url"
	"regexp"
	"strings"
)

// 商店对外发布的静态数据格式（数据格式版本 1）。所有文件位于 `{商店地址}/api/v1/` 下，
// 文件中的相对地址都相对于这个目录解析。

// CatalogSchema 是静态数据格式版本；不兼容的变化必须使用新的目录（如 /api/v2/）。
const CatalogSchema = 1

// 商店来源形态与安装包授权要求取值。
const (
	StoreScopeCatalog   = "catalog"
	StoreScopeApp       = "app"
	EntitlementNone     = "none"
	EntitlementRequired = "required"
)

// StoreInfo 是 api/v1/store.json：商店身份、形态、访问方式与签名公钥。
type StoreInfo struct {
	Schema      int    `json:"schema"`
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Homepage    string `json:"homepage,omitempty"`
	// Scope 为空或 "catalog" 表示多应用商店；"app" 表示单应用来源（index.json 恰好包含 1 个应用）。
	Scope      string      `json:"scope,omitempty"`
	Repository string      `json:"repository,omitempty"` // 源码仓库地址（https），单应用来源通常填写
	Access     string      `json:"access"`               // public 匿名访问；token 访问令牌；预留 license / account
	Formats    []int       `json:"formats"`
	Keys       []PublicKey `json:"keys"`
	Advisories string      `json:"advisories,omitempty"` // 安全通告文件的相对地址
}

var (
	githubOwnerPattern = regexp.MustCompile(`^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$`)
	githubRepoPattern  = regexp.MustCompile(`^[A-Za-z0-9._-]{1,100}$`)
)

// ParseGitHubRepository 解析 https://github.com/<owner>/<repo>（允许 owner/repo 简写、.git 后缀与结尾斜杠），
// 返回规范化的 owner、repo、仓库地址与对应 GitHub Pages 商店地址。
func ParseGitHubRepository(raw string) (owner, repo, repoURL, pagesURL string, err error) {
	value := strings.TrimSpace(raw)
	if value == "" {
		return "", "", "", "", errors.New("缺少 GitHub 仓库地址")
	}
	if !strings.Contains(value, "://") {
		value = "https://github.com/" + strings.TrimPrefix(value, "/")
	}
	parsed, err := url.Parse(value)
	if err != nil || !strings.EqualFold(parsed.Scheme, "https") || !strings.EqualFold(parsed.Host, "github.com") ||
		parsed.User != nil || parsed.RawQuery != "" || parsed.Fragment != "" || parsed.Opaque != "" {
		return "", "", "", "", errors.New("只接受 https://github.com/<owner>/<repo> 格式的仓库地址")
	}
	trimmed := strings.Trim(parsed.Path, "/")
	parts := strings.Split(trimmed, "/")
	if len(parts) != 2 {
		return "", "", "", "", errors.New("只接受 https://github.com/<owner>/<repo> 格式的仓库地址")
	}
	owner = parts[0]
	repo = strings.TrimSuffix(parts[1], ".git")
	if !githubOwnerPattern.MatchString(owner) || strings.Contains(owner, "--") {
		return "", "", "", "", errors.New("GitHub 用户名或组织名无效")
	}
	if repo == "" || repo == "." || repo == ".." || !githubRepoPattern.MatchString(repo) {
		return "", "", "", "", errors.New("GitHub 仓库名无效")
	}
	repoURL = "https://github.com/" + owner + "/" + repo
	pagesURL = "https://" + strings.ToLower(owner) + ".github.io/" + repo + "/"
	if strings.EqualFold(repo, owner+".github.io") {
		pagesURL = "https://" + strings.ToLower(owner) + ".github.io/"
	}
	return owner, repo, repoURL, pagesURL, nil
}

// SingleAppStoreID 从 GitHub owner/repo 派生稳定的单应用商店 ID（例如 gh-alice-weather），始终满足 ValidSlug。
func SingleAppStoreID(owner, repo string) string {
	clean := func(text string) string {
		var b strings.Builder
		lastDash := false
		for _, r := range strings.ToLower(text) {
			if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
				b.WriteRune(r)
				lastDash = false
			} else if !lastDash && b.Len() > 0 {
				b.WriteByte('-')
				lastDash = true
			}
		}
		return strings.Trim(b.String(), "-")
	}
	candidate := "gh-" + clean(owner) + "-" + clean(repo)
	candidate = strings.Trim(candidate, "-")
	for strings.Contains(candidate, "--") {
		candidate = strings.ReplaceAll(candidate, "--", "-")
	}
	if len(candidate) <= 32 && ValidSlug(candidate) {
		return candidate
	}
	sum := sha256.Sum256([]byte(strings.ToLower(owner) + "/" + strings.ToLower(repo)))
	suffix := hex.EncodeToString(sum[:])[:6]
	prefix := candidate
	if len(prefix) > 25 {
		prefix = strings.TrimRight(prefix[:25], "-")
	}
	if prefix == "" {
		prefix = "gh"
	}
	return prefix + "-" + suffix
}

// Requirements 是应用版本对目标系统的要求。
type Requirements struct {
	Platform int `json:"platform"`
}

// Index 是 api/v1/index.json：全部应用的摘要。
type Index struct {
	Schema      int          `json:"schema"`
	GeneratedAt string       `json:"generatedAt"`
	Apps        []IndexEntry `json:"apps"`
}

// IndexEntry 是列表中的一个应用。
type IndexEntry struct {
	Slug          string   `json:"slug"`
	Name          string   `json:"name"`
	Summary       string   `json:"summary"`
	Category      string   `json:"category"`
	Tags          []string `json:"tags"`
	Icon          string   `json:"icon"`
	LatestVersion string   `json:"latestVersion"`
	Pricing       string   `json:"pricing"`
	// Entitlement 为空或 "none" 表示免费下载安装包；"required" 表示安装包本身需要商店授权（与外部服务 pricing 分开）。
	Entitlement  string   `json:"entitlement,omitempty"`
	Capabilities []string `json:"capabilities"`
	Withdrawn    bool     `json:"withdrawn"`
	UpdatedAt    string   `json:"updatedAt"`
	// 最新版本的组件与要求；旧数据中可能缺失。
	Components     []string        `json:"components,omitempty"`
	Requires       *Requirements   `json:"requires,omitempty"`
	ExternalSource *ExternalSource `json:"externalSource,omitempty"`
	Authors        []Author        `json:"authors,omitempty"`
}

// ExternalSource records the publisher of a package verified and distributed by this store.
type ExternalSource struct {
	Repository string         `json:"repository"`
	StoreID    string         `json:"storeId"`
	DataURL    string         `json:"dataURL"`
	Keys       []PublicKey    `json:"keys"`
	Downloads  *DownloadStats `json:"downloads,omitempty"`
}

// DownloadStats is a build-time snapshot of publisher Release package downloads.
type DownloadStats struct {
	Count     int64  `json:"count"`
	Source    string `json:"source"`
	UpdatedAt string `json:"updatedAt"`
}

// AppDetail 是 api/v1/apps/{slug}.json。
type AppDetail struct {
	Schema         int             `json:"schema"`
	Slug           string          `json:"slug"`
	Name           string          `json:"name"`
	Summary        string          `json:"summary"`
	Description    string          `json:"description"` // Markdown
	Category       string          `json:"category"`
	Tags           []string        `json:"tags"`
	Authors        []Author        `json:"authors"`
	License        string          `json:"license"`
	Homepage       string          `json:"homepage,omitempty"`
	Repository     string          `json:"repository,omitempty"`
	Source         string          `json:"source,omitempty"` // 本地应用目录或外部作者仓库
	Pricing        string          `json:"pricing"`
	PricingURL     string          `json:"pricingUrl,omitempty"`
	Icon           string          `json:"icon"`
	Screenshots    []string        `json:"screenshots"`
	Withdrawn      bool            `json:"withdrawn"`
	LatestVersion  string          `json:"latestVersion"`
	Versions       []Version       `json:"versions"`
	ExternalSource *ExternalSource `json:"externalSource,omitempty"`
}

// Version 是一个已发布版本；发布后除 yanked 外不再改变。
type Version struct {
	Version     string     `json:"version"`
	Format      int        `json:"format"`
	SHA256      string     `json:"sha256"`
	Size        int        `json:"size"`
	URL         string     `json:"url"`
	PublishedAt string     `json:"publishedAt"`
	Yanked      bool       `json:"yanked"`
	Changelog   string     `json:"changelog,omitempty"`
	Permissions Summary    `json:"permissions"`
	Signature   *Signature `json:"signature,omitempty"`
	// 格式 2 起新增，旧版本数据中可能缺失，见 docs/spec/03-catalog.md。
	Components   []string                     `json:"components,omitempty"`
	Requires     *Requirements                `json:"requires,omitempty"`
	Capabilities []string                     `json:"capabilities,omitempty"`
	Migrations   map[string][]MigrationDigest `json:"migrations,omitempty"`
	// Entitlement 为空或 "none" 表示无需安装包授权；"required" 表示下载安装包需要商店授权。
	Entitlement        string     `json:"entitlement,omitempty"`
	PublisherSignature *Signature `json:"publisherSignature,omitempty"`
}

// Record 返回该版本的签名记录。
func (v Version) Record(store, slug string) SignedRecord {
	return SignedRecord{Store: store, Slug: slug, Version: v.Version, SHA256: v.SHA256, Format: v.Format}
}

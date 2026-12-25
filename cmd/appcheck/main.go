// appcheck 校验、打包并发布商店应用。
//
//	appcheck check [目录或 ZIP ...]   校验应用目录（默认 apps/ 下全部）
//	appcheck pack <应用目录> [-o 文件]  确定性打包为 ZIP
//	appcheck summary <应用目录> [-base 已发布数据]  输出评审用的权限摘要（Markdown）
//	appcheck build [-out dist/public] [-previous 地址] [-download-base 地址]
//	appcheck sign [-out dist/public] [-require-configured] [-dev-key 文件]   私钥取自 DESK_STORE_SIGNING_KEY
//	appcheck verify [-out dist/public]
//	appcheck init-app-source -repo <owner/repo> [-name 名称] [-slug 应用标识] [-dir 目录] [-force]
//	appcheck init-github-store -repo <owner/repo> [-private] [-name 名称] [-dir 目录] [-force]
//	appcheck keygen
package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/xyzphp/desk-store/internal/build"
	"github.com/xyzphp/desk-store/pkg/appspec"
)

const signingKeyEnv = "DESK_STORE_SIGNING_KEY"

func main() {
	if len(os.Args) < 2 {
		usage()
		os.Exit(2)
	}
	var err error
	switch os.Args[1] {
	case "check":
		err = check(os.Args[2:])
	case "pack":
		err = pack(os.Args[2:])
	case "summary":
		err = summary(os.Args[2:])
	case "build":
		err = runBuild(os.Args[2:])
	case "sign":
		err = sign(os.Args[2:])
	case "verify":
		err = verify(os.Args[2:])
	case "init-app-source":
		err = initAppSource(os.Args[2:])
	case "init-github-store":
		err = initGitHubStore(os.Args[2:])
	case "keygen":
		err = keygen()
	case "help", "-h", "--help":
		usage()
	default:
		usage()
		os.Exit(2)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "错误：", err)
		os.Exit(1)
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, `用法：appcheck <命令> [参数]

  check [目录或 ZIP ...]                  校验应用（默认 apps/ 下全部）
  pack <应用目录> [-o 文件]               确定性打包为 ZIP
  summary <应用目录> [-base 已发布数据]   输出评审用的权限摘要
  build [-out dist/public] [-previous 地址] [-download-base 地址]
  sign [-out dist/public] [-require-configured] [-dev-key 文件]   私钥取自 `+signingKeyEnv+`
  verify [-out dist/public]               校验输出中的签名与哈希
  init-app-source -repo <owner/repo>      初始化 GitHub 单应用来源配置与发布工作流
  init-github-store -repo <owner/repo> [-private]   初始化 GitHub 仓库商店（可放多个应用）
  keygen                                  生成签名密钥对`)
}

// check 接受应用目录（含 package/）、安装包内容目录（含 manifest.json）或 ZIP。
func check(args []string) error {
	targets := args
	if len(targets) == 0 {
		entries, err := os.ReadDir("apps")
		if err != nil {
			return err
		}
		for _, entry := range entries {
			if entry.IsDir() && !strings.HasPrefix(entry.Name(), ".") {
				targets = append(targets, filepath.Join("apps", entry.Name()))
			}
		}
		cfg, err := build.LoadConfig("store.config.json")
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		if cfg.Scope == appspec.StoreScopeApp && len(targets)+len(cfg.ExternalApps) != 1 {
			return fmt.Errorf("单应用来源（scope=app）的 apps/ 必须恰好包含 1 个应用，当前为 %d 个", len(targets))
		}
		for _, source := range cfg.ExternalApps {
			for _, target := range targets {
				if filepath.Base(target) == source.Slug {
					return fmt.Errorf("外部应用 %s 与本地应用重复", source.Slug)
				}
			}
			fmt.Printf("✓ %s 外部登记（安装包在 build 时联网校验）\n", source.Slug)
		}
	}
	failed := 0
	for _, target := range targets {
		label, err := checkOne(target)
		if err != nil {
			failed++
			fmt.Printf("✗ %s：%v\n", target, err)
			continue
		}
		fmt.Printf("✓ %s %s\n", target, label)
		if pkg, err := loadPackage(target); err == nil && pkg.Manifest.UsesPlatform("containers") {
			fmt.Printf("  ⚠ 最高风险：%s\n", appspec.ContainersCapabilityRisk)
		}
	}
	if failed > 0 {
		return fmt.Errorf("%d 个应用未通过校验", failed)
	}
	return nil
}

func checkOne(target string) (string, error) {
	if strings.HasSuffix(strings.ToLower(target), ".zip") {
		data, err := os.ReadFile(target)
		if err != nil {
			return "", err
		}
		pkg, err := appspec.ParseZip(data)
		if err != nil {
			return "", err
		}
		return pkg.Manifest.Slug + "@" + pkg.Manifest.Version, nil
	}
	if _, err := os.Stat(filepath.Join(target, "package")); err == nil {
		app, err := build.LoadApp(target)
		if err != nil {
			return "", err
		}
		return app.Slug() + "@" + app.Package.Manifest.Version, nil
	}
	pkg, err := appspec.ParseDir(target)
	if err != nil {
		return "", err
	}
	return pkg.Manifest.Slug + "@" + pkg.Manifest.Version, nil
}

func loadPackage(target string) (*appspec.Package, error) {
	if _, err := os.Stat(filepath.Join(target, "package")); err == nil {
		app, err := build.LoadApp(target)
		if err != nil {
			return nil, err
		}
		return app.Package, nil
	}
	return appspec.ParseDir(target)
}

func pack(args []string) error {
	flags := flag.NewFlagSet("pack", flag.ExitOnError)
	output := flags.String("o", "", "输出文件，默认 <slug>-<version>.zip")
	if err := flags.Parse(reorder(flags, args)); err != nil {
		return err
	}
	if flags.NArg() != 1 {
		return errors.New("需要一个应用目录")
	}
	pkg, err := loadPackage(flags.Arg(0))
	if err != nil {
		return err
	}
	data, err := pkg.Pack()
	if err != nil {
		return err
	}
	file := *output
	if file == "" {
		file = pkg.Manifest.Slug + "-" + pkg.Manifest.Version + ".zip"
	}
	if err := os.WriteFile(file, data, 0o644); err != nil {
		return err
	}
	fmt.Printf("%s（%d 字节，sha256 %s）\n", file, len(data), appspec.SHA256(data))
	return nil
}

func summary(args []string) error {
	flags := flag.NewFlagSet("summary", flag.ExitOnError)
	base := flags.String("base", "", "已发布数据（api/v1 目录或 URL），用于列出权限变化")
	if err := flags.Parse(reorder(flags, args)); err != nil {
		return err
	}
	if flags.NArg() != 1 {
		return errors.New("需要一个应用目录")
	}
	app, err := build.LoadApp(flags.Arg(0))
	if err != nil {
		return err
	}
	manifest := app.Package.Manifest
	current := manifest.Summarize()
	fmt.Printf("### %s `%s@%s`\n\n%s", manifest.Name, manifest.Slug, manifest.Version, current.Markdown())
	if *base == "" {
		return nil
	}
	previous, err := publishedLatest(*base, manifest.Slug)
	if err != nil {
		return err
	}
	if previous == nil {
		fmt.Println("\n新应用，尚未发布过。")
		return nil
	}
	changes := appspec.Diff(previous.Permissions, current)
	if len(changes) == 0 {
		fmt.Printf("\n与已发布的 %s 相比，权限没有变化。\n", previous.Version)
		return nil
	}
	fmt.Printf("\n与已发布的 %s 相比的权限变化：\n\n", previous.Version)
	for _, change := range changes {
		fmt.Println("- " + change)
	}
	return nil
}

func publishedLatest(base, slug string) (*appspec.Version, error) {
	var raw []byte
	if strings.HasPrefix(base, "https://") || strings.HasPrefix(base, "http://") {
		client := &http.Client{Timeout: 30 * time.Second}
		response, err := client.Get(strings.TrimRight(base, "/") + "/apps/" + slug + ".json")
		if err != nil {
			return nil, err
		}
		defer response.Body.Close()
		if response.StatusCode == http.StatusNotFound {
			return nil, nil
		}
		if response.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("读取已发布数据失败：HTTP %d", response.StatusCode)
		}
		if raw, err = io.ReadAll(io.LimitReader(response.Body, 4<<20)); err != nil {
			return nil, err
		}
	} else {
		data, err := os.ReadFile(filepath.Join(base, "apps", slug+".json"))
		if errors.Is(err, os.ErrNotExist) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		raw = data
	}
	var detail appspec.AppDetail
	if err := json.Unmarshal(raw, &detail); err != nil {
		return nil, err
	}
	for i := range detail.Versions {
		if detail.Versions[i].Version == detail.LatestVersion {
			return &detail.Versions[i], nil
		}
	}
	return nil, nil
}

func runBuild(args []string) error {
	flags := flag.NewFlagSet("build", flag.ExitOnError)
	out := flags.String("out", "dist/public", "输出目录")
	apps := flags.String("apps", "apps", "应用源码目录")
	config := flags.String("config", "store.config.json", "商店配置")
	previous := flags.String("previous", "", "已发布数据（api/v1 目录或 URL）")
	downloadBase := flags.String("download-base", "", "安装包下载地址前缀，如 https://github.com/<owner>/<repo>/releases/download")
	if err := flags.Parse(args); err != nil {
		return err
	}
	result, err := build.Run(build.Options{AppsDir: *apps, ConfigPath: *config, OutDir: *out, Previous: *previous, DownloadBase: *downloadBase})
	if err != nil {
		return err
	}
	fmt.Printf("已生成 %d 个应用的数据，新增 %d 个版本 → %s\n", result.Apps, len(result.NewVersions), *out)
	for _, version := range result.NewVersions {
		fmt.Printf("  + %s\n", version.Tag)
	}
	return nil
}

func sign(args []string) error {
	flags := flag.NewFlagSet("sign", flag.ExitOnError)
	out := flags.String("out", "dist/public", "输出目录")
	config := flags.String("config", "store.config.json", "商店配置与外部应用登记")
	require := flags.Bool("require-configured", false, "要求签名公钥已写入 store.config.json")
	devKey := flags.String("dev-key", "", "本地联调用的密钥文件：不存在时生成；只在未设置 "+signingKeyEnv+" 时使用，不能与 -require-configured 同用")
	if err := flags.Parse(args); err != nil {
		return err
	}
	key := os.Getenv(signingKeyEnv)
	if key == "" && *devKey != "" {
		if *require {
			return errors.New("-dev-key 只用于本地联调，发布时必须使用 " + signingKeyEnv)
		}
		var err error
		if key, err = loadDevKey(*devKey); err != nil {
			return err
		}
	}
	if key == "" {
		return errors.New("缺少环境变量 " + signingKeyEnv)
	}
	count, err := build.Sign(build.SignOptions{OutDir: *out, PrivateKey: key, ConfigPath: *config, RequireConfigured: *require})
	if err != nil {
		return err
	}
	fmt.Printf("已签名 %d 个版本\n", count)
	return build.VerifyOutput(*out)
}

// loadDevKey 读取本地联调密钥；文件不存在时生成并以 0600 权限保存，之后的签名沿用同一把密钥，
// 系统中登记的公钥指纹因此保持不变。
func loadDevKey(file string) (string, error) {
	if data, err := os.ReadFile(file); err == nil {
		return strings.TrimSpace(string(data)), nil
	} else if !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	_, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return "", err
	}
	encoded := base64.StdEncoding.EncodeToString(private.Seed())
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		return "", err
	}
	if err := os.WriteFile(file, []byte(encoded+"\n"), 0o600); err != nil {
		return "", err
	}
	fmt.Printf("已生成本地联调密钥 %s（只用于本机，不要提交或用于发布）\n", file)
	return encoded, nil
}

func verify(args []string) error {
	flags := flag.NewFlagSet("verify", flag.ExitOnError)
	out := flags.String("out", "dist/public", "输出目录")
	if err := flags.Parse(args); err != nil {
		return err
	}
	if err := build.VerifyOutput(*out); err != nil {
		return err
	}
	fmt.Println("签名与哈希校验通过")
	return nil
}

func initAppSource(args []string) error {
	flags := flag.NewFlagSet("init-app-source", flag.ExitOnError)
	repo := flags.String("repo", "", "GitHub 仓库（https://github.com/<owner>/<repo> 或 <owner>/<repo>）")
	name := flags.String("name", "", "来源显示名称，默认使用仓库名")
	description := flags.String("description", "", "来源简介")
	slug := flags.String("slug", "", "可选：应用标识（apps/<slug>/）")
	dir := flags.String("dir", ".", "输出目录，默认当前目录")
	force := flags.Bool("force", false, "覆盖已存在的 store.config.json 与工作流文件")
	if err := flags.Parse(reorder(flags, args)); err != nil {
		return err
	}
	res, err := build.InitAppSource(build.InitAppSourceOptions{
		Dir:         *dir,
		Repository:  *repo,
		Name:        *name,
		Description: *description,
		AppSlug:     *slug,
		Force:       *force,
	})
	if err != nil {
		return err
	}
	fmt.Printf("已生成单应用来源配置（商店 ID：%s）：\n", res.StoreID)
	for _, file := range res.CreatedFiles {
		fmt.Printf("  - %s\n", file)
	}
	fmt.Printf("发布地址：%s\n", res.Homepage)
	fmt.Println("后续步骤：运行 appcheck keygen 生成密钥，把公钥写入 store.config.json 的 keys，在 GitHub 受保护环境 store-publish 配置 DESK_STORE_SIGNING_KEY，并开启 Pages（来源选 GitHub Actions）。")
	return nil
}

func initGitHubStore(args []string) error {
	flags := flag.NewFlagSet("init-github-store", flag.ExitOnError)
	repo := flags.String("repo", "", "GitHub 仓库（https://github.com/<owner>/<repo> 或 <owner>/<repo>）")
	name := flags.String("name", "", "商店显示名称，默认使用仓库名")
	description := flags.String("description", "", "商店简介")
	private := flags.Bool("private", false, "私有仓库：读取商店需要只读令牌")
	dir := flags.String("dir", ".", "输出目录，默认当前目录")
	force := flags.Bool("force", false, "覆盖已存在的 store.config.json 与工作流文件")
	if err := flags.Parse(reorder(flags, args)); err != nil {
		return err
	}
	res, err := build.InitGitHubStore(build.InitGitHubStoreOptions{
		Dir: *dir, Repository: *repo, Name: *name, Description: *description, Private: *private, Force: *force,
	})
	if err != nil {
		return err
	}
	fmt.Printf("已生成 GitHub 仓库商店配置（商店 ID：%s）：\n", res.StoreID)
	for _, file := range res.CreatedFiles {
		fmt.Printf("  - %s\n", file)
	}
	fmt.Println("后续步骤：")
	fmt.Println("  1. 运行 appcheck keygen，把公钥写入 store.config.json 的 keys，并记下指纹；")
	fmt.Println("  2. 在 GitHub 环境 store-publish 配置 DESK_STORE_SIGNING_KEY（Free 私有仓库改用 Actions 仓库密钥）；")
	fmt.Println("  3. 推送到 main，等待 Actions 生成 store-dist 分支；")
	if *private {
		fmt.Println("  4. 在目标系统添加仓库地址 " + res.Repository + " 和只读令牌（Contents: Read-only）。")
	} else {
		fmt.Println("  4. 在目标系统添加仓库地址 " + res.Repository + "。")
	}
	return nil
}

func keygen() error {
	public, private, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	key, _ := json.MarshalIndent(appspec.NewPublicKey(public), "", "  ")
	fmt.Fprintln(os.Stderr, "私钥（保存为 "+signingKeyEnv+"，不要提交到仓库）：")
	fmt.Println(base64.StdEncoding.EncodeToString(private.Seed()))
	fmt.Fprintln(os.Stderr, "\n公钥（写入 store.config.json 的 keys）：")
	fmt.Fprintln(os.Stderr, string(key))
	fmt.Fprintln(os.Stderr, "\n指纹："+appspec.Fingerprint(public))
	return nil
}

// reorder 把参数中的选项移到位置参数之前，允许 `pack apps/x -o out.zip` 这样的写法。
func reorder(flags *flag.FlagSet, args []string) []string {
	var options, positional []string
	for i := 0; i < len(args); i++ {
		if strings.HasPrefix(args[i], "-") {
			options = append(options, args[i])
			if !strings.Contains(args[i], "=") && !isSwitch(flags, args[i]) && i+1 < len(args) {
				options = append(options, args[i+1])
				i++
			}
			continue
		}
		positional = append(positional, args[i])
	}
	return append(options, positional...)
}

// isSwitch 判断选项是否为开关（如 -force、-private），开关后面的参数不是它的值。
func isSwitch(flags *flag.FlagSet, option string) bool {
	known := flags.Lookup(strings.TrimLeft(option, "-"))
	if known == nil {
		return false
	}
	value, ok := known.Value.(interface{ IsBoolFlag() bool })
	return ok && value.IsBoolFlag()
}

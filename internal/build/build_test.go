package build

import (
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/xyzphp/desk-store/pkg/appspec"
)

const testManifest = `{"format":2,"slug":"notes","name":"笔记","version":"%s","description":"","entry":"index.html","icon":"icon.svg",
"backend":{"runtime":"wasm","abi":1,"module":"backend/app.wasm","routes":[{"path":"/notes","methods":["GET"],"visibility":"app"}],
"storage":{"shared":true}}}`

func writeFile(t *testing.T, file, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

// writeNotesApp 写出一个格式 2 应用；migrations 为 shared 范围的迁移文件名与内容。
func writeNotesApp(t *testing.T, root, version string, migrations map[string]string) {
	t.Helper()
	dir := filepath.Join(root, "apps", "notes")
	if err := os.RemoveAll(dir); err != nil {
		t.Fatal(err)
	}
	writeFile(t, filepath.Join(dir, "store.json"), `{"summary":"笔记","category":"tools","authors":[{"name":"示例"}],"license":"MIT"}`)
	writeFile(t, filepath.Join(dir, "package", "manifest.json"), strings.Replace(testManifest, "%s", version, 1))
	writeFile(t, filepath.Join(dir, "package", "index.html"), "<!doctype html>")
	writeFile(t, filepath.Join(dir, "package", "icon.svg"), "<svg/>")
	writeFile(t, filepath.Join(dir, "build.json"), `{"backend":{"toolchain":"go@1.26","abi":1}}`)
	writeFile(t, filepath.Join(dir, "backend", "go.mod"), "module example.com/notes-backend\n\ngo 1.26.10\n")
	writeFile(t, filepath.Join(dir, "backend", "main.go"), "package main\n\n//go:wasmexport handle\nfunc handle() int32 { return 0 }\n\nfunc main() {}\n")
	for name, sql := range migrations {
		writeFile(t, filepath.Join(dir, "package", "backend", "migrations", "shared", name), sql)
	}
}

func TestBuildPublishesMigrationsAndRejectsRewrites(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "store.config.json"), `{"id":"test-store","name":"测试商店","access":"public","keys":[]}`)
	options := func(out, previous string) Options {
		return Options{AppsDir: filepath.Join(root, "apps"), ConfigPath: filepath.Join(root, "store.config.json"), OutDir: out,
			Previous: previous, Now: time.Date(2026, 11, 26, 0, 0, 0, 0, time.UTC)}
	}
	first := filepath.Join(root, "out1")
	writeNotesApp(t, root, "1.0.0", map[string]string{"0001_init.sql": "CREATE TABLE notes (id INTEGER PRIMARY KEY);"})
	if _, err := Run(options(first, "")); err != nil {
		t.Fatalf("first build: %v", err)
	}
	var detail appspec.AppDetail
	raw, err := os.ReadFile(filepath.Join(APIDir(first), "apps", "notes.json"))
	if err != nil || json.Unmarshal(raw, &detail) != nil {
		t.Fatalf("read detail: %v", err)
	}
	version := detail.Versions[0]
	if len(version.Migrations["shared"]) != 1 || strings.Join(version.Components, ",") != "ui,backend" ||
		version.Requires == nil || version.Requires.Platform != 1 || len(version.Capabilities) == 0 {
		t.Fatalf("published version: %+v", version)
	}
	var index appspec.Index
	raw, _ = os.ReadFile(filepath.Join(APIDir(first), "index.json"))
	if json.Unmarshal(raw, &index) != nil || strings.Join(index.Apps[0].Components, ",") != "ui,backend" {
		t.Fatalf("index entry: %+v", index.Apps)
	}

	// 修改已发布的迁移：即使提升版本也必须失败。
	writeNotesApp(t, root, "1.1.0", map[string]string{"0001_init.sql": "CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT);"})
	if _, err := Run(options(filepath.Join(root, "out2"), APIDir(first))); err == nil || !strings.Contains(err.Error(), "0001_init") {
		t.Fatalf("rewriting a published migration must fail, got %v", err)
	}

	// 只追加新迁移：允许发布。
	writeNotesApp(t, root, "1.1.0", map[string]string{
		"0001_init.sql":     "CREATE TABLE notes (id INTEGER PRIMARY KEY);",
		"0002_add-body.sql": "ALTER TABLE notes ADD COLUMN body TEXT NOT NULL DEFAULT '';",
	})
	result, err := Run(options(filepath.Join(root, "out3"), APIDir(first)))
	if err != nil || len(result.NewVersions) != 1 || result.NewVersions[0].Version != "1.1.0" {
		t.Fatalf("appending a migration: %+v %v", result, err)
	}
}

func TestBuildOmitsRemovedAppFromPreviousCatalog(t *testing.T) {
	root := t.TempDir()
	config := filepath.Join(root, "store.config.json")
	apps := filepath.Join(root, "apps")
	previous := filepath.Join(root, "previous")
	out := filepath.Join(root, "out")
	if err := os.Mkdir(apps, 0o755); err != nil {
		t.Fatal(err)
	}
	writeFile(t, config, `{"id":"test-store","name":"测试商店","removedApps":["removed-app"]}`)
	writeFile(t, filepath.Join(previous, "index.json"),
		`{"schema":1,"apps":[{"slug":"removed-app"},{"slug":"retired-app"}]}`)
	// 旧索引可能仍在缓存中，已删除的详情可能已经返回 404。
	writeFile(t, filepath.Join(previous, "apps", "retired-app.json"),
		`{"schema":1,"slug":"retired-app","name":"旧应用","versions":[]}`)
	writeFile(t, filepath.Join(APIDir(out), "apps", "removed-app.json"), `{"slug":"removed-app"}`)

	if _, err := Run(Options{AppsDir: apps, ConfigPath: config, OutDir: out, Previous: previous}); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(filepath.Join(APIDir(out), "index.json"))
	if err != nil {
		t.Fatal(err)
	}
	var index appspec.Index
	if err := json.Unmarshal(raw, &index); err != nil {
		t.Fatal(err)
	}
	if len(index.Apps) != 1 || index.Apps[0].Slug != "retired-app" || !index.Apps[0].Withdrawn {
		t.Fatalf("expected only the withdrawn entry, got %+v", index.Apps)
	}
	if _, err := os.Stat(filepath.Join(APIDir(out), "apps", "removed-app.json")); !os.IsNotExist(err) {
		t.Fatalf("removed app detail must be absent, got %v", err)
	}
}

func TestBuildSignsAdvisories(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "store.config.json"), `{"id":"test-store","name":"测试商店","access":"public","keys":[]}`)
	writeNotesApp(t, root, "1.0.0", nil)
	writeFile(t, filepath.Join(root, "advisories", "DS-2026-0001.json"),
		`{"id":"DS-2026-0001","slug":"notes","versions":"<1.0.1","severity":"high","title":"示例问题","description":"","fixedIn":"1.0.1","action":"update"}`)
	out := filepath.Join(root, "out")
	if _, err := Run(Options{AppsDir: filepath.Join(root, "apps"), ConfigPath: filepath.Join(root, "store.config.json"),
		AdvisoriesDir: filepath.Join(root, "advisories"), OutDir: out}); err != nil {
		t.Fatalf("build: %v", err)
	}
	if err := VerifyOutput(out); err == nil {
		t.Fatal("unsigned output must fail verification")
	}
	seed := make([]byte, 32)
	if _, err := Sign(SignOptions{OutDir: out, PrivateKey: base64.StdEncoding.EncodeToString(seed)}); err != nil {
		t.Fatalf("sign: %v", err)
	}
	if err := VerifyOutput(out); err != nil {
		t.Fatalf("verify: %v", err)
	}
	var info appspec.StoreInfo
	raw, _ := os.ReadFile(filepath.Join(APIDir(out), "store.json"))
	if json.Unmarshal(raw, &info) != nil || info.Advisories != appspec.AdvisoriesFile || len(info.Formats) != 2 {
		t.Fatalf("store.json: %+v", info)
	}
	if err := os.WriteFile(filepath.Join(APIDir(out), appspec.AdvisoriesFile), []byte(`{"schema":1,"advisories":[]}`), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := VerifyOutput(out); err == nil {
		t.Fatal("tampered advisories must fail verification")
	}
}

func TestLoadAppRejectsPrebuiltModuleAndMissingBuildSpec(t *testing.T) {
	root := t.TempDir()
	writeNotesApp(t, root, "1.0.0", nil)
	dir := filepath.Join(root, "apps", "notes")
	writeFile(t, filepath.Join(dir, "package", "backend", "app.wasm"), "\x00asm")
	if _, err := LoadApp(dir); err == nil || !strings.Contains(err.Error(), "预编译") {
		t.Fatalf("a committed module must be rejected, got %v", err)
	}
	if err := os.Remove(filepath.Join(dir, "package", "backend", "app.wasm")); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(filepath.Join(dir, "build.json")); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadApp(dir); err == nil || !strings.Contains(err.Error(), "build.json") {
		t.Fatalf("backend sources without build.json must be rejected, got %v", err)
	}
}

func TestBuildIsReproducible(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "store.config.json"), `{"id":"test-store","name":"测试商店","access":"public","keys":[]}`)
	writeNotesApp(t, root, "1.0.0", map[string]string{"0001_init.sql": "CREATE TABLE notes (id INTEGER PRIMARY KEY);"})
	digests := []string{}
	for _, name := range []string{"a", "b"} {
		out := filepath.Join(root, name)
		if _, err := Run(Options{AppsDir: filepath.Join(root, "apps"), ConfigPath: filepath.Join(root, "store.config.json"), OutDir: out}); err != nil {
			t.Fatalf("build %s: %v", name, err)
		}
		data, err := os.ReadFile(filepath.Join(APIDir(out), "packages", "notes-1.0.0.zip"))
		if err != nil {
			t.Fatal(err)
		}
		digests = append(digests, appspec.SHA256(data))
	}
	if digests[0] != digests[1] {
		t.Fatalf("two builds produced different packages: %v", digests)
	}
}

func TestSingleAppSourceBuildAndInit(t *testing.T) {
	root := t.TempDir()
	initRes, err := InitAppSource(InitAppSourceOptions{
		Dir:        root,
		Repository: "https://github.com/alice/weather.git",
		Name:       "天气",
		AppSlug:    "weather",
	})
	if err != nil {
		t.Fatalf("init: %v", err)
	}
	if initRes.StoreID != "gh-alice-weather" || initRes.Homepage != "https://alice.github.io/weather/" || initRes.Repository != "https://github.com/alice/weather" {
		t.Fatalf("unexpected init result: %+v", initRes)
	}
	// 无应用时构建单应用来源必须拒绝。
	if err := os.MkdirAll(filepath.Join(root, "apps"), 0o755); err != nil {
		t.Fatal(err)
	}
	if _, err := Run(Options{AppsDir: filepath.Join(root, "apps"), ConfigPath: filepath.Join(root, "store.config.json"), OutDir: filepath.Join(root, "out-empty")}); err == nil {
		t.Fatal("single-app source with 0 apps must fail")
	}
	// 恰好 1 个应用：构建、签名与 VerifyOutput 通过，store.json 带 scope=app 与 repository。
	writeNotesApp(t, root, "1.0.0", nil)
	out := filepath.Join(root, "out-one")
	if _, err := Run(Options{AppsDir: filepath.Join(root, "apps"), ConfigPath: filepath.Join(root, "store.config.json"), OutDir: out}); err != nil {
		t.Fatalf("single-app build: %v", err)
	}
	seed := make([]byte, 32)
	if _, err := Sign(SignOptions{OutDir: out, PrivateKey: base64.StdEncoding.EncodeToString(seed)}); err != nil {
		t.Fatalf("sign: %v", err)
	}
	if err := VerifyOutput(out); err != nil {
		t.Fatalf("verify: %v", err)
	}
	var info appspec.StoreInfo
	raw, _ := os.ReadFile(filepath.Join(APIDir(out), "store.json"))
	if json.Unmarshal(raw, &info) != nil || info.Scope != appspec.StoreScopeApp || info.Repository != "https://github.com/alice/weather" {
		t.Fatalf("store.json: %+v", info)
	}
	// 2 个应用时必须拒绝。
	second := filepath.Join(root, "apps", "other")
	writeFile(t, filepath.Join(second, "store.json"), `{"summary":"第二个","category":"tools","authors":[{"name":"示例"}],"license":"MIT"}`)
	writeFile(t, filepath.Join(second, "package", "manifest.json"), `{"format":1,"slug":"other","name":"其他","version":"1.0.0","description":"","entry":"index.html","icon":"icon.svg"}`)
	writeFile(t, filepath.Join(second, "package", "index.html"), "<!doctype html>")
	writeFile(t, filepath.Join(second, "package", "icon.svg"), "<svg/>")
	if _, err := Run(Options{AppsDir: filepath.Join(root, "apps"), ConfigPath: filepath.Join(root, "store.config.json"), OutDir: filepath.Join(root, "out-two")}); err == nil {
		t.Fatal("single-app source with 2 apps must fail")
	}
}

func TestEntitlementPropagatedToCatalog(t *testing.T) {
	root := t.TempDir()
	writeFile(t, filepath.Join(root, "store.config.json"), `{"id":"paid-store","name":"商业商店","access":"public","keys":[]}`)
	dir := filepath.Join(root, "apps", "pro-tool")
	writeFile(t, filepath.Join(dir, "store.json"), `{"summary":"专业工具","category":"tools","authors":[{"name":"示例"}],"license":"MIT","entitlement":"required","pricingUrl":"https://store.example.com/pro"}`)
	writeFile(t, filepath.Join(dir, "package", "manifest.json"), `{"format":1,"slug":"pro-tool","name":"专业工具","version":"1.0.0","description":"","entry":"index.html","icon":"icon.svg"}`)
	writeFile(t, filepath.Join(dir, "package", "index.html"), "<!doctype html>")
	writeFile(t, filepath.Join(dir, "package", "icon.svg"), "<svg/>")
	out := filepath.Join(root, "out")
	if _, err := Run(Options{AppsDir: filepath.Join(root, "apps"), ConfigPath: filepath.Join(root, "store.config.json"), OutDir: out}); err != nil {
		t.Fatalf("build: %v", err)
	}
	var index appspec.Index
	raw, _ := os.ReadFile(filepath.Join(APIDir(out), "index.json"))
	if json.Unmarshal(raw, &index) != nil || len(index.Apps) != 1 || index.Apps[0].Entitlement != appspec.EntitlementRequired {
		t.Fatalf("index entitlement: %+v", index.Apps)
	}
	var detail appspec.AppDetail
	raw, _ = os.ReadFile(filepath.Join(APIDir(out), "apps", "pro-tool.json"))
	if json.Unmarshal(raw, &detail) != nil || len(detail.Versions) != 1 || detail.Versions[0].Entitlement != appspec.EntitlementRequired {
		t.Fatalf("detail entitlement: %+v", detail.Versions)
	}
}

func TestInitGitHubStoreBuildsSeveralApps(t *testing.T) {
	root := t.TempDir()
	res, err := InitGitHubStore(InitGitHubStoreOptions{Dir: root, Repository: "https://github.com/alice/team-store.git", Name: "团队商店", Private: true})
	if err != nil {
		t.Fatalf("init: %v", err)
	}
	if res.StoreID != "gh-alice-team-store" || res.Repository != "https://github.com/alice/team-store" {
		t.Fatalf("unexpected init result: %+v", res)
	}
	workflow, err := os.ReadFile(filepath.Join(root, ".github", "workflows", "publish-store.yml"))
	if err != nil || !strings.Contains(string(workflow), "publish-github-store.yml@main") {
		t.Fatalf("workflow: %v %s", err, workflow)
	}
	// 已有配置时不覆盖。
	if _, err := InitGitHubStore(InitGitHubStoreOptions{Dir: root, Repository: "alice/team-store"}); err == nil {
		t.Fatal("existing files must not be overwritten without -force")
	}
	writeNotesApp(t, root, "1.0.0", nil)
	second := filepath.Join(root, "apps", "other")
	writeFile(t, filepath.Join(second, "store.json"), `{"summary":"第二个","category":"tools","authors":[{"name":"示例"}],"license":"MIT"}`)
	writeFile(t, filepath.Join(second, "package", "manifest.json"), `{"format":1,"slug":"other","name":"其他","version":"1.0.0","description":"","entry":"index.html","icon":"icon.svg"}`)
	writeFile(t, filepath.Join(second, "package", "index.html"), "<!doctype html>")
	writeFile(t, filepath.Join(second, "package", "icon.svg"), "<svg/>")
	out := filepath.Join(root, "out")
	result, err := Run(Options{AppsDir: filepath.Join(root, "apps"), ConfigPath: filepath.Join(root, "store.config.json"), OutDir: out})
	if err != nil || result.Apps != 2 {
		t.Fatalf("build: %v %+v", err, result)
	}
	var info appspec.StoreInfo
	if err := readJSON(filepath.Join(APIDir(out), "store.json"), &info); err != nil {
		t.Fatal(err)
	}
	if info.Access != "token" || info.Scope != "" || info.Repository != res.Repository {
		t.Fatalf("store.json: %+v", info)
	}
	// 公开仓库只有访问方式不同。
	public := t.TempDir()
	if _, err := InitGitHubStore(InitGitHubStoreOptions{Dir: public, Repository: "alice/team-store"}); err != nil {
		t.Fatal(err)
	}
	if config, err := LoadConfig(filepath.Join(public, "store.config.json")); err != nil || config.Access != "public" || config.Repository != res.Repository {
		t.Fatalf("public config: %v %+v", err, config)
	}
}

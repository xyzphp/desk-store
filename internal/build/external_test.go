package build

import (
	"crypto/ed25519"
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/xyzphp/desk-store/pkg/appspec"
)

func externalTestSource() (ExternalApp, ed25519.PrivateKey) {
	private := ed25519.NewKeyFromSeed(make([]byte, ed25519.SeedSize))
	return ExternalApp{
		Slug: "weather", Repository: "https://github.com/alice/weather", StoreID: "alice-weather",
		DataURL: "https://alice.github.io/weather/api/v1/",
		Keys:    []appspec.PublicKey{appspec.NewPublicKey(private.Public().(ed25519.PublicKey))},
	}, private
}

func TestExternalRegistrationAndResourceBoundaries(t *testing.T) {
	source, _ := externalTestSource()
	if err := source.validate(); err != nil {
		t.Fatal(err)
	}
	for _, address := range []string{
		"http://alice.github.io/weather/api/v1/", "https://example.com/api/v1/",
		"https://github.com/bob/weather/releases/download/source/", "https://alice.github.io/weather/api/v1/?token=value",
	} {
		invalid := source
		invalid.DataURL = address
		if err := invalid.validate(); err == nil {
			t.Errorf("accepted unregistered data address %s", address)
		}
	}
	for _, reference := range []string{"../store.json", "/store.json", "https://example.com/file.zip", "//example.com/file.zip", "packages/../file.zip"} {
		if _, err := source.resolve(reference); err == nil {
			t.Errorf("accepted unsafe reference %s", reference)
		}
	}
	source.DataURL = source.Repository + "/releases/download/app-source/"
	if err := source.validate(); err != nil {
		t.Fatal(err)
	}
	target, err := source.resolve("packages/weather-1.0.0.zip")
	if err != nil || target.String() != source.DataURL+"weather-1.0.0.zip" {
		t.Fatalf("flat Release attachment: %v %v", target, err)
	}
	source.Repository, source.DataURL = "https://github.com/alice/alice.github.io", "https://alice.github.io/api/v1/"
	if err := source.validate(); err != nil {
		t.Fatalf("personal Pages root: %v", err)
	}
}

func TestExternalVersionsPreservePublisherAndRejectReplacement(t *testing.T) {
	source, private := externalTestSource()
	pkg := &appspec.Package{Manifest: appspec.Manifest{Format: 1, Slug: source.Slug, Name: "天气", Version: "1.0.0"}}
	published := appspec.Version{Version: "1.0.0", Format: 1, SHA256: strings.Repeat("a", 64), Size: 100}
	signature := appspec.Sign(private, published.Record(source.StoreID, source.Slug))
	published.Signature = &signature
	versions, created, err := externalVersions(source, nil, published, pkg, Options{})
	if err != nil || created == nil || len(versions) != 1 {
		t.Fatalf("first import: %v %v", created, err)
	}
	version := versions[0]
	if version.Signature != nil || version.PublisherSignature == nil || version.URL != "packages/weather-1.0.0.zip" {
		t.Fatalf("publisher provenance or hub URL lost: %+v", version)
	}
	detail := appspec.AppDetail{Slug: source.Slug, ExternalSource: &appspec.ExternalSource{
		Repository: source.Repository, StoreID: source.StoreID, DataURL: source.DataURL, Keys: source.Keys,
	}, Versions: versions}
	if err := verifyPublisher(detail, version); err != nil {
		t.Fatal(err)
	}
	tampered := version
	tampered.SHA256 = strings.Repeat("b", 64)
	if err := verifyPublisher(detail, tampered); err == nil {
		t.Fatal("accepted tampered publisher record")
	}
	wrongIdentity := detail
	origin := *detail.ExternalSource
	origin.StoreID = "another-publisher"
	wrongIdentity.ExternalSource = &origin
	if err := verifyPublisher(wrongIdentity, version); err == nil {
		t.Fatal("accepted another publisher identity")
	}
	if _, next, err := externalVersions(source, &detail, published, pkg, Options{}); err != nil || next != nil {
		t.Fatalf("unchanged import: %v %v", next, err)
	}
	replaced := published
	replaced.SHA256 = strings.Repeat("b", 64)
	if _, _, err := externalVersions(source, &detail, replaced, pkg, Options{}); err == nil {
		t.Fatal("accepted replacement of an imported version")
	}
	// 检查全部历史，不能因先遇到相同旧版本而漏过较新的未撤回版本。
	detail.Versions = append(detail.Versions, appspec.Version{Version: "2.0.0"})
	if _, _, err := externalVersions(source, &detail, published, pkg, Options{}); err == nil {
		t.Fatal("accepted rollback to an earlier known version")
	}
	detail.Versions[1].Yanked = true
	if _, _, err := externalVersions(source, &detail, published, pkg, Options{}); err != nil {
		t.Fatalf("explicitly yanked newer version: %v", err)
	}
}

func TestBuildFailurePreservesPublishedOutput(t *testing.T) {
	root := t.TempDir()
	config, apps, out := filepath.Join(root, "config.json"), filepath.Join(root, "apps"), filepath.Join(root, "public")
	writeFile(t, config, `{"id":"test-store","name":"测试商店"}`)
	writeFile(t, filepath.Join(apps, "broken", "package", "manifest.json"), "invalid")
	file := filepath.Join(APIDir(out), "index.json")
	writeFile(t, file, "previous signed output")
	if _, err := Run(Options{AppsDir: apps, ConfigPath: config, OutDir: out}); err == nil {
		t.Fatal("invalid app should fail before replacing output")
	}
	data, err := os.ReadFile(file)
	if err != nil || string(data) != "previous signed output" {
		t.Fatalf("previous output changed: %q %v", data, err)
	}
}

func TestSigningRequiresRegisteredPublisherProvenance(t *testing.T) {
	source, private := externalTestSource()
	root := t.TempDir()
	config := filepath.Join(root, "config.json")
	if err := writeJSON(config, Config{ID: "test-store", Name: "测试商店", ExternalApps: []ExternalApp{source}}); err != nil {
		t.Fatal(err)
	}
	version := appspec.Version{Version: "1.0.0", Format: 1, SHA256: strings.Repeat("a", 64)}
	signature := appspec.Sign(private, version.Record(source.StoreID, source.Slug))
	version.PublisherSignature = &signature
	detail := appspec.AppDetail{Slug: source.Slug, Versions: []appspec.Version{version}, ExternalSource: &appspec.ExternalSource{
		Repository: source.Repository, StoreID: source.StoreID, DataURL: source.DataURL, Keys: source.Keys,
	}}
	options := SignOptions{OutDir: filepath.Join(root, "public"), ConfigPath: config,
		PrivateKey: base64.StdEncoding.EncodeToString(private.Seed())}
	apiDir := APIDir(options.OutDir)
	if err := writeJSON(filepath.Join(apiDir, "store.json"), appspec.StoreInfo{ID: "test-store"}); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(apiDir, "apps", source.Slug+".json")
	for _, name := range []string{"missing origin", "wrong origin", "missing publisher signature", "unregistered withdrawn version"} {
		t.Run(name, func(t *testing.T) {
			candidate := detail
			candidate.Versions = append([]appspec.Version{}, detail.Versions...)
			origin := *detail.ExternalSource
			candidate.ExternalSource = &origin
			switch name {
			case "missing origin":
				candidate.ExternalSource = nil
			case "wrong origin":
				origin.Repository = "https://github.com/bob/weather"
			case "missing publisher signature":
				candidate.Versions[0].PublisherSignature = nil
			case "unregistered withdrawn version":
				candidate.Slug = "other-app"
				candidate.Withdrawn = true
				signature := appspec.Sign(private, version.Record(source.StoreID, candidate.Slug))
				candidate.Versions[0].PublisherSignature = &signature
			}
			if err := writeJSON(file, candidate); err != nil {
				t.Fatal(err)
			}
			if _, err := Sign(options); err == nil {
				t.Fatal("signed an unverified external version")
			}
		})
	}
	if err := writeJSON(file, detail); err != nil {
		t.Fatal(err)
	}
	if count, err := Sign(options); err != nil || count != 1 {
		t.Fatalf("registered publisher should sign once: %d %v", count, err)
	}
}

func TestPublishBuildRollsBackPartialReplacement(t *testing.T) {
	root := t.TempDir()
	stage, out := filepath.Join(root, "stage"), filepath.Join(root, "public")
	writeFile(t, filepath.Join(stage, "api", "index.json"), "new")
	writeFile(t, filepath.Join(out, "api", "index.json"), "old")
	// 缺少后续 skills 产物，模拟替换到一半失败。
	if err := publishBuild(stage, out); err == nil {
		t.Fatal("incomplete build should fail")
	}
	data, err := os.ReadFile(filepath.Join(out, "api", "index.json"))
	if err != nil || string(data) != "old" {
		t.Fatalf("old API was not restored: %q %v", data, err)
	}
}

package build

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/xyzphp/desk-store/pkg/appspec"
)

func pageWith(files map[string]string) *appspec.Package {
	pkg := &appspec.Package{Manifest: appspec.Manifest{Entry: "index.html"}}
	for name, content := range files {
		pkg.Files = append(pkg.Files, appspec.File{Path: name, Content: []byte(content)})
	}
	return pkg
}

func TestPagesKeepTheSystemAppearance(t *testing.T) {
	const head = `<!doctype html><html><head><meta name="xyzos-desk-ui" content="1">`
	for name, test := range map[string]struct {
		files map[string]string
		want  string
	}{
		"white page":        {map[string]string{"index.html": head + `<style>body{color:red;background:#fff}</style></head>`}, "底色"},
		"system token":      {map[string]string{"index.html": head + `<style>html, body { background-color: var(--bg-win) !important; }</style></head>`}, "底色"},
		"dark theme":        {map[string]string{"index.html": head + `<style>html[data-theme="dark"] > body { background: black }</style></head>`}, "底色"},
		"inside a query":    {map[string]string{"index.html": head + `<style>@media (max-width: 600px) { #root { background: #fff } }</style></head>`}, "底色"},
		"linked stylesheet": {map[string]string{"pages/index.html": head + `<link rel="stylesheet" href="../css/app.css?v=2"></head>`, "css/app.css": `:root{font-family:Arial}`}, "字体"},
		"system background": {map[string]string{"index.html": head + `<style>body{background:var(--ds-app-background, var(--bg-win));font:13px/1.5 var(--font)}</style></head>`}, ""},
		"transparent":       {map[string]string{"index.html": head + `<style>html,body{background:transparent;font-family:inherit}</style></head>`}, ""},
		"own cards":         {map[string]string{"index.html": head + `<style>/* body{background:#fff} */ body .card, .body{background:#fff}</style></head>`}, ""},
		"other stylesheet":  {map[string]string{"index.html": head + `</head>`, "public.css": `body{background:#fff}`}, ""},
		"own components":    {map[string]string{"index.html": `<!doctype html><head><style>body{background:#fff}</style></head>`}, ""},
	} {
		err := CheckAppearance(pageWith(test.files))
		if (err == nil) != (test.want == "") || err != nil && !strings.Contains(err.Error(), test.want) {
			t.Errorf("%s: %v, want %q", name, err, test.want)
		}
	}
}

func TestAppearanceHint(t *testing.T) {
	plain := map[string]string{"index.html": `<!doctype html><head></head>`}
	if AppearanceHint(pageWith(plain)) == "" {
		t.Error("an app without the system library got no hint")
	}
	for name, files := range map[string]map[string]string{
		"library":    {"index.html": `<head><meta name=xyzos-desk-ui content=1></head>`},
		"background": {"index.html": `<head></head>`, "app.css": `body{background:var(--ds-app-background, transparent)}`},
		"no page":    {},
	} {
		if hint := AppearanceHint(pageWith(files)); hint != "" {
			t.Errorf("%s: %s", name, hint)
		}
	}
	wallpaper := pageWith(plain)
	wallpaper.Manifest.Platform = &appspec.Platform{Provides: map[string]json.RawMessage{"wallpaper": json.RawMessage(`{}`)}}
	if hint := AppearanceHint(wallpaper); hint != "" {
		t.Error("a wallpaper got a hint: " + hint)
	}
}

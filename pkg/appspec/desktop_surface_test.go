package appspec

import (
	"strings"
	"testing"
)

// desktopManifest 在混合示例上加桌面模式入口、桌面偏好、壁纸镜像与任意公网只读访问。
func desktopManifest(t *testing.T) string {
	t.Helper()
	raw := mixedManifest
	for _, change := range [][2]string{
		{`"standalone": {"enabled": true},`, `"standalone": {"enabled": true},
    "desktop": {"path": "/nav/", "title": "导航", "title_en": "Navigation", "icon": "compass", "state_route": "/notes"},`},
		{`"uses": ["identity", "notify"]`, `"uses": ["identity", "notify", "desktop.prefs", "wallpaper.mirror"]`},
		{`"http": {"allow": [{"host": "api.example.com", "methods": ["GET"]}]}`,
			`"http": {"allow": [{"host": "*", "methods": ["GET", "HEAD"]}, {"host": "api.example.com", "methods": ["GET"]}]}`},
	} {
		next := strings.Replace(raw, change[0], change[1], 1)
		if next == raw {
			t.Fatalf("replacement did not apply: %s", change[0])
		}
		raw = next
	}
	return raw
}

func desktopFiles() []File {
	return append(mixedFiles(), File{Path: "nav/index.html", Content: []byte("<!doctype html>")})
}

func TestDesktopSurfaceAccepted(t *testing.T) {
	manifest, err := ParseManifest([]byte(desktopManifest(t)), desktopFiles())
	if err != nil {
		t.Fatalf("ParseManifest() error = %v", err)
	}
	if manifest.Surfaces.Desktop == nil || manifest.Surfaces.Desktop.Title != "导航" {
		t.Fatalf("desktop surface: %+v", manifest.Surfaces.Desktop)
	}
	if !manifest.Backend.DeclaresPublicHTTP() {
		t.Fatal("DeclaresPublicHTTP() = false")
	}
	marks := "," + strings.Join(manifest.Capabilities(), ",") + ","
	for _, want := range []string{"surface.desktop", "uses.desktop.prefs", "uses.wallpaper.mirror", "backend.http.public"} {
		if !strings.Contains(marks, ","+want+",") {
			t.Errorf("Capabilities() lacks %s: %s", want, marks)
		}
	}
	plain, err := ParseManifest([]byte(mixedManifest), mixedFiles())
	if err != nil {
		t.Fatal(err)
	}
	if plain.Backend.DeclaresPublicHTTP() || strings.Contains(strings.Join(plain.Capabilities(), ","), "surface.desktop") {
		t.Fatal("apps without the new fields must not get the new marks")
	}
}

func TestDesktopSurfaceRejected(t *testing.T) {
	base := desktopManifest(t)
	cases := map[string][2]string{
		"missing page":        {`"path": "/nav/"`, `"path": "/missing/"`},
		"not html":            {`"path": "/nav/"`, `"path": "/nav/app.js"`},
		"empty title":         {`"title": "导航"`, `"title": ""`},
		"long title":          {`"title": "导航"`, `"title": "一二三四五六七八九十一二三四五六七"`},
		"control in title_en": {`"title_en": "Navigation"`, `"title_en": "Nav\u0007"`},
		"bad icon":            {`"icon": "compass"`, `"icon": "Compass!"`},
		"state route missing": {`"state_route": "/notes"`,
			`"state_route": "/missing"`},
		"state route public": {`"state_route": "/notes"`, `"state_route": "/public/state"`},
		"state route wildcard": {`"state_route": "/notes"`,
			`"state_route": "/tools/*"`},
		"public host post": {`{"host": "*", "methods": ["GET", "HEAD"]}`, `{"host": "*", "methods": ["GET", "POST"]}`},
		"public host twice": {`{"host": "*", "methods": ["GET", "HEAD"]}`,
			`{"host": "*", "methods": ["GET"]}, {"host": "*", "methods": ["HEAD"]}`},
	}
	for name, change := range cases {
		raw := strings.Replace(base, change[0], change[1], 1)
		if raw == base {
			t.Fatalf("%s: replacement did not apply", name)
		}
		if _, err := ParseManifest([]byte(raw), desktopFiles()); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	// 壁纸镜像只对桌面模式入口开放。
	noDesktop := strings.Replace(mixedManifest, `"uses": ["identity", "notify"]`, `"uses": ["identity", "notify", "wallpaper.mirror"]`, 1)
	if _, err := ParseManifest([]byte(noDesktop), mixedFiles()); err == nil {
		t.Error("wallpaper.mirror without surfaces.desktop: expected an error")
	}
	// 桌面偏好可以单独使用。
	prefsOnly := strings.Replace(mixedManifest, `"uses": ["identity", "notify"]`, `"uses": ["identity", "notify", "desktop.prefs"]`, 1)
	if _, err := ParseManifest([]byte(prefsOnly), mixedFiles()); err != nil {
		t.Errorf("desktop.prefs alone: %v", err)
	}
}

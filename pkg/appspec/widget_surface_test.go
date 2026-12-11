package appspec

import (
	"strings"
	"testing"
)

func widgetManifest(t *testing.T) string {
	t.Helper()
	before := `"standalone": {"enabled": true},`
	after := before + `"widgets": [{"id":"overview","title":"Overview","entry":"widget.html","sizes":["2x1","2x2"],"default_size":"2x2"}],`
	raw := strings.Replace(mixedManifest, before, after, 1)
	if raw == mixedManifest {
		t.Fatal("widget fixture was not inserted")
	}
	return raw
}

func TestWidgetSurfaceManifest(t *testing.T) {
	files := append(mixedFiles(), File{Path: "widget.html", Content: []byte("<!doctype html>")})
	m, err := ParseManifest([]byte(widgetManifest(t)), files)
	if err != nil {
		t.Fatal(err)
	}
	if len(m.Surfaces.Widgets) != 1 || !strings.Contains(strings.Join(m.Capabilities(), ","), "surface.widgets") {
		t.Fatal("widget declaration or compatibility capability was lost")
	}
	if _, err := ParseManifest([]byte(widgetManifest(t)), mixedFiles()); err == nil {
		t.Fatal("nonexistent widget page was accepted")
	}
}

func TestWidgetSurfaceRejectsUnsafeOrAmbiguousDeclaration(t *testing.T) {
	files := append(mixedFiles(), File{Path: "widget.html", Content: []byte("<!doctype html>")})
	cases := map[string][2]string{
		"path traversal": {`"entry":"widget.html"`, `"entry":"../widget.html"`},
		"non-html page":  {`"entry":"widget.html"`, `"entry":"widget.js"`},
		"query":          {`"entry":"widget.html"`, `"entry":"widget.html?mode=1"`},
		"invalid id":     {`"id":"overview"`, `"id":"Overview!"`},
		"empty title":    {`"title":"Overview"`, `"title":""`},
		"control text":   {`"title":"Overview"`, `"title":"Overview\u0007"`},
		"invalid size":   {`"sizes":["2x1","2x2"]`, `"sizes":["0x1","2x2"]`},
		"duplicate size": {`"sizes":["2x1","2x2"]`, `"sizes":["2x2","2x2"]`},
		"missing size":   {`"default_size":"2x2"`, `"default_size":"3x3"`},
	}
	for name, replacement := range cases {
		t.Run(name, func(t *testing.T) {
			raw := strings.Replace(widgetManifest(t), replacement[0], replacement[1], 1)
			if _, err := ParseManifest([]byte(raw), files); err == nil {
				t.Fatal("invalid widget declaration was accepted")
			}
		})
	}
}

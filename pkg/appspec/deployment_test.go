package appspec

import (
	"strings"
	"testing"
)

func TestDockerManifest(t *testing.T) {
	raw := `{"format":2,"slug":"demo","name":"demo","version":"1.0.0","icon":"icon.svg","deployment":{"kind":"docker","image":"docker.io/library/demo@sha256:` + strings.Repeat("a", 64) + `","port":8080}}`
	files := []File{{Path: "icon.svg", Content: []byte(`<svg xmlns="http://www.w3.org/2000/svg"/>`)}}
	m, err := ParseManifest([]byte(raw), files)
	if err != nil || strings.Join(m.Components(), ",") != "docker" {
		t.Fatal(err)
	}
	for _, bad := range []string{strings.Replace(raw, "8080", "80", 1), strings.Replace(raw, "8080", `8080,"privileged":true`, 1), strings.Replace(raw, "docker.io/", "localhost/", 1), strings.Replace(raw, "@sha256:", ":", 1)} {
		if _, err := ParseManifest([]byte(bad), files); err == nil {
			t.Fatal("unsafe deployment accepted")
		}
	}
}

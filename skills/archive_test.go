package skills

import (
	"archive/zip"
	"bytes"
	"io"
	"strings"
	"testing"
)

func TestDeveloperArchiveIsStandaloneAndDeterministic(t *testing.T) {
	first, err := DeveloperArchive()
	if err != nil {
		t.Fatal(err)
	}
	second, err := DeveloperArchive()
	if err != nil || !bytes.Equal(first, second) {
		t.Fatalf("archive changed between builds: %v", err)
	}
	archive, err := zip.NewReader(bytes.NewReader(first), int64(len(first)))
	if err != nil {
		t.Fatal(err)
	}
	found := map[string]bool{}
	for _, file := range archive.File {
		if !strings.HasPrefix(file.Name, "desk-store-app-dev/") || strings.Contains(file.Name, "..") {
			t.Fatalf("unexpected archive path %s", file.Name)
		}
		reader, err := file.Open()
		if err != nil {
			t.Fatal(err)
		}
		content, err := io.ReadAll(reader)
		reader.Close()
		if err != nil || len(content) == 0 {
			t.Fatalf("unreadable skill file %s: %v", file.Name, err)
		}
		found[file.Name] = true
	}
	for _, name := range []string{"SKILL.md", "LICENSE", "agents/openai.yaml", "references/package.md",
		"references/frontend.md", "references/backend.md", "references/proxy.md", "references/wallpaper.md"} {
		if !found["desk-store-app-dev/"+name] {
			t.Errorf("missing standalone resource %s", name)
		}
	}
}

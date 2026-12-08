package appspec

import (
	"strings"
	"testing"
)

func TestTerminalFilesCapability(t *testing.T) {
	manifest := `{"format":2,"slug":"ssh-terminal","name":"Terminal","version":"1.3.0","entry":"index.html","icon":"icon.svg","requires":{"platform":1},"platform":{"uses":["terminal.ssh","terminal.files"]}}`
	parsed, err := ParseManifest([]byte(manifest), minimalFiles())
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(strings.Join(parsed.Capabilities(), ","), "uses.terminal.files") {
		t.Fatal("file capability compatibility marker missing")
	}
	if _, err := ParseManifest([]byte(strings.Replace(manifest, `"ssh-terminal"`, `"example-app"`, 1)), minimalFiles()); err == nil {
		t.Fatal("file transfer accepted for another app")
	}
}

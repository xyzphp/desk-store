package appspec

import (
	"strings"
	"testing"
)

func TestTerminalSharingCapability(t *testing.T) {
	manifest := `{"format":2,"slug":"ssh-terminal","name":"Terminal","version":"1.1.0","entry":"index.html","icon":"icon.svg","requires":{"platform":1},"platform":{"uses":["terminal.sharing","directory.pick"]}}`
	parsed, err := ParseManifest([]byte(manifest), minimalFiles())
	if err != nil {
		t.Fatal("terminal sharing manifest rejected", err)
	}
	if !strings.Contains(strings.Join(parsed.Capabilities(), ","), "uses.terminal.sharing") {
		t.Fatal("terminal sharing compatibility marker missing")
	}
	other := strings.Replace(manifest, `"ssh-terminal"`, `"example-app"`, 1)
	if _, err := ParseManifest([]byte(other), minimalFiles()); err == nil {
		t.Fatal("terminal sharing accepted for another application")
	}
}

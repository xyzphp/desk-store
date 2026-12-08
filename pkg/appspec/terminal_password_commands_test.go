package appspec

import (
	"strings"
	"testing"
)

func TestTerminalPasswordCommandsCapability(t *testing.T) {
	manifest := `{"format":2,"slug":"ssh-terminal","name":"Terminal","version":"1.2.0","entry":"index.html","icon":"icon.svg","requires":{"platform":1},"platform":{"uses":["terminal.ssh","terminal.commands","terminal.password-commands"]}}`
	parsed, err := ParseManifest([]byte(manifest), minimalFiles())
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(strings.Join(parsed.Capabilities(), ","), "uses.terminal.password-commands") {
		t.Fatal("password capability compatibility marker missing")
	}
	if _, err := ParseManifest([]byte(strings.Replace(manifest, `"ssh-terminal"`, `"example-app"`, 1)), minimalFiles()); err == nil {
		t.Fatal("password capability accepted for another app")
	}
}

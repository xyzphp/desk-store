package appspec

import "testing"

func TestExportDependencies(t *testing.T) {
	m := Manifest{Format: 2, Version: "1.0.0", CLI: []CLIExport{{Key: "tool", Kind: "npm", Package: "demo", Version: "1.0.0"}}, Plugins: []PluginExport{{Key: "demo", CLI: []string{"tool"}}}}
	if err := m.validateExports(); err != nil {
		t.Fatal(err)
	}
	m.Plugins[0].CLI = []string{"other"}
	if m.validateExports() == nil {
		t.Fatal("unknown dependency accepted")
	}
	m.Plugins = nil
	m.CLI[0].Version = "latest"
	if m.validateExports() == nil {
		t.Fatal("unlocked version accepted")
	}
}

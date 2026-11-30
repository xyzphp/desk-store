package appspec

import (
	"slices"
	"strings"
	"testing"
)

func TestManagedBackendConfigContract(t *testing.T) {
	raw := strings.Replace(mixedManifest, `"title": "接口密钥", "secret": true`,
		`"title": "接口密钥", "secret": true, "managed": true`, 1)
	manifest, err := ParseManifest([]byte(raw), mixedFiles())
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(manifest.Capabilities(), "backend.config.managed") {
		t.Fatal("managed configuration requires a capability marker")
	}
	if len(manifest.Summarize().Backend.Config) != 0 {
		t.Fatal("managed configuration must be omitted from manual configuration summaries")
	}
	raw = strings.Replace(raw, `"secret": true, "managed": true`, `"secret": false, "managed": true`, 1)
	if _, err := ParseManifest([]byte(raw), mixedFiles()); err == nil || !strings.Contains(err.Error(), "managed") {
		t.Fatal("managed configuration must require secret storage")
	}
}

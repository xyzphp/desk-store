package appspec

import (
	"encoding/json"
	"fmt"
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

func TestBackendInstallConfigLimit(t *testing.T) {
	var fields []string
	for i := 0; i < 25; i++ {
		fields = append(fields, fmt.Sprintf(`{"key":"item_%d","title":"Setting"}`, i))
	}
	fields[0] = `{"key":"site_key","title":"Site"}`
	fields[1] = `{"key":"task_accept","title":"Allow"}`
	for _, n := range []int{16, 17, 24, 25} {
		var m map[string]any
		if err := json.Unmarshal([]byte(mixedManifest), &m); err != nil {
			t.Fatal(err)
		}
		m["backend"].(map[string]any)["config"] = json.RawMessage("[" + strings.Join(fields[:n], ",") + "]")
		raw, err := json.Marshal(m)
		if err != nil {
			t.Fatal(err)
		}
		manifest, err := ParseManifest(raw, mixedFiles())
		if (n <= 24) != (err == nil) {
			t.Errorf("config count %d: %v", n, err)
		}
		if err == nil {
			marks := manifest.Capabilities()
			if slices.Contains(marks, "backend.config.extended") != (n > 16) || !slices.Contains(marks, "backend.site.tasks") {
				t.Errorf("config count %d: unexpected capabilities %v", n, marks)
			}
		}
	}
}

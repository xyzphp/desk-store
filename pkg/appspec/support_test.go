package appspec

import (
	"slices"
	"strings"
	"testing"
)

func TestSupportCapabilityIsReserved(t *testing.T) {
	manifest := `{"format":2,"slug":"customer-service","name":"Support","version":"1.0.0","entry":"index.html","icon":"icon.svg","requires":{"platform":1},"platform":{"uses":["support"]}}`
	parsed, err := ParseManifest([]byte(manifest), minimalFiles())
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(parsed.Capabilities(), "uses.support") {
		t.Error("the capability mark is missing")
	}
	if _, err = ParseManifest([]byte(strings.Replace(manifest, "customer-service", "sample-app", 1)), minimalFiles()); err == nil {
		t.Error("another application may not use support")
	}
}

func TestChannelDeclarationsAreAvailableToOtherApplications(t *testing.T) {
	manifest := `{"format":2,"slug":"sample-app","name":"Sample","version":"1.0.0","entry":"index.html","icon":"icon.svg","requires":{"platform":1},"platform":{"uses":["channels.configure","channels.receive","channels.observe","channels.content","channels.send"]}}`
	parsed, err := ParseManifest([]byte(manifest), minimalFiles())
	if err != nil {
		t.Fatal(err)
	}
	for _, capability := range []string{"configure", "receive", "observe", "content", "send"} {
		if !slices.Contains(parsed.Capabilities(), "uses.channels."+capability) {
			t.Errorf("missing channel capability %s", capability)
		}
	}
	if _, err := ParseManifest([]byte(strings.Replace(manifest, "channels.observe", "channels.readAll", 1)), minimalFiles()); err == nil {
		t.Fatal("unknown channel capability accepted")
	}
}

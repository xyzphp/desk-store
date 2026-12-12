package appspec

import "testing"

func TestOptionalBearerSummary(t *testing.T) {
	for _, mode := range []string{"bearer", "bearer_optional", "music_account"} {
		p := Proxy{Key: "library", Title: "Library", Upstream: "https://music.example.com", AuthType: mode, Paths: []string{"/api/tracks"}}
		if err := p.validate(0, map[string]bool{}); err != nil {
			t.Fatal(err)
		}
		got := Manifest{Proxies: []Proxy{p}}.Summarize().Proxies[0]
		if got.AuthType != mode || got.NeedsCredential != (mode == "bearer") {
			t.Fatalf("incorrect installation requirements: %+v", got)
		}
		if mode == "music_account" {
			p.Paths = []string{"/api/library/albums", "/api/favorites/tracks"}
			if err := p.validate(0, map[string]bool{}); err != nil {
				t.Fatal(err)
			}
			p.Methods = []string{"POST"}
			if p.validate(0, map[string]bool{}) == nil {
				t.Fatal("music catalogs must be read-only")
			}
			p.Methods = []string{"GET"}
			p.Paths = []string{"/api/auth/login"}
			if p.validate(0, map[string]bool{}) == nil {
				t.Fatal("apps must not access the host login route")
			}
		}
	}
}

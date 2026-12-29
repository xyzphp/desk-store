package main

import (
	"encoding/base64"
	"encoding/json"
	"path/filepath"
	"testing"

	"github.com/xyzphp/desk-store/pkg/appspec"
	"github.com/xyzphp/desk-store/sdk/apphost"
	"github.com/xyzphp/desk-store/sdk/appkit"
)

func TestPlansOwnershipRevisionAndDefault(t *testing.T) {
	manifest := &appspec.Manifest{
		Format: 2, Slug: "mortgage-calculator", Version: "1.0.0",
		Backend: &appspec.Backend{
			Runtime: "wasm", ABI: 1, Module: "backend/app.wasm",
			Storage: &appspec.BackendStorage{Account: true, AccountMode: appspec.AccountModeRows},
		},
	}
	host := apphost.New(apphost.WithManifest(manifest), apphost.WithAuthorizedUsers(1, 2))
	t.Cleanup(func() { host.Close() })
	if err := host.ApplyMigrationsFromDir(filepath.Join("..", "package", "backend", "migrations")); err != nil {
		t.Fatal(err)
	}
	const first = "0123456789abcdef0123456789abcdef"
	const second = "123456789abcdef0123456789abcdef0"
	const path = "/plans/" + first
	p := plan{
		Name: "Example", Terms: terms{"10", "2", "3", "equalPrincipal", "2025-01-01"},
		Rates:       map[string]float64{"6": 4, "360": 2},
		Prepayments: map[string][]prepayment{"2": {{1000, 1, "2025-02-01"}}},
	}
	call := func(user int64, method, target, query string, revision int, want int) []byte {
		t.Helper()
		req := appkit.RequestEnvelope{Path: target, Method: method, Query: query}
		if user > 0 {
			req.Context.User = &appkit.User{ID: user}
		}
		req.Context.Entry = "window"
		if method == "PUT" {
			body, err := json.Marshal(map[string]any{"plan": p, "revision": revision})
			if err != nil {
				t.Fatal(err)
			}
			req.BodyB64 = base64.StdEncoding.EncodeToString(body)
		}
		res, err := host.Do(req, router())
		if err != nil || res.Status != want {
			t.Fatalf("%s %s: status %d, want %d, err %v", method, target, res.Status, want, err)
		}
		body, err := base64.StdEncoding.DecodeString(res.BodyB64)
		if err != nil {
			t.Fatal(err)
		}
		return body
	}
	featured := func(user int64, expected string) {
		t.Helper()
		var result struct{ Document *document }
		if err := json.Unmarshal(call(user, "GET", "/featured", "", 0, 200), &result); err != nil {
			t.Fatal(err)
		}
		if result.Document == nil && expected != "" || result.Document != nil && result.Document.ID != expected {
			t.Fatal("unexpected default plan")
		}
	}
	call(0, "GET", "/featured", "", 0, 401)
	call(0, "PUT", path, "", 0, 401)
	call(1, "PUT", path, "", 0, 200)
	call(1, "PUT", path, "", 0, 200)
	call(2, "GET", path, "", 0, 404)
	call(2, "PUT", path, "", 1, 409)
	call(2, "DELETE", path, "revision=1", 0, 409)
	call(2, "POST", path, "revision=1", 0, 409)
	featured(2, "")
	var list struct{ Items []plan }
	if err := json.Unmarshal(call(2, "GET", "/plans", "", 0, 200), &list); err != nil || len(list.Items) != 0 {
		t.Fatal("another account saw a plan")
	}
	p.Name = "Updated"
	call(1, "PUT", path, "", 1, 200)
	call(1, "PUT", path, "", 1, 200)
	p.Name = "Another"
	call(1, "PUT", path, "", 1, 409)
	call(1, "DELETE", path, "revision=1", 0, 409)
	call(1, "PUT", "/plans/"+second, "", 0, 200)
	featured(1, first)
	call(1, "POST", "/plans/"+second, "revision=1", 0, 200)
	featured(1, second)
	call(1, "DELETE", "/plans/"+second, "revision=1", 0, 200)
	featured(1, first)
	p.Terms.Start = "2025-02-29"
	call(1, "PUT", path, "", 2, 400)
	p.Terms.Start = "2025-01-01"
	p.Rates["00"] = 3
	call(1, "PUT", path, "", 2, 400)
	delete(p.Rates, "00")
	p.Prepayments["1"] = []prepayment{{-1, 0, ""}}
	call(1, "PUT", path, "", 2, 400)
	call(1, "DELETE", path, "revision=2", 0, 200)
	featured(1, "")
}

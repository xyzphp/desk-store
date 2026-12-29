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

func TestProjectOwnershipAndRevision(t *testing.T) {
	manifest := &appspec.Manifest{
		Format: 2, Slug: "cube-wall", Version: "1.0.0",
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
	const path = "/projects/0123456789abcdef0123456789abcdef"
	wall := project{
		Name: "Sunset", Cols: 1, Rows: 1, Size: 5.7, Spaced: true, GapMM: 3,
		Pixels: []int{0, 1, 2, 3, 4, 5, 0, 1, 2}, Completed: []int{0},
	}
	call := func(userID int64, method, target, query string, revision int, want int) []byte {
		t.Helper()
		req := appkit.RequestEnvelope{Method: method, Path: target, Query: query}
		if userID != 0 {
			req.Context.User = &appkit.User{ID: userID}
		}
		req.Context.Entry = "window"
		if method == "PUT" {
			data, err := json.Marshal(map[string]any{"revision": revision, "project": wall})
			if err != nil {
				t.Fatal(err)
			}
			req.BodyB64 = base64.StdEncoding.EncodeToString(data)
		}
		res, err := host.Do(req, router())
		if err != nil || res.Status != want {
			t.Fatalf("%s %s: status %d, want %d, err %v", method, target, res.Status, want, err)
		}
		raw, err := base64.StdEncoding.DecodeString(res.BodyB64)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	call(0, "GET", "/projects", "", 0, 401)
	call(1, "PUT", path, "", 0, 200)
	call(1, "PUT", path, "", 0, 200)
	call(2, "GET", path, "", 0, 404)
	call(2, "PUT", path, "", 1, 409)
	call(2, "DELETE", path, "revision=1", 0, 409)
	var list struct{ Items []project }
	if err := json.Unmarshal(call(2, "GET", "/projects", "", 0, 200), &list); err != nil || len(list.Items) != 0 {
		t.Fatal("other account saw a project")
	}
	wall.Name = "Dusk"
	call(1, "PUT", path, "", 1, 200)
	call(1, "PUT", path, "", 1, 200)
	wall.Name = "Stale"
	call(1, "PUT", path, "", 1, 409)
	call(1, "DELETE", path, "revision=1", 0, 409)
	var saved struct {
		Project  project
		Revision int
	}
	if err := json.Unmarshal(call(1, "GET", path, "", 0, 200), &saved); err != nil ||
		saved.Revision != 2 || saved.Project.Name != "Dusk" || len(saved.Project.Completed) != 1 {
		t.Fatal("incorrect revision or lost changes")
	}
	wall.Completed = []int{1}
	call(1, "PUT", path, "", 2, 400)
	wall.Completed = nil
	wall.Pixels[0] = 6
	call(1, "PUT", path, "", 2, 400)
	call(1, "DELETE", path, "revision=2", 0, 200)
	call(1, "GET", path, "", 0, 404)
}

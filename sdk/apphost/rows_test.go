package apphost_test

import (
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"github.com/xyzphp/desk-store/pkg/appspec"
	"github.com/xyzphp/desk-store/sdk/apphost"
	"github.com/xyzphp/desk-store/sdk/appkit"
)

// TestAccountRowsIsolationAndOperations 覆盖 rows 模式的个人数据：属主隔离、统计、冲突处理与原始 SQL 拒绝。
func TestAccountRowsIsolationAndOperations(t *testing.T) {
	migDir := t.TempDir()
	acctDir := filepath.Join(migDir, "account")
	if err := os.MkdirAll(acctDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(acctDir, "0001_init.sql"), []byte(`CREATE TABLE notes (
  _owner_id INTEGER NOT NULL,
  id INTEGER NOT NULL,
  title TEXT NOT NULL,
  amount INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (_owner_id, id)
);`), 0o644); err != nil {
		t.Fatal(err)
	}
	manifest := &appspec.Manifest{
		Format: 2, Slug: "rows-demo", Version: "1.0.0",
		Backend: &appspec.Backend{Runtime: "wasm", ABI: 1, Module: "backend/app.wasm",
			Storage: &appspec.BackendStorage{Account: true, AccountMode: appspec.AccountModeRows}},
	}
	host := apphost.New(apphost.WithManifest(manifest), apphost.WithAuthorizedUsers(10, 20))
	defer host.Close()
	if err := host.ApplyMigrationsFromDir(migDir); err != nil {
		t.Fatalf("ApplyMigrationsFromDir: %v", err)
	}

	as := func(uid int64, fn func(c *appkit.Context)) {
		t.Helper()
		resp, err := host.Do(appkit.RequestEnvelope{Method: http.MethodGet, Path: "/x",
			Context: appkit.RequestContext{User: &appkit.User{ID: uid}}}, appkit.HandlerFunc(fn))
		if err != nil || resp.Status != http.StatusOK {
			t.Fatalf("Do(user %d) = %+v, %v", uid, resp, err)
		}
	}
	fail := func(format string, args ...any) { t.Errorf(format, args...) }

	as(10, func(c *appkit.Context) {
		notes := appkit.Me().Table("notes")
		if _, err := notes.Insert([]string{"id", "title", "amount"}, []any{1, "甲的第一条", 5}, []any{2, "甲的第二条", 7}); err != nil {
			fail("insert: %v", err)
		}
		info, err := appkit.DB("account").Info()
		if err != nil || info.Dialect != "sqlite" || info.AccountMode != "rows" {
			fail("info = %+v, %v", info, err)
		}
		if _, err := appkit.DB("account").Query(`SELECT * FROM notes`); err == nil {
			fail("raw SQL on rows account storage should be denied")
		}
		c.JSON(http.StatusOK, nil)
	})
	as(20, func(c *appkit.Context) {
		notes := appkit.Me().Table("notes")
		// 同一编号属于不同属主，不冲突。
		if _, err := notes.Insert([]string{"id", "title", "amount"}, []any{1, "乙的笔记", 100}); err != nil {
			fail("insert other owner: %v", err)
		}
		res, err := notes.Select(appkit.SelectOptions{})
		if err != nil || len(res.Rows) != 1 {
			fail("user 20 sees %v, %v", res, err)
		}
		if n, err := notes.Delete(nil); err != nil || n != 1 {
			fail("delete own rows = %d, %v", n, err)
		}
		c.JSON(http.StatusOK, nil)
	})
	as(10, func(c *appkit.Context) {
		notes := appkit.Me().Table("notes")
		where := appkit.Prefix("title", "甲")
		res, err := notes.Select(appkit.SelectOptions{Columns: []string{"id", "title"}, Where: &where,
			Order: []appkit.Order{{Column: "id", Desc: true}}})
		if err != nil || len(res.Rows) != 2 {
			fail("user 10 rows after other user's delete: %v, %v", res, err)
		}
		agg, err := notes.Aggregate(appkit.AggregateOptions{Aggregates: []appkit.Agg{{Fn: "count", As: "n"}, {Fn: "sum", Column: "amount", As: "total"}}})
		if err != nil || len(agg.Rows) != 1 {
			fail("aggregate = %v, %v", agg, err)
		}
		upsert, err := notes.InsertWith(appkit.InsertOptions{Columns: []string{"id", "title"}, Values: [][]any{{1, "改名"}},
			OnConflict: &appkit.OnConflict{Columns: []string{"id"}, Action: "update", Update: []string{"title"}}})
		if err != nil || upsert.RowsAffected != 1 {
			fail("upsert = %+v, %v", upsert, err)
		}
		one := appkit.Eq("id", 2)
		if n, err := notes.Update(map[string]any{"amount": 9}, &one); err != nil || n != 1 {
			fail("update = %d, %v", n, err)
		}
		if _, err := notes.Select(appkit.SelectOptions{Columns: []string{"_owner_id"}}); err == nil {
			fail("selecting _owner_id should be rejected")
		}
		bad := appkit.Eq("missing", 1)
		if _, err := notes.Delete(&bad); err == nil {
			fail("unknown column should be rejected")
		}
		c.JSON(http.StatusOK, nil)
	})

	// 没有登录调用者的入口不能访问个人数据。
	resp, err := host.Do(appkit.RequestEnvelope{Method: http.MethodGet, Path: "/x", Context: appkit.RequestContext{Entry: "schedule"}},
		appkit.HandlerFunc(func(c *appkit.Context) {
			if _, err := appkit.Me().Table("notes").Select(appkit.SelectOptions{}); err == nil {
				fail("schedule entry should not read account rows")
			}
			c.JSON(http.StatusOK, nil)
		}))
	if err != nil || resp.Status != http.StatusOK {
		t.Fatalf("schedule Do = %+v, %v", resp, err)
	}
}

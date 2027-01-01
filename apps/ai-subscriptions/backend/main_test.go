package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"path/filepath"
	"testing"

	"github.com/xyzphp/desk-store/pkg/appspec"
	"github.com/xyzphp/desk-store/sdk/apphost"
	"github.com/xyzphp/desk-store/sdk/appkit"
)

func setupHost(t *testing.T) *apphost.Host {
	t.Helper()
	migDir := filepath.Join("..", "package", "backend", "migrations")
	manifest := &appspec.Manifest{
		Format:  2,
		Slug:    "ai-subscriptions",
		Version: "1.0.0",
		Backend: &appspec.Backend{
			Runtime: "wasm",
			ABI:     1,
			Module:  "backend/app.wasm",
			Storage: &appspec.BackendStorage{
				Account:     true,
				AccountMode: appspec.AccountModeRows,
			},
		},
	}
	h := apphost.New(apphost.WithManifest(manifest), apphost.WithAuthorizedUsers(1, 2, 7))
	t.Cleanup(func() { h.Close() })
	if err := h.ApplyMigrationsFromDir(migDir); err != nil {
		t.Fatalf("ApplyMigrationsFromDir: %v", err)
	}
	return h
}

func callApp(t *testing.T, h *apphost.Host, userID int64, method, path, query string, body any) appkit.ResponseEnvelope {
	t.Helper()
	var bodyB64 string
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal body: %v", err)
		}
		bodyB64 = base64.StdEncoding.EncodeToString(raw)
	}
	var user *appkit.User
	if userID > 0 {
		user = &appkit.User{ID: userID}
	}
	resp, err := h.Do(appkit.RequestEnvelope{
		Method:  method,
		Path:    path,
		Query:   query,
		BodyB64: bodyB64,
		Context: appkit.RequestContext{User: user, Entry: "window"},
	}, buildRouter())
	if err != nil {
		t.Fatalf("dispatch %s %s: %v", method, path, err)
	}
	return resp
}

func decodeResp(t *testing.T, resp appkit.ResponseEnvelope, dst any) {
	t.Helper()
	raw, err := base64.StdEncoding.DecodeString(resp.BodyB64)
	if err != nil {
		t.Fatalf("decode b64: %v", err)
	}
	if err := json.Unmarshal(raw, dst); err != nil {
		t.Fatalf("unmarshal json (%s): %v", string(raw), err)
	}
}

func TestUserIsolationAndCurrencySummary(t *testing.T) {
	h := setupHost(t)

	// Unauthenticated request rejected.
	unauth := callApp(t, h, 0, http.MethodGet, "/overview", "", nil)
	if unauth.Status != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", unauth.Status)
	}

	// User 1 adds USD monthly ($20) and JPY yearly (¥12000).
	r1 := callApp(t, h, 1, http.MethodPost, "/subscriptions", "today=2026-06-10", map[string]any{
		"name":      "Cursor Pro",
		"category":  "ai_coding",
		"cycle":     "monthly",
		"amount":    20,
		"currency":  "USD",
		"startDate": "2026-06-01",
		"endDate":   "2026-07-01",
	})
	if r1.Status != http.StatusCreated {
		t.Fatalf("create sub 1 status=%d", r1.Status)
	}
	var created1 struct {
		OK           bool             `json:"ok"`
		Subscription subscriptionView `json:"subscription"`
	}
	decodeResp(t, r1, &created1)
	if created1.Subscription.CnyAmountMinor != 14500 || created1.Subscription.MonthlyCnyMinor != 14500 {
		t.Fatalf("unexpected USD->CNY conversion: %+v", created1.Subscription)
	}

	r2 := callApp(t, h, 1, http.MethodPost, "/subscriptions", "today=2026-06-10", map[string]any{
		"name":      "Midjourney 年费",
		"category":  "ai_media",
		"cycle":     "yearly",
		"amount":    12000,
		"currency":  "JPY",
		"startDate": "2026-06-01",
		"endDate":   "2027-06-01",
	})
	if r2.Status != http.StatusCreated {
		t.Fatalf("create sub 2 status=%d", r2.Status)
	}

	// User 2 must see zero subscriptions.
	ov2 := callApp(t, h, 2, http.MethodGet, "/overview", "today=2026-06-10", nil)
	if ov2.Status != http.StatusOK {
		t.Fatalf("user 2 overview status=%d", ov2.Status)
	}
	var p2 overviewPayload
	decodeResp(t, ov2, &p2)
	if len(p2.Subscriptions) != 0 || p2.Summary.MonthlyCnyMinor != 0 {
		t.Fatalf("user isolation broken: %+v", p2)
	}

	// User 1 summary: 145.00 + 48.00 = 193.00 CNY/mo.
	ov1 := callApp(t, h, 1, http.MethodGet, "/overview", "today=2026-06-10", nil)
	var p1 overviewPayload
	decodeResp(t, ov1, &p1)
	if p1.Summary.ActiveCount != 2 || p1.Summary.MonthlyCnyMinor != 19300 {
		t.Fatalf("unexpected summary: %+v", p1.Summary)
	}

	// Update USD exchange rate to 7.00 -> Cursor becomes ¥140.00/mo, total ¥188.00/mo.
	sr := callApp(t, h, 1, http.MethodPut, "/settings", "", map[string]any{
		"monthlyBudget": 200,
		"remindDays":    10,
		"rates":         map[string]float64{"USD": 7.0},
	})
	if sr.Status != http.StatusOK {
		t.Fatalf("update settings status=%d", sr.Status)
	}
	ov1After := callApp(t, h, 1, http.MethodGet, "/overview", "today=2026-06-10", nil)
	decodeResp(t, ov1After, &p1)
	if p1.Summary.MonthlyCnyMinor != 18800 || p1.Summary.MonthlyBudgetMinor != 20000 {
		t.Fatalf("custom rate summary mismatch: %+v", p1.Summary)
	}

	// Renew Cursor Pro: 2026-07-01 -> 2026-08-01.
	rr := callApp(t, h, 1, http.MethodPost, "/subscriptions/"+created1.Subscription.ID+"/renew", "today=2026-06-10", nil)
	if rr.Status != http.StatusOK {
		t.Fatalf("renew status=%d", rr.Status)
	}
	var renewed struct {
		Subscription subscriptionView `json:"subscription"`
	}
	decodeResp(t, rr, &renewed)
	if renewed.Subscription.StartDate != "2026-07-01" || renewed.Subscription.EndDate != "2026-08-01" {
		t.Fatalf("unexpected renewed range: %+v", renewed.Subscription)
	}
}

func TestAddCycleMonthsClampsEndOfMonth(t *testing.T) {
	jan31, _ := parseDate("2026-01-31")
	if got := addCycleMonths(jan31, 1).Format("2006-01-02"); got != "2026-02-28" {
		t.Fatalf("expected 2026-02-28, got %s", got)
	}
	if got := addCycleMonths(jan31, 12).Format("2006-01-02"); got != "2027-01-31" {
		t.Fatalf("expected 2027-01-31, got %s", got)
	}
}

func TestMCPToolsWorkflow(t *testing.T) {
	h := setupHost(t)
	created := callApp(t, h, 7, http.MethodPost, "/tools/create-subscription", "", map[string]any{
		"name":      "Claude Pro",
		"category":  "ai_chat",
		"cycle":     "monthly",
		"amount":    20,
		"currency":  "USD",
		"startDate": "2026-05-01",
	})
	if created.Status != http.StatusCreated {
		t.Fatalf("mcp create status=%d", created.Status)
	}
	var cResp struct {
		Subscription subscriptionView `json:"subscription"`
	}
	decodeResp(t, created, &cResp)
	if cResp.Subscription.EndDate != "2026-06-01" {
		t.Fatalf("expected auto endDate 2026-06-01, got %s", cResp.Subscription.EndDate)
	}

	listed := callApp(t, h, 7, http.MethodPost, "/tools/list-subscriptions", "", map[string]any{"status": "active"})
	if listed.Status != http.StatusOK {
		t.Fatalf("mcp list status=%d", listed.Status)
	}
	deleted := callApp(t, h, 7, http.MethodPost, "/tools/delete-subscription", "", map[string]any{"id": cResp.Subscription.ID})
	if deleted.Status != http.StatusOK {
		t.Fatalf("mcp delete status=%d", deleted.Status)
	}
}

func TestCheckDueRemindsOncePerPeriodAndOnTheLastDay(t *testing.T) {
	h := apphostWithReminders(t)
	today := resolveToday("")
	day := func(offset int) string { return today.AddDate(0, 0, offset).Format("2006-01-02") }
	add := func(user int64, name, end, status string) string {
		t.Helper()
		resp := callApp(t, h, user, http.MethodPost, "/subscriptions", "", map[string]any{
			"name": name, "category": "ai_chat", "cycle": "monthly", "amount": 20, "currency": "USD",
			"startDate": today.AddDate(0, -1, 0).Format("2006-01-02"), "endDate": end, "status": status,
		})
		if resp.Status != http.StatusOK && resp.Status != http.StatusCreated {
			t.Fatalf("create %s: %d", name, resp.Status)
		}
		var created struct {
			Subscription struct {
				ID string `json:"id"`
			} `json:"subscription"`
		}
		decodeResp(t, resp, &created)
		return created.Subscription.ID
	}
	check := func(user int64, on string) string {
		t.Helper()
		resp := callApp(t, h, user, http.MethodPost, "/jobs/check-due", "", map[string]any{
			"action": "check-due", "schedule_id": "s", "run_id": "r", "zone": "Asia/Shanghai", "local_time": on + "T09:00",
			"params": map[string]any{}, "scheduled_at": 1, "triggered_at": 1,
		})
		if resp.Status != http.StatusOK {
			t.Fatalf("check-due: %d", resp.Status)
		}
		var answer struct {
			Summary string `json:"summary"`
		}
		decodeResp(t, resp, &answer)
		return answer.Summary
	}
	add(1, "Later", day(30), "active")
	add(1, "Paused", day(1), "paused")
	add(1, "Soon", day(1), "active")
	add(2, "Other", day(1), "active")

	if got := check(1, day(0)); got != "已提醒 1 项订阅即将到期" {
		t.Fatalf("first check: %q", got)
	}
	if got := check(1, day(0)); got != "没有需要提醒的订阅" {
		t.Fatalf("second check: %q", got)
	}
	if got := check(1, day(1)); got != "已提醒 1 项订阅即将到期" {
		t.Fatalf("last day: %q", got)
	}
	if got := check(1, day(1)); got != "没有需要提醒的订阅" {
		t.Fatalf("last day again: %q", got)
	}
	notices := h.Notifications()
	if len(notices) != 2 || notices[0].UserID != 1 || notices[0].Title != "1 项 AI 订阅即将到期" || notices[0].Body != "Soon：明天到期" || notices[1].Body != "Soon：今天到期" {
		t.Fatalf("notices: %+v", notices)
	}
}

func apphostWithReminders(t *testing.T) *apphost.Host {
	t.Helper()
	h := apphost.New(apphost.WithAuthorizedUsers(1, 2), apphost.WithManifest(&appspec.Manifest{
		Format: 2, Slug: "ai-subscriptions", Version: "1.1.0",
		Platform: &appspec.Platform{Uses: []string{"notify", "schedules"}},
		Backend: &appspec.Backend{
			Runtime: "wasm", ABI: 1, Module: "backend/app.wasm",
			Storage: &appspec.BackendStorage{Account: true, AccountMode: appspec.AccountModeRows},
		},
	}))
	t.Cleanup(func() { h.Close() })
	if err := h.ApplyMigrationsFromDir(filepath.Join("..", "package", "backend", "migrations")); err != nil {
		t.Fatal(err)
	}
	return h
}

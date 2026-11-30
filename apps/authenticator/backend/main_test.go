package main

import (
	"bytes"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/xyzphp/desk-store/sdk/apphost"
	"github.com/xyzphp/desk-store/sdk/appkit"
)

const testEntryID = "00000000000000000000000000000001"

type updateFaultHost struct {
	appkit.HostAdapter
	conflict bool
	matched  bool
}

type insertCaptureHost struct {
	appkit.HostAdapter
	sealed []byte
}

func (h *insertCaptureHost) DBCall(payload []byte) ([]byte, error) {
	var call struct {
		Scope string `json:"scope"`
		Op    string `json:"op"`
		SQL   string `json:"sql"`
		Args  []any  `json:"args"`
	}
	if err := json.Unmarshal(payload, &call); err != nil {
		return nil, err
	}
	if call.Op == "exec" && strings.HasPrefix(strings.TrimSpace(call.SQL), "INSERT OR IGNORE INTO authenticator_entries") {
		if call.Scope != "account" || len(call.Args) != 4 {
			return nil, errors.New("unexpected enrollment write")
		}
		var ok bool
		h.sealed, ok = appkit.DecodeBlob(call.Args[1])
		if !ok {
			return nil, errors.New("enrollment write did not contain encrypted bytes")
		}
		// Capture the encrypted INSERT ... SELECT payload; the local SQL runner
		// only supports VALUES inserts. This test exercises POST validation and encryption.
		return json.Marshal(appkit.DBExecResult{RowsAffected: 1})
	}
	return h.HostAdapter.DBCall(payload)
}

func TestAddBase32EntryWithoutName(t *testing.T) {
	for _, metadata := range []map[string]string{{}, {"name": ""}, {"name": " \t\r\n\u3000 "}} {
		host := fixtureVault(t)
		adapter := &insertCaptureHost{HostAdapter: host}
		const newID = "00000000000000000000000000000002"
		input := map[string]string{"id": newID, "source": "GEZDGNBVGY3TQOJQ"}
		for key, value := range metadata {
			input[key] = value
		}
		body, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		response, err := host.Do(appkit.RequestEnvelope{
			Method: http.MethodPost, Path: "/entries", BodyB64: base64.StdEncoding.EncodeToString(body),
			Context: appkit.RequestContext{User: &appkit.User{ID: 1}},
		}, appkit.HandlerFunc(func(c *appkit.Context) {
			restore := appkit.SetHostAdapter(adapter)
			defer restore()
			buildRouter().ServeApp(c)
		}))
		if err != nil || response.Status != http.StatusNoContent || len(adapter.sealed) == 0 {
			t.Fatalf("unnamed Base32 import status=%d err=%v", response.Status, err)
		}
		master, _ := hex.DecodeString(strings.Repeat("ab", 32))
		owner, _, err := accountKey(master, 1)
		if err != nil {
			t.Fatal(err)
		}
		raw, err := owner.Open(nil, nil, adapter.sealed, []byte(newID))
		if err != nil {
			t.Fatal(err)
		}
		var entry enrollment
		if err := json.Unmarshal(raw, &entry); err != nil {
			t.Fatal(err)
		}
		if entry.Name != "" || entry.SiteURL != "" || entry.Account != "" || string(entry.Seed) != "1234567890" ||
			entry.Algorithm != "SHA1" || entry.Digits != 6 || entry.Period != 30 {
			t.Fatal("unnamed import changed metadata or TOTP defaults")
		}
		other, _, err := accountKey(master, 2)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := other.Open(nil, nil, adapter.sealed, []byte(newID)); err == nil {
			t.Fatal("another account decrypted the unnamed import")
		}
	}
}

func (h *updateFaultHost) DBCall(payload []byte) ([]byte, error) {
	var call struct {
		Op  string `json:"op"`
		SQL string `json:"sql"`
	}
	if err := json.Unmarshal(payload, &call); err != nil {
		return nil, err
	}
	if call.Op == "exec" && strings.HasPrefix(strings.TrimSpace(call.SQL), "UPDATE authenticator_entries SET sealed") {
		h.matched = true
		if h.conflict {
			return json.Marshal(appkit.DBExecResult{})
		}
		return nil, errors.New("synthetic storage failure")
	}
	return h.HostAdapter.DBCall(payload)
}

func TestEntryUpdateFailureKeepsOriginalRecord(t *testing.T) {
	for _, conflict := range []bool{false, true} {
		for _, name := range []string{"Changed", "", " \t\u3000 "} {
			host := fixtureVault(t)
			adapter := &updateFaultHost{HostAdapter: host, conflict: conflict}
			router := buildRouter()
			body, _ := json.Marshal(map[string]string{"name": name})
			response, err := host.Do(appkit.RequestEnvelope{
				Method: http.MethodPatch, Path: "/entries/" + testEntryID, BodyB64: base64.StdEncoding.EncodeToString(body),
				Context: appkit.RequestContext{User: &appkit.User{ID: 1}},
			}, appkit.HandlerFunc(func(c *appkit.Context) {
				restore := appkit.SetHostAdapter(adapter)
				defer restore()
				router.ServeApp(c)
			}))
			expected := http.StatusInternalServerError
			if conflict {
				expected = http.StatusConflict
			}
			if err != nil || !adapter.matched || response.Status != expected {
				t.Fatalf("update failure conflict=%v status=%d intercepted=%v err=%v", conflict, response.Status, adapter.matched, err)
			}
			entries := readTestEntries(t, requestVault(t, host, 1, http.MethodGet, "/entries", nil))
			if len(entries) != 1 || entries[0].Name != "Example: original" || !entries[0].OnDesktop {
				t.Fatal("failed update changed the original record")
			}
		}
	}
}

func fixtureVault(t *testing.T) *apphost.Host {
	t.Helper()
	host, err := apphost.NewFromAppDir("..",
		apphost.WithConfig(map[string]string{"vault_key": strings.Repeat("ab", 32)}),
		apphost.WithAuthorizedUsers(1, 2))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { host.Close() })
	// The lightweight local SQL runner supports VALUES inserts. Seed a synthetic
	// encrypted legacy record to exercise the normal PATCH and GET entry points.
	response, err := host.Do(appkit.RequestEnvelope{
		Method: http.MethodGet, Path: "/entries", Context: appkit.RequestContext{User: &appkit.User{ID: 1}},
	}, appkit.HandlerFunc(func(c *appkit.Context) {
		v := openVault(c, true)
		if v == nil {
			return
		}
		defer v.db.Close()
		entry, err := parseEnrollment("Example: original", "GEZDGNBVGY3TQOJQ")
		if err != nil {
			t.Fatal(err)
		}
		entry.Period = 45
		raw, _ := json.Marshal(entry)
		sealed := v.box.Seal(nil, nil, raw, []byte(testEntryID))
		if _, err := v.db.Exec(`INSERT INTO authenticator_entries (id, sealed, on_desktop, created_at) VALUES (?, ?, 1, 1)`, testEntryID, sealed); err != nil {
			t.Fatal(err)
		}
		c.NoContent()
	}))
	if err != nil || response.Status != http.StatusNoContent {
		t.Fatalf("fixture status=%d err=%v", response.Status, err)
	}
	return host
}

func requestVault(t *testing.T, host *apphost.Host, user int64, method, path string, payload any) appkit.ResponseEnvelope {
	t.Helper()
	var body []byte
	if payload != nil {
		var err error
		body, err = json.Marshal(payload)
		if err != nil {
			t.Fatal(err)
		}
	}
	response, err := host.Do(appkit.RequestEnvelope{
		Method: method, Path: path, BodyB64: base64.StdEncoding.EncodeToString(body),
		Context: appkit.RequestContext{User: &appkit.User{ID: user}},
	}, buildRouter())
	if err != nil {
		t.Fatal(err)
	}
	return response
}

func readTestEntries(t *testing.T, response appkit.ResponseEnvelope) []publicEntry {
	t.Helper()
	if response.Status != http.StatusOK {
		t.Fatalf("read status=%d", response.Status)
	}
	raw, err := base64.StdEncoding.DecodeString(response.BodyB64)
	if err != nil {
		t.Fatal(err)
	}
	var result struct {
		Entries []publicEntry `json:"entries"`
	}
	if err := json.Unmarshal(raw, &result); err != nil {
		t.Fatal(err)
	}
	return result.Entries
}

func TestRenameRetainsEncryptedEnrollmentAndDesktopSelection(t *testing.T) {
	host := fixtureVault(t)
	response := requestVault(t, host, 1, http.MethodPatch, "/entries/"+testEntryID, map[string]any{
		"name": "  Example: renamed  ", "siteUrl": "https://example.com/login", "account": "alice@example.com",
	})
	if response.Status != http.StatusNoContent {
		t.Fatalf("rename status=%d", response.Status)
	}
	entries := readTestEntries(t, requestVault(t, host, 1, http.MethodGet, "/widget", nil))
	if len(entries) != 1 || entries[0].Name != "Example: renamed" || !entries[0].OnDesktop || entries[0].PeriodMS != 45000 {
		t.Fatal("rename changed the selection or period, or failed to update the name")
	}
	if entries[0].SiteURL != "https://example.com/login" || entries[0].Account != "alice@example.com" {
		t.Fatal("updated metadata is missing from the card response")
	}
	response, err := host.Do(appkit.RequestEnvelope{
		Method: http.MethodGet, Path: "/entries", Context: appkit.RequestContext{User: &appkit.User{ID: 1}},
	}, appkit.HandlerFunc(func(c *appkit.Context) {
		v := openVault(c, false)
		if v == nil {
			return
		}
		defer v.db.Close()
		var sealed []byte
		if err := v.db.QueryRow(`SELECT sealed FROM authenticator_entries WHERE id = ?`, testEntryID).Scan(&sealed); err != nil {
			t.Fatal(err)
		}
		if bytes.Contains(sealed, []byte("Example: renamed")) || bytes.Contains(sealed, []byte("example.com")) {
			t.Fatal("entry metadata was stored as plaintext")
		}
		raw, err := v.box.Open(nil, nil, sealed, []byte(testEntryID))
		if err != nil {
			t.Fatal(err)
		}
		var entry enrollment
		if err := json.Unmarshal(raw, &entry); err != nil {
			t.Fatal(err)
		}
		if entry.Name != "Example: renamed" || entry.Algorithm != "SHA1" || entry.Digits != 6 || entry.Period != 45 || string(entry.Seed) != "1234567890" {
			t.Fatal("rename changed enrollment parameters")
		}
		if entry.SiteURL != "https://example.com/login" || entry.Account != "alice@example.com" {
			t.Fatal("entry metadata was not encrypted with the enrollment")
		}
		master, _ := hex.DecodeString(strings.Repeat("ab", 32))
		other, _, _ := accountKey(master, 2)
		if _, err := other.Open(nil, nil, sealed, []byte(testEntryID)); err == nil {
			t.Fatal("another account can decrypt the renamed entry")
		}
		c.NoContent()
	}))
	if err != nil || response.Status != http.StatusNoContent {
		t.Fatalf("inspect status=%d err=%v", response.Status, err)
	}
	if response := requestVault(t, host, 2, http.MethodPatch, "/entries/"+testEntryID, map[string]any{"name": "Other"}); response.Status != http.StatusNotFound {
		t.Fatalf("cross-account rename status=%d", response.Status)
	}
	if entries := readTestEntries(t, requestVault(t, host, 2, http.MethodGet, "/entries", nil)); len(entries) != 0 {
		t.Fatal("another account can list the entry")
	}
	if response := requestVault(t, host, 1, http.MethodPatch, "/entries/"+testEntryID, map[string]any{"name": "Final", "onDesktop": false}); response.Status != http.StatusNoContent {
		t.Fatalf("combined update status=%d", response.Status)
	}
	if entries := readTestEntries(t, requestVault(t, host, 1, http.MethodGet, "/widget", nil)); len(entries) != 0 {
		t.Fatal("combined update did not remove the desktop entry")
	}
	if response := requestVault(t, host, 1, http.MethodPatch, "/entries/"+testEntryID, map[string]any{"siteUrl": "", "account": ""}); response.Status != http.StatusNoContent {
		t.Fatalf("clear metadata status=%d", response.Status)
	}
	entries = readTestEntries(t, requestVault(t, host, 1, http.MethodGet, "/entries", nil))
	if len(entries) != 1 || entries[0].Name != "Final" || entries[0].Account != "" || entries[0].SiteURL != "" || entries[0].OnDesktop {
		t.Fatal("clearing metadata changed another field")
	}
}

func TestClearNameRetainsEncryptedEnrollmentAndOtherMetadata(t *testing.T) {
	for _, name := range []string{"", " ", " \t\r\n\u3000 "} {
		host := fixtureVault(t)
		response := requestVault(t, host, 1, http.MethodPatch, "/entries/"+testEntryID, map[string]any{
			"siteUrl": "https://example.com/login", "account": "alice@example.com",
		})
		if response.Status != http.StatusNoContent {
			t.Fatalf("set metadata status=%d", response.Status)
		}
		response = requestVault(t, host, 1, http.MethodPatch, "/entries/"+testEntryID, map[string]any{"name": name})
		if response.Status != http.StatusNoContent {
			t.Fatalf("clear name status=%d", response.Status)
		}
		entries := readTestEntries(t, requestVault(t, host, 1, http.MethodGet, "/widget", nil))
		if len(entries) != 1 || entries[0].Name != "" || entries[0].SiteURL != "https://example.com/login" ||
			entries[0].Account != "alice@example.com" || !entries[0].OnDesktop || entries[0].PeriodMS != 45000 {
			t.Fatal("clearing the name changed other public entry fields")
		}
		response, err := host.Do(appkit.RequestEnvelope{
			Method: http.MethodGet, Path: "/entries", Context: appkit.RequestContext{User: &appkit.User{ID: 1}},
		}, appkit.HandlerFunc(func(c *appkit.Context) {
			v := openVault(c, false)
			if v == nil {
				return
			}
			defer v.db.Close()
			var sealed []byte
			if err := v.db.QueryRow(`SELECT sealed FROM authenticator_entries WHERE id = ?`, testEntryID).Scan(&sealed); err != nil {
				t.Fatal(err)
			}
			if bytes.Contains(sealed, []byte("example.com")) {
				t.Fatal("clearing the name exposed plaintext metadata")
			}
			raw, err := v.box.Open(nil, nil, sealed, []byte(testEntryID))
			if err != nil {
				t.Fatal(err)
			}
			var entry enrollment
			if err := json.Unmarshal(raw, &entry); err != nil {
				t.Fatal(err)
			}
			if entry.Name != "" || entry.SiteURL != "https://example.com/login" || entry.Account != "alice@example.com" ||
				entry.Algorithm != "SHA1" || entry.Digits != 6 || entry.Period != 45 || string(entry.Seed) != "1234567890" {
				t.Fatal("clearing the name changed the encrypted enrollment")
			}
			master, _ := hex.DecodeString(strings.Repeat("ab", 32))
			other, _, _ := accountKey(master, 2)
			if _, err := other.Open(nil, nil, sealed, []byte(testEntryID)); err == nil {
				t.Fatal("another account decrypted the unnamed entry")
			}
			c.NoContent()
		}))
		if err != nil || response.Status != http.StatusNoContent {
			t.Fatalf("inspect unnamed entry status=%d err=%v", response.Status, err)
		}
		if response := requestVault(t, host, 2, http.MethodPatch, "/entries/"+testEntryID, map[string]any{"name": ""}); response.Status != http.StatusNotFound {
			t.Fatalf("cross-account clear status=%d", response.Status)
		}
		response = requestVault(t, host, 1, http.MethodPatch, "/entries/"+testEntryID, map[string]any{"account": "updated@example.com"})
		if response.Status != http.StatusNoContent {
			t.Fatalf("edit unnamed entry status=%d", response.Status)
		}
		entries = readTestEntries(t, requestVault(t, host, 1, http.MethodGet, "/entries", nil))
		if len(entries) != 1 || entries[0].Name != "" || entries[0].Account != "updated@example.com" {
			t.Fatal("omitting the name during another update restored a name")
		}
	}
}

func TestRenameRejectsInvalidInputAndDeletedEntry(t *testing.T) {
	host := fixtureVault(t)
	for _, payload := range []map[string]any{
		{}, {"name": "line\nbreak"}, {"name": strings.Repeat("字", 101)}, {"name": "valid", "seed": "unexpected"},
		{"siteUrl": "javascript:alert(1)"}, {"siteUrl": "https://user:pass@example.com"},
		{"siteUrl": "https://example.com/?token=value"}, {"account": "line\nbreak"}, {"account": strings.Repeat("字", 101)},
	} {
		if response := requestVault(t, host, 1, http.MethodPatch, "/entries/"+testEntryID, payload); response.Status != http.StatusBadRequest {
			t.Fatalf("invalid rename status=%d", response.Status)
		}
	}
	if response := requestVault(t, host, 1, http.MethodDelete, "/entries/"+testEntryID, nil); response.Status != http.StatusNoContent {
		t.Fatalf("delete status=%d", response.Status)
	}
	if response := requestVault(t, host, 1, http.MethodPatch, "/entries/"+testEntryID, map[string]any{"name": "Missing"}); response.Status != http.StatusNotFound {
		t.Fatalf("deleted rename status=%d", response.Status)
	}
}

func TestWidgetCardsRetainLegacyEntriesAndFollowSelection(t *testing.T) {
	host := fixtureVault(t)
	read := func(user int64) struct {
		Entries []publicEntry `json:"entries"`
		Cards   []widgetCard  `json:"cards"`
	} {
		t.Helper()
		response := requestVault(t, host, user, http.MethodGet, "/widget", nil)
		if response.Status != http.StatusOK {
			t.Fatalf("widget status=%d", response.Status)
		}
		raw, err := base64.StdEncoding.DecodeString(response.BodyB64)
		var result struct {
			Entries []publicEntry `json:"entries"`
			Cards   []widgetCard  `json:"cards"`
		}
		if err != nil || json.Unmarshal(raw, &result) != nil {
			t.Fatal("invalid widget JSON")
		}
		return result
	}
	result := read(1)
	if len(result.Entries) != 1 || len(result.Cards) != 1 {
		t.Fatal("widget omitted the legacy entry or native card")
	}
	entry, card := result.Entries[0], result.Cards[0]
	if card.ID != entry.ID || card.Title != "Example" || card.Subtitle != "original" ||
		card.Value != entry.Code || card.ValidForMS != entry.ValidForMS || card.PeriodMS != entry.PeriodMS {
		t.Fatal("native card lost identity, legacy metadata, value or lifetime")
	}
	response := requestVault(t, host, 1, http.MethodPatch, "/entries/"+testEntryID, map[string]any{"name": " "})
	if response.Status != http.StatusNoContent {
		t.Fatalf("clear widget name status=%d", response.Status)
	}
	result = read(1)
	if len(result.Entries) != 1 || len(result.Cards) != 1 {
		t.Fatal("unnamed entry was omitted from widget data")
	}
	entry, card = result.Entries[0], result.Cards[0]
	if entry.Name != "" || card.Title != "" || card.Subtitle != "" || card.Detail != "" ||
		card.ID != entry.ID || card.Value != entry.Code || card.ValidForMS != entry.ValidForMS || card.PeriodMS != entry.PeriodMS {
		t.Fatal("unnamed widget supplied fallback metadata or changed the value or lifetime")
	}
	other := read(2)
	if other.Cards == nil || len(other.Cards) != 0 || len(other.Entries) != 0 {
		t.Fatal("another account received cards or an ambiguous empty collection")
	}
	response = requestVault(t, host, 1, http.MethodPatch, "/entries/"+testEntryID, map[string]any{"onDesktop": false})
	if response.Status != http.StatusNoContent {
		t.Fatalf("unpin status=%d", response.Status)
	}
	result = read(1)
	if result.Cards == nil || len(result.Cards) != 0 || len(result.Entries) != 0 {
		t.Fatal("unselected entry remained in widget data")
	}
}

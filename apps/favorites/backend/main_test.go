package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"net/url"
	"strings"
	"testing"

	"github.com/xyzphp/desk-store/sdk/apphost"
	"github.com/xyzphp/desk-store/sdk/appkit"
)

const sampleBookmarks = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<TITLE>Bookmarks</TITLE><H1>Bookmarks</H1>
<DL><p>
<DT><H3 PERSONAL_TOOLBAR_FOLDER="true">书签栏</H3>
<DL><p>
<DT><A HREF="https://example.com/">示例</A>
<DT><H3>工具</H3>
<DL><p><DT><A HREF="https://example.org/docs">文档</A></DL><p>
</DL><p>
</DL><p>`

func fixture(t *testing.T, opts ...apphost.Option) *apphost.Host {
	t.Helper()
	host, err := apphost.NewFromAppDir("..", append([]apphost.Option{apphost.WithAuthorizedUsers(1, 2)}, opts...)...)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(host.Close)
	return host
}

func call(t *testing.T, host *apphost.Host, user int64, method, target string, body any) (int, map[string]any) {
	t.Helper()
	path, query, _ := strings.Cut(target, "?")
	req := appkit.RequestEnvelope{Method: method, Path: path, Query: query, Context: appkit.RequestContext{Entry: "window"}}
	if user > 0 {
		req.Context.User = &appkit.User{ID: user}
	}
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		req.BodyB64 = base64.StdEncoding.EncodeToString(raw)
	}
	res, err := host.Do(req, buildRouter())
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := base64.StdEncoding.DecodeString(res.BodyB64)
	var out map[string]any
	_ = json.Unmarshal(raw, &out)
	return res.Status, out
}

func importSample(t *testing.T, host *apphost.Host, user int64) {
	t.Helper()
	upload := func() appkit.UploadInfo {
		info, err := host.StageUpload("account", user, "bookmarks.html", "text/html", []byte(sampleBookmarks))
		if err != nil {
			t.Fatal(err)
		}
		return info
	}
	status, preview := call(t, host, user, http.MethodPost, "/preview", map[string]any{"upload": upload()})
	if status != http.StatusOK || preview["digest"] == "" {
		t.Fatalf("preview: %d %v", status, preview)
	}
	digest := preview["digest"].(string)
	status, imported := call(t, host, user, http.MethodPost, "/import?root=0&digest="+url.QueryEscape(digest), map[string]any{"upload": upload()})
	if status != http.StatusOK {
		t.Fatalf("import: %d %v", status, imported)
	}
}

func libraryNodes(t *testing.T, host *apphost.Host, user int64) []map[string]any {
	t.Helper()
	status, page := call(t, host, user, http.MethodGet, "/library", nil)
	if status != http.StatusOK {
		t.Fatalf("library: %d %v", status, page)
	}
	items, _ := page["nodes"].([]any)
	nodes := make([]map[string]any, 0, len(items))
	for _, item := range items {
		nodes = append(nodes, item.(map[string]any))
	}
	return nodes
}

func TestImportPreviewAndLibrary(t *testing.T) {
	host := fixture(t)
	importSample(t, host, 1)
	nodes := libraryNodes(t, host, 1)
	links := 0
	for _, node := range nodes {
		if node["kind"] == "link" {
			links++
		}
	}
	if links != 2 {
		t.Fatalf("imported links = %d, nodes %v", links, nodes)
	}
	// 个人数据按账号隔离。
	if other := libraryNodes(t, host, 2); len(other) != 0 {
		t.Fatalf("account 2 sees %d nodes", len(other))
	}
}

func TestImportRejectsChangedDigest(t *testing.T) {
	host := fixture(t)
	info, err := host.StageUpload("account", 1, "bookmarks.html", "text/html", []byte(sampleBookmarks))
	if err != nil {
		t.Fatal(err)
	}
	status, out := call(t, host, 1, http.MethodPost, "/import?root=0&digest=bad", map[string]any{"upload": info})
	if status != http.StatusConflict || out["error"] != "书签文件已变化，请重新预览" {
		t.Fatalf("digest mismatch: %d %v", status, out)
	}
}

func TestManualNodesMoveReorderDelete(t *testing.T) {
	host := fixture(t)
	status, folder := call(t, host, 1, http.MethodPost, "/nodes", map[string]any{"kind": "folder", "title": "常用"})
	if status != http.StatusCreated {
		t.Fatalf("create folder: %d %v", status, folder)
	}
	folderID := int(folder["node"].(map[string]any)["id"].(float64))
	if folderID != -1 {
		t.Fatalf("first manual node id = %d, want -1", folderID)
	}
	status, link := call(t, host, 1, http.MethodPost, "/nodes", map[string]any{"kind": "link", "title": "示例", "url": "https://example.com"})
	if status != http.StatusCreated {
		t.Fatalf("create link: %d %v", status, link)
	}
	linkID := int(link["node"].(map[string]any)["id"].(float64))
	status, moved := call(t, host, 1, http.MethodPut, "/move", map[string]any{"id": linkID, "parentId": folderID})
	if status != http.StatusOK || int(moved["node"].(map[string]any)["parentId"].(float64)) != folderID {
		t.Fatalf("move: %d %v", status, moved)
	}
	status, second := call(t, host, 1, http.MethodPost, "/nodes", map[string]any{"kind": "link", "title": "另一个", "url": "https://example.org"})
	if status != http.StatusCreated {
		t.Fatalf("create second: %d %v", status, second)
	}
	secondID := int(second["node"].(map[string]any)["id"].(float64))
	if status, out := call(t, host, 1, http.MethodPut, "/move", map[string]any{"id": secondID, "parentId": folderID}); status != http.StatusOK {
		t.Fatalf("move second: %d %v", status, out)
	}
	if status, out := call(t, host, 1, http.MethodPut, "/reorder", map[string]any{"parentId": folderID, "ids": []int{secondID, linkID}}); status != http.StatusOK {
		t.Fatalf("reorder: %d %v", status, out)
	}
	if status, out := call(t, host, 1, http.MethodPut, "/reorder", map[string]any{"parentId": folderID, "ids": []int{secondID}}); status != http.StatusBadRequest {
		t.Fatalf("partial reorder must fail: %d %v", status, out)
	}
	if status, out := call(t, host, 1, http.MethodDelete, "/nodes/"+itoa(folderID), nil); status != http.StatusOK {
		t.Fatalf("delete folder: %d %v", status, out)
	}
	if nodes := libraryNodes(t, host, 1); len(nodes) != 0 {
		t.Fatalf("cascade delete left %v", nodes)
	}
}

func TestUpdateRules(t *testing.T) {
	icon := "data:image/png;base64,iVBORw0KGgo="
	node := bookmarkNode{ID: -1, Kind: "link", URL: "https://example.com/", IconData: icon, DisplayMode: "icon", OpenMode: "tab"}
	updated, err := applyBookmarkUpdate(node, bookmarkMutation{Title: "新", URL: "https://example.org/"})
	if err != nil {
		t.Fatal(err)
	}
	if updated.IconData != "" || updated.DisplayMode != "card" {
		t.Fatalf("changing URL must clear icon and leave icon mode: %+v", updated)
	}
	size := 24
	if _, err := applyBookmarkUpdate(node, bookmarkMutation{Title: "新", URL: "https://example.com/", IconSize: &size}); err == nil {
		t.Fatal("links must not accept iconSize")
	}
}

func TestDesktopStateFollowsSetting(t *testing.T) {
	host := fixture(t)
	if status, out := call(t, host, 1, http.MethodGet, "/desktop/state", nil); status != http.StatusOK || out["available"] != false {
		t.Fatalf("default state: %d %v", status, out)
	}
	if status, out := call(t, host, 1, http.MethodPut, "/settings", map[string]any{"desktopEnabled": true}); status != http.StatusOK {
		t.Fatalf("settings: %d %v", status, out)
	}
	if _, out := call(t, host, 1, http.MethodGet, "/desktop/state", nil); out["available"] != true {
		t.Fatalf("enabled state: %v", out)
	}
	if _, out := call(t, host, 2, http.MethodGet, "/desktop/state", nil); out["available"] != false {
		t.Fatalf("setting must be per account: %v", out)
	}
}

func TestIconExtractionUsesHostFetch(t *testing.T) {
	png := mustPNG(t)
	host := fixture(t, apphost.WithHTTPHandler(func(req appkit.HTTPRequest) (appkit.HTTPResponse, error) {
		switch {
		case req.URL == "https://example.com/":
			if req.MaxBytes != maxBookmarkPageFetchSize {
				t.Errorf("page max_bytes = %d", req.MaxBytes)
			}
			return appkit.HTTPResponse{Status: 200, Body: []byte(`<link rel="icon" href="/i.png">`), FinalURL: "https://www.example.com/"}, nil
		case req.URL == "https://www.example.com/i.png":
			return appkit.HTTPResponse{Status: 200, Body: png}, nil
		}
		return appkit.HTTPResponse{Status: 404}, nil
	}))
	status, out := call(t, host, 1, http.MethodPost, "/icons/extract", map[string]any{"url": "https://example.com/"})
	if status != http.StatusOK || !strings.HasPrefix(out["iconData"].(string), "data:image/png;base64,") {
		t.Fatalf("extract: %d %v", status, out)
	}
	if status, out := call(t, host, 1, http.MethodPost, "/icons/extract", map[string]any{"url": "http://127.0.0.1/"}); status != http.StatusBadRequest {
		t.Fatalf("private address must be rejected: %d %v", status, out)
	}
}

func TestIconBatchReadAndLegacyPost(t *testing.T) {
	host := fixture(t)
	status, result := call(t, host, 1, http.MethodPost, "/nodes", map[string]any{
		"kind": "link", "title": "示例", "url": "https://example.com/",
		"iconData": "data:image/png;base64," + base64.StdEncoding.EncodeToString(mustPNG(t)),
	})
	if status != http.StatusCreated {
		t.Fatalf("create: %d %v", status, result)
	}
	node := result["node"].(map[string]any)
	id := int(node["id"].(float64))
	path := "/icons/batch?ids=1," + itoa(id)
	check := func(status int, result map[string]any) {
		t.Helper()
		icons, ok := result["icons"].(map[string]any)
		if status != http.StatusOK || !ok || len(icons) != 1 || icons[itoa(id)] != node["iconData"] {
			t.Fatalf("icon batch: status %d, count %d", status, len(icons))
		}
	}
	check(call(t, host, 1, http.MethodGet, path, nil))
	check(call(t, host, 1, http.MethodPost, "/icons/batch", map[string]any{"ids": []int{1, id}}))
	if status, out := call(t, host, 2, http.MethodGet, path, nil); status != http.StatusOK || len(out["icons"].(map[string]any)) != 0 {
		t.Fatal("icons must be scoped to the requesting account")
	}
	for _, ids := range []string{"", "0", "1,", "a", strings.Repeat("1,", iconBatchLimit) + "1"} {
		if status, _ := call(t, host, 1, http.MethodGet, "/icons/batch?ids="+ids, nil); status != http.StatusBadRequest {
			t.Fatalf("invalid ids %q: %d", ids, status)
		}
	}
}

func itoa(value int) string {
	raw, _ := json.Marshal(value)
	return string(raw)
}

func mustPNG(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 16, 16))
	for i := range img.Pix {
		img.Pix[i] = 0x80
	}
	var out bytes.Buffer
	if err := png.Encode(&out, img); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

func TestToolRoutes(t *testing.T) {
	host := fixture(t)
	status, folder := call(t, host, 1, http.MethodPost, "/tools/create-bookmark", map[string]any{"kind": "folder", "title": "工具"})
	if status != http.StatusCreated {
		t.Fatalf("create folder: %d %v", status, folder)
	}
	folderID := int(folder["node"].(map[string]any)["id"].(float64))
	status, link := call(t, host, 1, http.MethodPost, "/tools/create-bookmark", map[string]any{"kind": "link", "title": "示例", "url": "https://example.com"})
	if status != http.StatusCreated {
		t.Fatalf("create link: %d %v", status, link)
	}
	linkID := int(link["node"].(map[string]any)["id"].(float64))
	status, updated := call(t, host, 1, http.MethodPost, "/tools/update-bookmark", map[string]any{
		"id": linkID, "title": "新标题", "url": "https://example.com", "parentId": 0,
	})
	if status != http.StatusOK || updated["node"].(map[string]any)["title"] != "新标题" {
		t.Fatalf("update: %d %v", status, updated)
	}
	if status, out := call(t, host, 1, http.MethodPost, "/tools/update-bookmark", map[string]any{"id": linkID, "kind": "folder"}); status != http.StatusBadRequest {
		t.Fatalf("changing kind must fail: %d %v", status, out)
	}
	if status, out := call(t, host, 1, http.MethodPost, "/tools/move-bookmark", map[string]any{"id": linkID, "parentId": folderID}); status != http.StatusOK {
		t.Fatalf("move: %d %v", status, out)
	}
	if status, out := call(t, host, 1, http.MethodPost, "/tools/reorder-bookmarks", map[string]any{"parentId": folderID, "ids": []int{linkID}}); status != http.StatusOK {
		t.Fatalf("reorder: %d %v", status, out)
	}
	status, listed := call(t, host, 1, http.MethodPost, "/tools/list-bookmarks", nil)
	if status != http.StatusOK || len(listed["nodes"].([]any)) != 2 {
		t.Fatalf("list: %d %v", status, listed)
	}
	for _, item := range listed["nodes"].([]any) {
		if _, ok := item.(map[string]any)["iconData"]; ok {
			t.Fatalf("tool list must not include icon data: %v", item)
		}
	}
	if status, other := call(t, host, 2, http.MethodPost, "/tools/list-bookmarks", map[string]any{}); status != http.StatusOK || len(other["nodes"].([]any)) != 0 {
		t.Fatalf("another account must not see the nodes: %d %v", status, other)
	}
	if status, out := call(t, host, 2, http.MethodPost, "/tools/delete-bookmark", map[string]any{"id": linkID}); status != http.StatusNotFound {
		t.Fatalf("another account must not delete the node: %d %v", status, out)
	}
	if status, out := call(t, host, 1, http.MethodPost, "/tools/list-bookmarks", map[string]any{"cursor": -1}); status != http.StatusBadRequest {
		t.Fatalf("negative cursor must fail: %d %v", status, out)
	}
	if status, out := call(t, host, 1, http.MethodPost, "/tools/delete-bookmark", map[string]any{"id": folderID}); status != http.StatusOK {
		t.Fatalf("delete: %d %v", status, out)
	}
	if nodes := libraryNodes(t, host, 1); len(nodes) != 0 {
		t.Fatalf("cascade delete left %v", nodes)
	}
}

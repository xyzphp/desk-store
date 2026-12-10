package main

import (
	"net/http"
	"strconv"
	"testing"

	"github.com/xyzphp/desk-store/sdk/apphost"
)

func TestOwnerCanEditAgentArticlesWithoutChangingAuthor(t *testing.T) {
	h := newTestHost(t)
	agent := userCtx(11, "Writing agent")
	owner := userCtx(1, "Owner")
	owner.User.OwnedAgentIDs = []int64{11}
	other := userCtx(2, "Other owner")
	other.User.OwnedAgentIDs = []int64{12}
	sibling := userCtx(12, "Sibling agent")
	draft := articleDraft{Title: "Agent draft", Content: "Original", Visibility: "private", TagIDs: []int64{}, FileIDs: []int64{}}
	create := doReq(t, h, http.MethodPost, "/articles", "", articleSaveRequest{Action: "save", Draft: draft}, agent)
	if create.Status != http.StatusCreated {
		t.Fatalf("create: %d %s", create.Status, decodeBodyText(t, create))
	}
	created := decodeResp(t, create)["article"].(map[string]any)
	id := int64(created["id"].(float64))
	path := "/articles/" + strconv.FormatInt(id, 10)
	for _, ctx := range []struct {
		name        string
		requesterID int64
	}{{"other owner", 2}, {"sibling", 12}, {"old host without relationship", 1}} {
		response := doReq(t, h, http.MethodGet, path, "owned_agent_ids=11", nil, userCtx(ctx.requesterID, ctx.name))
		if response.Status != http.StatusNotFound {
			t.Fatalf("%s read: %d", ctx.name, response.Status)
		}
	}
	for _, caller := range []struct {
		name  string
		ctxID int64
	}{{"owner", 1}, {"agent", 11}} {
		ctx := agent
		if caller.ctxID == 1 {
			ctx = owner
		}
		response := doReq(t, h, http.MethodGet, "/articles", "", nil, ctx)
		items := decodeResp(t, response)["items"].([]any)
		if len(items) != 1 {
			t.Fatalf("%s list: %v", caller.name, items)
		}
		item := items[0].(map[string]any)
		if item["authorId"] != float64(11) || item["authorName"] != "Writing agent" || item["canDelete"] != (caller.ctxID == 11) {
			t.Fatalf("%s authorship: %v", caller.name, item)
		}
	}
	for _, entry := range []string{"window", "token", "tool"} {
		ctx := owner
		ctx.Entry = entry
		readPath, method, body := path, http.MethodGet, any(nil)
		if entry == "tool" {
			readPath, method, body = "/tools/get-article", http.MethodPost, map[string]any{"id": id}
		}
		response := doReq(t, h, method, readPath, "", body, ctx)
		if response.Status != http.StatusOK {
			t.Fatalf("%s detail: %d", entry, response.Status)
		}
	}
	draft.Content = "Edited by owner"
	updated := doReq(t, h, http.MethodPut, path, "", articleSaveRequest{Revision: 1, Action: "save", Draft: draft}, owner)
	if updated.Status != http.StatusOK {
		t.Fatalf("owner edit: %d %s", updated.Status, decodeBodyText(t, updated))
	}
	item := decodeResp(t, updated)["article"].(map[string]any)
	if item["authorName"] != "Writing agent" || item["authorId"] != float64(11) {
		t.Fatalf("author changed: %v", item)
	}
	conflict := doReq(t, h, http.MethodPut, path, "", articleSaveRequest{Revision: 1, Action: "save", Draft: draft}, agent)
	if conflict.Status != http.StatusConflict {
		t.Fatalf("concurrent edit: %d", conflict.Status)
	}
	draft.Visibility = "public"
	publish := doReq(t, h, http.MethodPost, "/tools/save-article", "", map[string]any{"id": id, "revision": 2, "action": "publish", "draft": draft}, owner)
	if publish.Status != http.StatusOK {
		t.Fatalf("owner publish: %d %s", publish.Status, decodeBodyText(t, publish))
	}
	public := decodeResp(t, doReq(t, h, http.MethodGet, "/public/articles/"+strconv.FormatInt(id, 10), "", nil, publicCtx(nil)))
	if public["author"] != "Writing agent" {
		t.Fatalf("public author: %v", public)
	}
	for _, ctx := range []struct {
		name   string
		userID int64
	}{{"other", other.User.ID}, {"sibling", sibling.User.ID}} {
		response := doReq(t, h, http.MethodPut, path, "", articleSaveRequest{Revision: 3, Action: "save", Draft: draft}, userCtx(ctx.userID, ctx.name))
		if response.Status != http.StatusNotFound {
			t.Fatalf("%s update: %d", ctx.name, response.Status)
		}
	}
	for _, action := range []string{"trash", "restore", "delete"} {
		response := doReq(t, h, http.MethodPost, path+"/actions", "", articleActionRequest{Revision: 3, Action: action}, owner)
		if response.Status != http.StatusNotFound {
			t.Fatalf("owner %s: %d", action, response.Status)
		}
	}
	unpublish := doReq(t, h, http.MethodPost, path+"/actions", "", articleActionRequest{Revision: 3, Action: "unpublish"}, owner)
	if unpublish.Status != http.StatusOK {
		t.Fatalf("owner unpublish: %d", unpublish.Status)
	}
	owner.User.OwnedAgentIDs = nil
	if response := doReq(t, h, http.MethodGet, path, "", nil, owner); response.Status != http.StatusNotFound {
		t.Fatalf("removed relationship read: %d", response.Status)
	}
}

func TestOwnerAgentEditingPreservesReferences(t *testing.T) {
	h := newTestHost(t, apphost.WithReferencedFiles(map[string]apphost.ReferencedFile{
		"file:301": {Name: "cover.png", MediaType: "image/png", Data: samplePNG},
		"file:302": {Name: "unrelated.png", MediaType: "image/png", Data: samplePNG},
	}))
	agent := userCtx(11, "Writing agent")
	owner := userCtx(1, "Owner")
	owner.User.OwnedAgentIDs = []int64{11}
	other := userCtx(2, "Other")
	for _, id := range []int64{301, 302} {
		response := doReq(t, h, http.MethodPost, "/files/register", "", map[string]any{"fileId": "file:" + strconv.FormatInt(id, 10)}, owner)
		if response.Status != http.StatusOK {
			t.Fatalf("register file: %d %s", response.Status, decodeBodyText(t, response))
		}
	}
	tax := doReq(t, h, http.MethodPost, "/taxonomies", "", taxonomyMutateRequest{Action: "save", Kind: "category", Name: "Owner category"}, owner)
	taxID := int64(decodeResp(t, tax)["id"].(float64))
	draft := articleDraft{Title: "Agent draft", Content: "Body", Visibility: "public", TagIDs: []int64{}, FileIDs: []int64{}}
	create := doReq(t, h, http.MethodPost, "/articles", "", articleSaveRequest{Action: "save", Draft: draft}, agent)
	id := int64(decodeResp(t, create)["article"].(map[string]any)["id"].(float64))
	path := "/articles/" + strconv.FormatInt(id, 10)
	draft.CoverFileID, draft.CategoryID = 301, taxID
	publish := doReq(t, h, http.MethodPut, path, "", articleSaveRequest{Revision: 1, Action: "publish", Draft: draft}, owner)
	if publish.Status != http.StatusOK {
		t.Fatalf("owner references: %d %s", publish.Status, decodeBodyText(t, publish))
	}
	draft.Content = "Edited by agent again"
	edit := doReq(t, h, http.MethodPut, path, "", articleSaveRequest{Revision: 2, Action: "save", Draft: draft}, agent)
	if edit.Status != http.StatusOK {
		t.Fatalf("agent retains references: %d %s", edit.Status, decodeBodyText(t, edit))
	}
	for _, caller := range []struct {
		id   int64
		want int
	}{{11, http.StatusOK}, {2, http.StatusNotFound}} {
		response := doReq(t, h, http.MethodGet, "/files/content/301", "", nil, userCtx(caller.id, "Reader"))
		if response.Status != caller.want {
			t.Fatalf("file reader %d: %d", caller.id, response.Status)
		}
	}
	if response := doReq(t, h, http.MethodGet, "/files/content/302", "", nil, agent); response.Status != http.StatusNotFound {
		t.Fatalf("unreferenced owner file: %d", response.Status)
	}
	if response := doReq(t, h, http.MethodGet, path, "", nil, other); response.Status != http.StatusNotFound {
		t.Fatalf("other detail: %d", response.Status)
	}
	draft.CoverFileID = 302
	if response := doReq(t, h, http.MethodPut, path, "", articleSaveRequest{Revision: 3, Action: "save", Draft: draft}, agent); response.Status != http.StatusBadRequest {
		t.Fatalf("agent adds unreferenced owner file: %d", response.Status)
	}
	removeTax := doReq(t, h, http.MethodPost, "/taxonomies", "", taxonomyMutateRequest{ID: taxID, Revision: 1, Action: "delete", Kind: "category"}, owner)
	if removeTax.Status != http.StatusConflict {
		t.Fatalf("delete referenced owner taxonomy: %d", removeTax.Status)
	}
	unpublish := doReq(t, h, http.MethodPost, path+"/actions", "", articleActionRequest{Revision: 3, Action: "unpublish"}, agent)
	if unpublish.Status != http.StatusOK {
		t.Fatalf("agent unpublish: %d %s", unpublish.Status, decodeBodyText(t, unpublish))
	}
	draft.CoverFileID = 0
	removeFile := doReq(t, h, http.MethodPut, path, "", articleSaveRequest{Revision: 4, Action: "save", Draft: draft}, agent)
	if removeFile.Status != http.StatusOK {
		t.Fatalf("agent removes owner attachment: %d %s", removeFile.Status, decodeBodyText(t, removeFile))
	}
	if response := doReq(t, h, http.MethodGet, "/files/content/301", "", nil, agent); response.Status != http.StatusNotFound {
		t.Fatalf("removed attachment remains readable: %d", response.Status)
	}
}

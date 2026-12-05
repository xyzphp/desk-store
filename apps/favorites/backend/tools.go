package main

// MCP 工具：与内置收藏夹的 6 个工具同名同义（list / create / update / delete / move / reorder），
// 由目标系统按清单 mcp.tools 调用 /tools/* 路由，入参为工具参数 JSON。

import (
	"net/http"

	"github.com/xyzphp/desk-store/sdk/appkit"
)

func registerTools(r *appkit.Router) {
	r.Post("/tools/list-bookmarks", handleToolList)
	r.Post("/tools/create-bookmark", handleCreateNode)
	r.Post("/tools/update-bookmark", handleToolUpdate)
	r.Post("/tools/delete-bookmark", handleToolDelete)
	r.Post("/tools/move-bookmark", handleMove)
	r.Post("/tools/reorder-bookmarks", handleReorder)
}

// handleToolList 返回不含图标数据的节点（单页 ≤ 900 KB，超出时带 next 游标）。
func handleToolList(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	var value struct {
		Cursor int `json:"cursor,omitempty"`
	}
	if raw, _ := c.Body(); len(raw) > 0 && !decodeBookmarkJSON(c, &value) {
		return
	}
	if value.Cursor < 0 || value.Cursor > maxBookmarkNodes {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "请求数据无效"})
		return
	}
	nodes, meta, err := bookmarkLibrary(false)
	if err != nil {
		writeJSON(c, http.StatusInternalServerError, bookmarkResponse{Error: "读取收藏夹失败"})
		return
	}
	enabled, err := bookmarkDesktopEnabled()
	if err != nil {
		writeJSON(c, http.StatusInternalServerError, bookmarkResponse{Error: "读取桌面导航设置失败"})
		return
	}
	page := libraryPage{OK: true, Nodes: []bookmarkNode{}, Meta: meta, DesktopEnabled: enabled}
	size := 1024
	for index := value.Cursor; index < len(nodes); index++ {
		cost := len(nodes[index].Title) + len(nodes[index].URL) + 160
		if size+cost > libraryPageBytes && len(page.Nodes) > 0 {
			page.Next = index
			break
		}
		size += cost
		page.Nodes = append(page.Nodes, nodes[index])
	}
	writeJSON(c, http.StatusOK, page)
}

func handleToolUpdate(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	var value struct {
		ID int `json:"id"`
		bookmarkMutation
	}
	if !decodeBookmarkJSON(c, &value) {
		return
	}
	if value.ID == 0 {
		writeJSON(c, http.StatusNotFound, bookmarkResponse{Error: "收藏项目不存在"})
		return
	}
	if value.Kind != "" {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "收藏项目内容无效"})
		return
	}
	mutation, valid := normalizeBookmarkMutation(value.bookmarkMutation, false)
	if !valid {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "标题或网址格式无效"})
		return
	}
	node, err := updateBookmarkNode(value.ID, mutation)
	if err != nil {
		bookmarkMutationError(c, err)
		return
	}
	writeJSON(c, http.StatusOK, bookmarkResponse{OK: true, Node: &node})
}

func handleToolDelete(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	var value struct {
		ID int `json:"id"`
	}
	if !decodeBookmarkJSON(c, &value) {
		return
	}
	if value.ID == 0 {
		writeJSON(c, http.StatusNotFound, bookmarkResponse{Error: "收藏项目不存在"})
		return
	}
	if err := deleteBookmarkNode(value.ID); err != nil {
		bookmarkMutationError(c, err)
		return
	}
	writeJSON(c, http.StatusOK, bookmarkResponse{OK: true})
}

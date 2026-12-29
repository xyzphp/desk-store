package main

// 收藏夹后端：路由与内置收藏夹 /xyzos/api/bookmarks 一一对应（见 README 的接口映射表），
// 请求字段、响应字段、校验、上限与错误文案保持一致；身份与授权由目标系统在调用前校验。

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/xyzphp/desk-store/sdk/appkit"
)

// libraryPageBytes 是列表接口单页的 JSON 预算（目标系统响应上限 1 MB）。
const libraryPageBytes = 900 << 10

// iconBatchLimit 是 /icons/batch 单次可请求的链接数。
const iconBatchLimit = 64

func buildRouter() *appkit.Router {
	r := appkit.NewRouter()
	r.Get("/library", handleLibrary)
	r.Delete("/library", handleClearLibrary)
	r.Get("/icons/batch", handleIconBatch)
	r.Post("/icons/batch", handleIconBatch)
	r.Post("/preview", handleImport)
	r.Post("/import", handleImport)
	r.Post("/nodes", handleCreateNode)
	r.Put("/nodes/:id", handleUpdateNode)
	r.Delete("/nodes/:id", handleDeleteNode)
	r.Post("/nodes/:id/icon/extract", handleExtractNodeIcon)
	r.Post("/icons/extract", handleExtractIcon)
	r.Put("/move", handleMove)
	r.Put("/reorder", handleReorder)
	r.Put("/settings", handleSettings)
	r.Get("/desktop/state", handleDesktopState)
	registerTools(r)
	r.NotFound(func(c *appkit.Context) { writeJSON(c, http.StatusNotFound, bookmarkResponse{Error: "接口不存在"}) })
	return r
}

func writeJSON(c *appkit.Context, status int, value any) {
	c.JSON(status, value)
}

// bookmarkActor 要求登录调用者（个人数据只属于当前账号）。
func bookmarkActor(c *appkit.Context) bool {
	if c.User() == nil || c.User().ID <= 0 {
		writeJSON(c, http.StatusUnauthorized, bookmarkResponse{Error: "请先登录"})
		return false
	}
	return true
}

func decodeBookmarkJSON(c *appkit.Context, target any) bool {
	raw, err := c.Body()
	if err != nil || len(raw) > 128<<10 {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "请求数据无效"})
		return false
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if decoder.Decode(target) != nil || decoder.Decode(new(any)) != io.EOF {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "请求数据无效"})
		return false
	}
	return true
}

func bookmarkInputError(c *appkit.Context, err error) {
	if errors.Is(err, errBookmarkLimit) {
		writeJSON(c, http.StatusRequestEntityTooLarge, bookmarkResponse{Error: "书签文件过大、层级过深或条目过多"})
		return
	}
	writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "无法识别书签 HTML，或文件中没有可导入的网页链接"})
}

func bookmarkMutationError(c *appkit.Context, err error) {
	switch {
	case errors.Is(err, errBookmarkNotFound):
		writeJSON(c, http.StatusNotFound, bookmarkResponse{Error: "收藏项目不存在"})
	case errors.Is(err, errBookmarkInvalidParent):
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "新项目只能放在全部书签或自建文件夹中"})
	case errors.Is(err, errBookmarkInvalid):
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "收藏项目内容无效"})
	case errors.Is(err, errBookmarkLimit):
		writeJSON(c, http.StatusConflict, bookmarkResponse{Error: "收藏夹项目数量已达上限"})
	default:
		writeJSON(c, http.StatusInternalServerError, bookmarkResponse{Error: "收藏夹操作失败"})
	}
}

func nodeID(c *appkit.Context) (int, bool) {
	text := c.Param("id")
	id, err := strconv.Atoi(text)
	if err != nil || id == 0 || strconv.Itoa(id) != text {
		writeJSON(c, http.StatusNotFound, bookmarkResponse{Error: "收藏项目不存在"})
		return 0, false
	}
	return id, true
}

// libraryPage 是列表接口的一页：节点不含图标数据，iconIds 列出有图标的链接（仅首页）。
type libraryPage struct {
	OK             bool                `json:"ok"`
	Nodes          []bookmarkNode      `json:"nodes"`
	Meta           *bookmarkImportMeta `json:"meta,omitempty"`
	DesktopEnabled bool                `json:"desktopEnabled"`
	IconIDs        []int               `json:"iconIds,omitempty"`
	Next           int                 `json:"next,omitempty"`
}

func handleLibrary(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	cursor := 0
	if text := c.Query().Get("cursor"); text != "" {
		value, err := strconv.Atoi(text)
		if err != nil || value < 0 || value > maxBookmarkNodes {
			writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "请求数据无效"})
			return
		}
		cursor = value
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
	if cursor == 0 {
		withIcons, err := selectNodes(appkit.Me(), []string{"node_index"}, condPtr(appkit.And(appkit.Eq("kind", "link"), appkit.Ne("icon_data", ""))), nil)
		if err != nil {
			writeJSON(c, http.StatusInternalServerError, bookmarkResponse{Error: "读取收藏夹失败"})
			return
		}
		for _, node := range withIcons {
			page.IconIDs = append(page.IconIDs, node.ID)
		}
	}
	size := 1024 + len(page.IconIDs)*8
	for index := cursor; index < len(nodes); index++ {
		encoded, _ := json.Marshal(nodes[index])
		if size+len(encoded)+1 > libraryPageBytes && len(page.Nodes) > 0 {
			page.Next = index
			break
		}
		size += len(encoded) + 1
		page.Nodes = append(page.Nodes, nodes[index])
	}
	writeJSON(c, http.StatusOK, page)
}

func handleClearLibrary(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	if err := clearBookmarkLibrary(); err != nil {
		writeJSON(c, http.StatusInternalServerError, bookmarkResponse{Error: "清空收藏夹失败"})
		return
	}
	writeJSON(c, http.StatusOK, bookmarkResponse{OK: true})
}

func handleIconBatch(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	var value struct {
		IDs []int `json:"ids"`
	}
	if c.Method() == http.MethodGet {
		// 只读请求不触发宿主的写入通知。兼容导入节点的正编号和手动创建的负编号。
		for _, text := range strings.SplitN(c.Query().Get("ids"), ",", iconBatchLimit+1) {
			id, err := strconv.Atoi(text)
			if err != nil || id == 0 || strconv.Itoa(id) != text {
				writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "请求数据无效"})
				return
			}
			value.IDs = append(value.IDs, id)
		}
	} else if !decodeBookmarkJSON(c, &value) {
		return
	}
	if len(value.IDs) == 0 || len(value.IDs) > iconBatchLimit {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "请求数据无效"})
		return
	}
	icons, err := bookmarkIcons(value.IDs)
	if err != nil {
		writeJSON(c, http.StatusInternalServerError, bookmarkResponse{Error: "读取收藏夹失败"})
		return
	}
	// 超出响应预算的图标留给下一次请求（rest）。
	out := struct {
		OK    bool              `json:"ok"`
		Icons map[string]string `json:"icons"`
		Rest  []int             `json:"rest,omitempty"`
	}{OK: true, Icons: map[string]string{}}
	size := 256
	for _, id := range value.IDs {
		icon, ok := icons[id]
		if !ok {
			continue
		}
		if size+len(icon)+32 > libraryPageBytes && len(out.Icons) > 0 {
			out.Rest = append(out.Rest, id)
			continue
		}
		size += len(icon) + 32
		out.Icons[strconv.Itoa(id)] = icon
	}
	writeJSON(c, http.StatusOK, out)
}

// readBookmarkUpload 读取前端直传（backendUpload）的书签 HTML，并删除临时文件。
func readBookmarkUpload(c *appkit.Context) ([]byte, error) {
	upload, err := c.ParseUpload()
	if err != nil {
		return nil, errBookmarkInvalid
	}
	defer func() { _ = appkit.RemoveData(upload.Path) }()
	if upload.Scope != "account" || upload.Size > maxBookmarkHTMLBytes {
		return nil, errBookmarkLimit
	}
	file, err := appkit.OpenData(upload.Path)
	if err != nil {
		return nil, errBookmarkInvalid
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxBookmarkHTMLBytes+1))
	if err != nil {
		return nil, errBookmarkInvalid
	}
	if len(data) > maxBookmarkHTMLBytes {
		return nil, errBookmarkLimit
	}
	return data, nil
}

func handleImport(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	data, err := readBookmarkUpload(c)
	if err != nil {
		bookmarkInputError(c, err)
		return
	}
	snapshot, err := parseBookmarkHTML(data)
	if err != nil {
		bookmarkInputError(c, err)
		return
	}
	if c.Path() == "/preview" {
		folders, links := 0, 0
		for _, node := range snapshot.Nodes {
			if node.Kind == "folder" {
				folders++
			} else {
				links++
			}
		}
		writeJSON(c, http.StatusOK, bookmarkResponse{OK: true, Roots: snapshot.roots(), Digest: snapshot.Digest,
			FolderCount: folders, LinkCount: links, Skipped: snapshot.Skipped})
		return
	}
	query := c.Query()
	// 原版经 X-Import-Digest 请求头核对；沙箱桥不透传自定义头，改为查询参数，核对规则不变。
	if query.Get("digest") != snapshot.Digest {
		writeJSON(c, http.StatusConflict, bookmarkResponse{Error: "书签文件已变化，请重新预览"})
		return
	}
	rootText := query.Get("root")
	rootID, err := strconv.Atoi(rootText)
	if err != nil || rootID < 0 || strconv.Itoa(rootID) != rootText {
		bookmarkInputError(c, errBookmarkInvalid)
		return
	}
	nodes, sourceTitle, err := snapshot.selectRoot(rootID)
	if err != nil {
		bookmarkInputError(c, err)
		return
	}
	meta, err := replaceBookmarkLibrary(nodes, fmt.Sprintf("%s:%d", snapshot.Digest, rootID), sourceTitle)
	if err != nil {
		if errors.Is(err, errBookmarkInvalid) {
			bookmarkInputError(c, err)
		} else {
			writeJSON(c, http.StatusInternalServerError, bookmarkResponse{Error: "保存收藏夹失败"})
		}
		return
	}
	writeJSON(c, http.StatusOK, bookmarkResponse{OK: true, Meta: &meta})
}

func handleCreateNode(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	var value bookmarkMutation
	if !decodeBookmarkJSON(c, &value) {
		return
	}
	value, valid := normalizeBookmarkMutation(value, true)
	if !valid || value.ParentID > 0 || (value.Kind == "folder" && value.DesktopPinned != nil && *value.DesktopPinned) {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "收藏项目内容无效"})
		return
	}
	node, err := createBookmarkNode(value)
	if err != nil {
		bookmarkMutationError(c, err)
		return
	}
	writeJSON(c, http.StatusCreated, bookmarkResponse{OK: true, Node: &node})
}

func handleUpdateNode(c *appkit.Context) {
	id, ok := nodeID(c)
	if !ok || !bookmarkActor(c) {
		return
	}
	var value bookmarkMutation
	if !decodeBookmarkJSON(c, &value) {
		return
	}
	if value.Kind != "" {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "收藏项目内容无效"})
		return
	}
	value, valid := normalizeBookmarkMutation(value, false)
	if !valid {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "标题或网址格式无效"})
		return
	}
	node, err := updateBookmarkNode(id, value)
	if err != nil {
		bookmarkMutationError(c, err)
		return
	}
	writeJSON(c, http.StatusOK, bookmarkResponse{OK: true, Node: &node})
}

func handleDeleteNode(c *appkit.Context) {
	id, ok := nodeID(c)
	if !ok || !bookmarkActor(c) {
		return
	}
	if err := deleteBookmarkNode(id); err != nil {
		bookmarkMutationError(c, err)
		return
	}
	writeJSON(c, http.StatusOK, bookmarkResponse{OK: true})
}

func handleExtractNodeIcon(c *appkit.Context) {
	id, ok := nodeID(c)
	if !ok || !bookmarkActor(c) {
		return
	}
	address, err := bookmarkLinkURL(id)
	if err != nil {
		bookmarkMutationError(c, err)
		return
	}
	icon, err := extractBookmarkIcon(address)
	if err != nil && !errors.Is(err, errIconTimeout) {
		icon, err = generateDicebearBookmarkIcon(c.Query().Get("seed"))
	}
	if err != nil {
		if errors.Is(err, errIconTimeout) {
			writeJSON(c, http.StatusRequestTimeout, bookmarkResponse{Error: "提取图标超时"})
		} else {
			writeJSON(c, http.StatusUnprocessableEntity, bookmarkResponse{Error: "未找到可保存的网站图标"})
		}
		return
	}
	icon, err = storeBookmarkIcon(id, address, icon)
	if err != nil {
		bookmarkMutationError(c, err)
		return
	}
	writeJSON(c, http.StatusOK, bookmarkResponse{OK: true, Node: &bookmarkNode{ID: id, Kind: "link", URL: address, IconData: icon}})
}

func handleExtractIcon(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	var value struct {
		URL string `json:"url"`
	}
	if !decodeBookmarkJSON(c, &value) {
		return
	}
	if _, ok := safeBookmarkFetchURL(value.URL); !ok {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "仅支持安全的 HTTP/HTTPS 公网网址"})
		return
	}
	icon, err := extractBookmarkIcon(value.URL)
	if err != nil {
		if errors.Is(err, errIconTimeout) {
			writeJSON(c, http.StatusRequestTimeout, bookmarkResponse{Error: "提取图标超时，请稍后重试或手动上传"})
			return
		}
		writeJSON(c, http.StatusUnprocessableEntity, bookmarkResponse{Error: "未找到可保存的网站图标，请手动上传 PNG/JPG 图片"})
		return
	}
	writeJSON(c, http.StatusOK, bookmarkResponse{OK: true, IconData: icon})
}

func handleMove(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	var value struct {
		ID       int `json:"id"`
		ParentID int `json:"parentId"`
	}
	if !decodeBookmarkJSON(c, &value) {
		return
	}
	if value.ID == 0 {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "收藏项目位置无效"})
		return
	}
	node, err := moveBookmarkLink(value.ID, value.ParentID)
	if err != nil {
		if errors.Is(err, errBookmarkInvalidParent) {
			writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "该链接不能移动到此分组"})
			return
		}
		bookmarkMutationError(c, err)
		return
	}
	writeJSON(c, http.StatusOK, bookmarkResponse{OK: true, Node: &node})
}

func handleReorder(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	var value struct {
		ParentID int    `json:"parentId"`
		Kind     string `json:"kind,omitempty"`
		IDs      []int  `json:"ids"`
	}
	if !decodeBookmarkJSON(c, &value) {
		return
	}
	if len(value.IDs) == 0 || len(value.IDs) > maxBookmarkNodes {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "收藏项目顺序无效"})
		return
	}
	if value.Kind == "" {
		value.Kind = "link"
	}
	if value.Kind != "link" && value.Kind != "folder" {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "收藏项目顺序无效"})
		return
	}
	if err := reorderBookmarkSiblings(value.ParentID, value.Kind, value.IDs); err != nil {
		if errors.Is(err, errBookmarkInvalidOrder) || errors.Is(err, errBookmarkInvalidParent) {
			writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "收藏项目顺序无效"})
			return
		}
		bookmarkMutationError(c, err)
		return
	}
	writeJSON(c, http.StatusOK, bookmarkResponse{OK: true})
}

func handleSettings(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	var value struct {
		DesktopEnabled *bool `json:"desktopEnabled"`
	}
	if !decodeBookmarkJSON(c, &value) {
		return
	}
	if value.DesktopEnabled == nil {
		writeJSON(c, http.StatusBadRequest, bookmarkResponse{Error: "桌面导航设置无效"})
		return
	}
	if err := setBookmarkDesktopEnabled(*value.DesktopEnabled); err != nil {
		bookmarkMutationError(c, err)
		return
	}
	writeJSON(c, http.StatusOK, bookmarkResponse{OK: true, DesktopEnabled: *value.DesktopEnabled})
}

// handleDesktopState 是 surfaces.desktop.state_route：开启“桌面导航”时显示桌面模式入口。
func handleDesktopState(c *appkit.Context) {
	if !bookmarkActor(c) {
		return
	}
	enabled, err := bookmarkDesktopEnabled()
	if err != nil {
		writeJSON(c, http.StatusInternalServerError, bookmarkResponse{Error: "读取桌面导航设置失败"})
		return
	}
	writeJSON(c, http.StatusOK, map[string]bool{"available": enabled})
}

//go:wasmexport handle
func handle() int32 {
	return appkit.Dispatch(buildRouter())
}

func main() {}

package main

// 本文件由内置收藏夹（目标系统 bookmarks.go）逐行移植：书签 HTML 解析、
// 根目录选择、工具栏扁平化、文件夹身份与字段校验，逻辑、上限与错误语义保持不变。

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/net/html"
)

const (
	maxBookmarkHTMLBytes = 8 << 20
	maxBookmarkNodes     = 10000
	maxBookmarkDepth     = 32
	minBookmarkIconSize  = 16
	maxBookmarkIconSize  = 48
)

var errBookmarkInvalid = errors.New("invalid bookmark HTML")
var errBookmarkLimit = errors.New("bookmark HTML exceeds limits")
var errBookmarkNotFound = errors.New("bookmark node not found")
var errBookmarkInvalidParent = errors.New("invalid bookmark parent")
var errBookmarkInvalidOrder = errors.New("invalid bookmark link order")

type bookmarkNode struct {
	ID            int    `json:"id"`
	ParentID      int    `json:"parentId"`
	Kind          string `json:"kind"`
	Title         string `json:"title"`
	URL           string `json:"url,omitempty"`
	Position      int    `json:"position"`
	Origin        string `json:"origin"`
	DesktopPinned bool   `json:"desktopPinned"`
	OpenMode      string `json:"openMode,omitempty"`
	IconData      string `json:"iconData,omitempty"`
	DisplayMode   string `json:"displayMode,omitempty"`
	ShowDomain    bool   `json:"showDomain"`
	IconSize      int    `json:"iconSize"`
	Toolbar       bool   `json:"-"`
}

type bookmarkRoot struct {
	ID          int    `json:"id"`
	Title       string `json:"title"`
	FolderCount int    `json:"folderCount"`
	LinkCount   int    `json:"linkCount"`
	Toolbar     bool   `json:"toolbar"`
}

type bookmarkImportMeta struct {
	SourceTitle string `json:"sourceTitle"`
	FolderCount int    `json:"folderCount"`
	LinkCount   int    `json:"linkCount"`
	ImportedAt  int64  `json:"importedAt"`
}

type bookmarkResponse struct {
	OK             bool                `json:"ok"`
	Error          string              `json:"error,omitempty"`
	Nodes          []bookmarkNode      `json:"nodes,omitempty"`
	Node           *bookmarkNode       `json:"node,omitempty"`
	Meta           *bookmarkImportMeta `json:"meta,omitempty"`
	Roots          []bookmarkRoot      `json:"roots,omitempty"`
	Digest         string              `json:"digest,omitempty"`
	FolderCount    int                 `json:"folderCount,omitempty"`
	LinkCount      int                 `json:"linkCount,omitempty"`
	Skipped        int                 `json:"skipped,omitempty"`
	DesktopEnabled bool                `json:"desktopEnabled"`
	IconData       string              `json:"iconData,omitempty"`
}

type bookmarkMutation struct {
	Kind          string  `json:"kind,omitempty"`
	Title         string  `json:"title"`
	URL           string  `json:"url,omitempty"`
	ParentID      int     `json:"parentId,omitempty"`
	DesktopPinned *bool   `json:"desktopPinned,omitempty"`
	OpenMode      *string `json:"openMode,omitempty"`
	IconData      *string `json:"iconData,omitempty"`
	DisplayMode   *string `json:"displayMode,omitempty"`
	ShowDomain    *bool   `json:"showDomain,omitempty"`
	IconSize      *int    `json:"iconSize,omitempty"`
}

type bookmarkSnapshot struct {
	Nodes   []bookmarkNode
	Skipped int
	Digest  string
}

func bookmarkTitle(value string) string {
	var b strings.Builder
	space := false
	count := 0
	for _, r := range value {
		if unicode.IsSpace(r) || unicode.IsControl(r) {
			space = true
			continue
		}
		if count >= 200 {
			break
		}
		if space && b.Len() > 0 {
			b.WriteByte(' ')
		}
		space = false
		b.WriteRune(r)
		count++
	}
	return b.String()
}

func safeBookmarkURL(raw string) (string, bool) {
	if raw == "" || len(raw) > 2048 || strings.ContainsAny(raw, "\\\r\n\t \x00") || !utf8.ValidString(raw) {
		return "", false
	}
	u, err := url.Parse(raw)
	if err == nil {
		u.Scheme = strings.ToLower(u.Scheme)
	}
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil || u.Opaque != "" {
		return "", false
	}
	if p := u.Port(); p != "" {
		port, err := strconv.Atoi(p)
		if err != nil || port < 1 || port > 65535 {
			return "", false
		}
	}
	return u.String(), true
}

// Netscape bookmark exports have optional </DT> and <P> tags, so a token stream
// is used instead of treating the file as XML or executing any HTML content.
func parseBookmarkHTML(data []byte) (bookmarkSnapshot, error) {
	if len(data) == 0 || !utf8.Valid(data) {
		return bookmarkSnapshot{}, errBookmarkInvalid
	}
	if len(data) > maxBookmarkHTMLBytes {
		return bookmarkSnapshot{}, errBookmarkLimit
	}
	snapshot := bookmarkSnapshot{Nodes: make([]bookmarkNode, 0)}
	sum := sha256.Sum256(data)
	snapshot.Digest = hex.EncodeToString(sum[:])
	t := html.NewTokenizer(bytes.NewReader(data))
	stack := make([]int, 0, 8)
	positions := make(map[int]int)
	pendingFolder := 0
	captureKind, captureURL := "", ""
	captureToolbar := false
	var captureText strings.Builder
	entries := 0
	add := func(kind, title, address string, toolbar bool) error {
		parent := stack[len(stack)-1]
		positions[parent]++
		id := len(snapshot.Nodes) + 1
		snapshot.Nodes = append(snapshot.Nodes, bookmarkNode{
			ID: id, ParentID: parent, Kind: kind, Title: title,
			URL: address, Position: positions[parent], Toolbar: toolbar,
		})
		if kind == "folder" {
			pendingFolder = id
		}
		return nil
	}
	finish := func() error {
		if captureKind == "" || len(stack) == 0 {
			captureKind = ""
			captureText.Reset()
			return nil
		}
		title := bookmarkTitle(captureText.String())
		if captureKind == "folder" {
			if title == "" {
				title = "未命名文件夹"
			}
			if err := add("folder", title, "", captureToolbar); err != nil {
				return err
			}
		} else {
			address, ok := safeBookmarkURL(captureURL)
			if !ok {
				snapshot.Skipped++
			} else {
				if title == "" {
					u, _ := url.Parse(address)
					title = u.Hostname()
				}
				if err := add("link", title, address, false); err != nil {
					return err
				}
			}
		}
		captureKind = ""
		captureText.Reset()
		return nil
	}
	for {
		kind := t.Next()
		if kind == html.ErrorToken {
			if errors.Is(t.Err(), io.EOF) {
				break
			}
			return bookmarkSnapshot{}, errBookmarkInvalid
		}
		switch kind {
		case html.StartTagToken:
			name, hasAttributes := t.TagName()
			switch string(name) {
			case "dl":
				parent := 0
				if len(stack) > 0 {
					parent = stack[len(stack)-1]
					if pendingFolder != 0 {
						parent = pendingFolder
					}
				}
				stack = append(stack, parent)
				pendingFolder = 0
				if len(stack) > maxBookmarkDepth {
					return bookmarkSnapshot{}, errBookmarkLimit
				}
			case "h3", "a":
				if len(stack) == 0 {
					continue
				}
				entries++
				if entries > maxBookmarkNodes {
					return bookmarkSnapshot{}, errBookmarkLimit
				}
				pendingFolder = 0
				captureKind = "folder"
				if string(name) == "a" {
					captureKind = "link"
				}
				captureURL = ""
				captureToolbar = false
				captureText.Reset()
				for hasAttributes {
					key, value, more := t.TagAttr()
					if captureKind == "link" && string(key) == "href" {
						captureURL = string(value)
					}
					if captureKind == "folder" && string(key) == "personal_toolbar_folder" {
						captureToolbar = strings.EqualFold(string(value), "true") || string(value) == "1"
					}
					hasAttributes = more
				}
			}
		case html.TextToken:
			if captureKind != "" && captureText.Len() < 2048 {
				part := t.Text()
				remaining := 2048 - captureText.Len()
				if len(part) > remaining {
					part = part[:remaining]
				}
				captureText.Write(part)
			}
		case html.EndTagToken:
			name, _ := t.TagName()
			switch string(name) {
			case "h3":
				if captureKind == "folder" {
					if err := finish(); err != nil {
						return bookmarkSnapshot{}, err
					}
				}
			case "a":
				if captureKind == "link" {
					if err := finish(); err != nil {
						return bookmarkSnapshot{}, err
					}
				}
			case "dl":
				if len(stack) > 0 {
					stack = stack[:len(stack)-1]
				}
				pendingFolder = 0
			}
		}
	}
	links := 0
	for _, node := range snapshot.Nodes {
		if node.Kind == "link" {
			links++
		}
	}
	if links == 0 {
		return bookmarkSnapshot{}, errBookmarkInvalid
	}
	return snapshot, nil
}

func (s bookmarkSnapshot) roots() []bookmarkRoot {
	rootOf := make(map[int]int, len(s.Nodes))
	roots := make([]bookmarkRoot, 0)
	rootIndex := make(map[int]int)
	for _, node := range s.Nodes {
		if node.ParentID == 0 && node.Kind == "folder" {
			rootOf[node.ID] = node.ID
			rootIndex[node.ID] = len(roots)
			roots = append(roots, bookmarkRoot{ID: node.ID, Title: node.Title, FolderCount: 1, Toolbar: node.Toolbar})
			continue
		}
		root := rootOf[node.ParentID]
		rootOf[node.ID] = root
		if i, ok := rootIndex[root]; ok {
			if node.Kind == "folder" {
				roots[i].FolderCount++
			} else {
				roots[i].LinkCount++
			}
		}
	}
	return roots
}

func (s bookmarkSnapshot) selectRoot(rootID int) ([]bookmarkNode, string, error) {
	if rootID == 0 {
		return flattenBookmarkToolbarRoots(s.Nodes), "全部书签", nil
	}
	var title string
	for _, node := range s.Nodes {
		if node.ID == rootID && node.ParentID == 0 && node.Kind == "folder" {
			title = node.Title
			break
		}
	}
	if title == "" {
		return nil, "", errBookmarkInvalid
	}
	selected := map[int]bool{rootID: true}
	result := make([]bookmarkNode, 0)
	for _, node := range s.Nodes {
		if selected[node.ID] || selected[node.ParentID] {
			selected[node.ID] = true
			result = append(result, node)
		}
	}
	return flattenBookmarkToolbarRoots(result), title, nil
}

func flattenBookmarkToolbarRoots(nodes []bookmarkNode) []bookmarkNode {
	toolbarRoots := make(map[int]bookmarkNode)
	for _, node := range nodes {
		if node.Kind == "folder" && node.ParentID == 0 && (node.Toolbar || isBookmarkToolbarTitle(node.Title)) {
			toolbarRoots[node.ID] = node
		}
	}
	if len(toolbarRoots) == 0 {
		return nodes
	}

	const rootPositionStride = maxBookmarkNodes + 1
	rootOrder := make(map[int]int64)
	result := make([]bookmarkNode, 0, len(nodes)-len(toolbarRoots))
	for _, node := range nodes {
		if _, isToolbar := toolbarRoots[node.ID]; isToolbar {
			continue
		}
		if toolbar, isToolbarChild := toolbarRoots[node.ParentID]; isToolbarChild {
			node.ParentID = 0
			rootOrder[node.ID] = int64(toolbar.Position*rootPositionStride + node.Position)
		} else if node.ParentID == 0 {
			rootOrder[node.ID] = int64(node.Position * rootPositionStride)
		}
		result = append(result, node)
	}

	rootNodes := make([]int, 0, len(rootOrder))
	for id := range rootOrder {
		rootNodes = append(rootNodes, id)
	}
	sort.SliceStable(rootNodes, func(i, j int) bool {
		left, right := rootOrder[rootNodes[i]], rootOrder[rootNodes[j]]
		if left == right {
			return rootNodes[i] < rootNodes[j]
		}
		return left < right
	})
	positions := make(map[int]int, len(rootNodes))
	for position, id := range rootNodes {
		positions[id] = position + 1
	}
	for i := range result {
		if position, isRoot := positions[result[i].ID]; isRoot {
			result[i].Position = position
		}
	}
	return result
}

func isBookmarkToolbarTitle(title string) bool {
	switch strings.ToLower(strings.TrimSpace(title)) {
	case "收藏夹栏", "收藏夹工具栏", "书签栏", "书签工具栏", "bookmarks bar", "bookmarks toolbar", "bookmark bar", "bookmark toolbar", "favorites bar", "favorites toolbar":
		return true
	default:
		return false
	}
}

func bookmarkFolderIdentities(nodes []bookmarkNode) map[int]string {
	folders := make(map[int]bookmarkNode)
	siblings := make(map[int][]bookmarkNode)
	for _, node := range nodes {
		if node.Kind != "folder" {
			continue
		}
		folders[node.ID] = node
		siblings[node.ParentID] = append(siblings[node.ParentID], node)
	}
	for parentID := range siblings {
		sort.Slice(siblings[parentID], func(i, j int) bool {
			if siblings[parentID][i].Position == siblings[parentID][j].Position {
				return siblings[parentID][i].ID < siblings[parentID][j].ID
			}
			return siblings[parentID][i].Position < siblings[parentID][j].Position
		})
	}
	identities := make(map[int]string, len(folders))
	visiting := make(map[int]bool, len(folders))
	var identity func(int, int) string
	identity = func(id, depth int) string {
		if id == 0 || depth > maxBookmarkDepth {
			return ""
		}
		if value, ok := identities[id]; ok {
			return value
		}
		folder, ok := folders[id]
		if !ok || visiting[id] {
			return ""
		}
		visiting[id] = true
		ordinal := 0
		for _, sibling := range siblings[folder.ParentID] {
			if sibling.ID == id {
				break
			}
			if sibling.Title == folder.Title {
				ordinal++
			}
		}
		parentIdentity := identity(folder.ParentID, depth+1)
		segment := strconv.Itoa(ordinal) + "\x00" + folder.Title
		if parentIdentity != "" {
			segment = parentIdentity + "\x00" + segment
		}
		delete(visiting, id)
		identities[id] = segment
		return segment
	}
	for id := range folders {
		identity(id, 0)
	}
	return identities
}

func normalizeBookmarkMutation(value bookmarkMutation, requireKind bool) (bookmarkMutation, bool) {
	if !utf8.ValidString(value.Title) || utf8.RuneCountInString(value.Title) > 200 || len(value.Title) > 800 {
		return value, false
	}
	value.Title = strings.TrimSpace(value.Title)
	if value.Title == "" {
		return value, false
	}
	for _, r := range value.Title {
		if unicode.IsControl(r) {
			return value, false
		}
	}
	if requireKind && value.Kind != "folder" && value.Kind != "link" {
		return value, false
	}
	if value.Kind == "folder" && value.URL != "" {
		return value, false
	}
	if value.Kind == "link" {
		normalized, ok := safeBookmarkURL(strings.TrimSpace(value.URL))
		if !ok {
			return value, false
		}
		value.URL = normalized
	} else if value.Kind == "folder" && (value.OpenMode != nil || value.IconData != nil) {
		return value, false
	}
	if value.OpenMode != nil && *value.OpenMode != "tab" && *value.OpenMode != "current" && *value.OpenMode != "iframe" {
		return value, false
	}
	if value.DisplayMode != nil && *value.DisplayMode != "card" && *value.DisplayMode != "icon" && *value.DisplayMode != "title" {
		return value, false
	}
	if value.IconSize != nil && (*value.IconSize < minBookmarkIconSize || *value.IconSize > maxBookmarkIconSize) {
		return value, false
	}
	if value.Kind == "link" && value.IconSize != nil {
		return value, false
	}
	if value.IconData != nil {
		normalizedIcon, valid := normalizeBookmarkIconData(*value.IconData)
		if !valid {
			return value, false
		}
		value.IconData = &normalizedIcon
	}
	return value, true
}

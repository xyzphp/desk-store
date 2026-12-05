package main

// 个人收藏夹存储：account_mode rows，目标系统为每条读写强制加上“属主 = 当前调用者”。
// 各操作与内置收藏夹的 SQL 一一对应（见 bookmarks.go 顶部说明），事务边界保持一致；
// rows 接口不支持聚合子查询与多表关联，MIN / MAX / COUNT 用 rows.aggregate，其余在模块内计算。

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/xyzphp/desk-store/sdk/appkit"
)

const (
	nodesTable    = "bookmark_nodes"
	importsTable  = "bookmark_imports"
	settingsTable = "bookmark_settings"
	// rows.select 单次上限 1000 行；rows.insert 单次上限 500 行。
	selectPage = 1000
	insertPage = 500
)

var nodeColumns = []string{"node_index", "parent_index", "kind", "title", "url", "position", "origin", "desktop_pinned", "open_mode", "icon_data", "display_mode", "show_domain", "icon_size"}

// libraryColumns 是列表接口读取的列：不含图标数据（图标经 /icons/batch 分批读取，避免单次响应超过 1 MB）。
var libraryColumns = []string{"node_index", "parent_index", "kind", "title", "url", "position", "origin", "desktop_pinned", "open_mode", "display_mode", "show_domain", "icon_size"}

var relationColumns = []string{"node_index", "parent_index", "kind", "title", "position", "origin"}

type rowsScope interface {
	Table(name string) *appkit.RowsTable
}

func cellInt(value any) int {
	switch v := value.(type) {
	case int64:
		return int(v)
	case float64:
		return int(v)
	case bool:
		if v {
			return 1
		}
	}
	return 0
}

func cellString(value any) string {
	if v, ok := value.(string); ok {
		return v
	}
	return ""
}

func scanNode(columns []string, row []any) bookmarkNode {
	var node bookmarkNode
	for i, column := range columns {
		if i >= len(row) {
			break
		}
		value := row[i]
		switch column {
		case "node_index":
			node.ID = cellInt(value)
		case "parent_index":
			node.ParentID = cellInt(value)
		case "kind":
			node.Kind = cellString(value)
		case "title":
			node.Title = cellString(value)
		case "url":
			node.URL = cellString(value)
		case "position":
			node.Position = cellInt(value)
		case "origin":
			node.Origin = cellString(value)
		case "desktop_pinned":
			node.DesktopPinned = cellInt(value) != 0
		case "open_mode":
			node.OpenMode = cellString(value)
		case "icon_data":
			node.IconData = cellString(value)
		case "display_mode":
			node.DisplayMode = cellString(value)
		case "show_domain":
			node.ShowDomain = cellInt(value) != 0
		case "icon_size":
			node.IconSize = cellInt(value)
		}
	}
	return node
}

// selectNodes 分页读取符合条件的节点（上限 maxBookmarkNodes + 1，用于判定超限）。
func selectNodes(db rowsScope, columns []string, where *appkit.Cond, order []appkit.Order) ([]bookmarkNode, error) {
	nodes := make([]bookmarkNode, 0)
	for offset := 0; offset <= maxBookmarkNodes; offset += selectPage {
		result, err := db.Table(nodesTable).Select(appkit.SelectOptions{Columns: columns, Where: where, Order: order, Limit: selectPage, Offset: offset})
		if err != nil {
			return nil, err
		}
		for _, row := range result.Rows {
			nodes = append(nodes, scanNode(result.Columns, row))
		}
		if len(result.Rows) < selectPage {
			break
		}
	}
	return nodes, nil
}

func findNode(db rowsScope, columns []string, id int) (bookmarkNode, error) {
	where := appkit.Eq("node_index", id)
	result, err := db.Table(nodesTable).Select(appkit.SelectOptions{Columns: columns, Where: &where, Limit: 1})
	if err != nil {
		return bookmarkNode{}, err
	}
	if len(result.Rows) == 0 {
		return bookmarkNode{}, errBookmarkNotFound
	}
	return scanNode(result.Columns, result.Rows[0]), nil
}

// aggregateInt 计算单个统计值；没有行时返回 fallback（对应 COALESCE）。
func aggregateInt(db rowsScope, fn, column string, where *appkit.Cond, fallback int) (int, error) {
	result, err := db.Table(nodesTable).Aggregate(appkit.AggregateOptions{Aggregates: []appkit.Agg{{Fn: fn, Column: column, As: "value"}}, Where: where})
	if err != nil {
		return 0, err
	}
	if len(result.Rows) == 0 || len(result.Rows[0]) == 0 || result.Rows[0][0] == nil {
		return fallback, nil
	}
	return cellInt(result.Rows[0][0]), nil
}

func condPtr(c appkit.Cond) *appkit.Cond { return &c }

func boolInt(value bool) int {
	if value {
		return 1
	}
	return 0
}

func normalizeLibraryNode(node bookmarkNode) bookmarkNode {
	if node.Kind == "link" && node.OpenMode == "" {
		node.OpenMode = "tab"
	}
	if (node.Kind == "link" || node.Kind == "folder") && node.DisplayMode == "" {
		node.DisplayMode = "card"
	}
	return node
}

func bookmarkLibrary(withIcons bool) ([]bookmarkNode, *bookmarkImportMeta, error) {
	db := appkit.Me()
	var meta bookmarkImportMeta
	result, err := db.Table(importsTable).Select(appkit.SelectOptions{Columns: []string{"source_title", "folder_count", "link_count", "imported_at"}, Limit: 1})
	if err != nil {
		return nil, nil, err
	}
	if len(result.Rows) > 0 {
		row := result.Rows[0]
		meta = bookmarkImportMeta{SourceTitle: cellString(row[0]), FolderCount: cellInt(row[1]), LinkCount: cellInt(row[2]), ImportedAt: int64(cellInt(row[3]))}
	}
	columns := libraryColumns
	if withIcons {
		columns = nodeColumns
	}
	nodes, err := selectNodes(db, columns, nil, []appkit.Order{{Column: "position"}, {Column: "node_index"}})
	if err != nil {
		return nil, nil, err
	}
	for i := range nodes {
		nodes[i] = normalizeLibraryNode(nodes[i])
	}
	if meta.ImportedAt == 0 {
		return nodes, nil, nil
	}
	return nodes, &meta, nil
}

// bookmarkIcons 读取指定链接的图标数据（列表接口不含图标）。
func bookmarkIcons(ids []int) (map[int]string, error) {
	values := make([]any, 0, len(ids))
	for _, id := range ids {
		values = append(values, id)
	}
	where := appkit.And(appkit.In("node_index", values...), appkit.Eq("kind", "link"), appkit.Ne("icon_data", ""))
	result, err := appkit.Me().Table(nodesTable).Select(appkit.SelectOptions{Columns: []string{"node_index", "icon_data"}, Where: &where, Limit: len(ids)})
	if err != nil {
		return nil, err
	}
	icons := make(map[int]string, len(result.Rows))
	for _, row := range result.Rows {
		icons[cellInt(row[0])] = cellString(row[1])
	}
	return icons, nil
}

func bookmarkNodeRelations(db rowsScope) ([]bookmarkNode, error) {
	return selectNodes(db, relationColumns, nil, []appkit.Order{{Column: "parent_index"}, {Column: "position"}, {Column: "node_index"}})
}

func preserveManualLinksAfterImport(db rowsScope, currentNodes, importedNodes []bookmarkNode) error {
	currentFolders := make(map[int]bookmarkNode)
	for _, node := range currentNodes {
		if node.Kind == "folder" {
			currentFolders[node.ID] = node
		}
	}
	currentIdentity := bookmarkFolderIdentities(currentNodes)
	importedIdentity := bookmarkFolderIdentities(importedNodes)
	importedFolderIDs := make(map[string]int, len(importedIdentity))
	for id, value := range importedIdentity {
		importedFolderIDs[value] = id
	}
	targets := make(map[int]int)
	for _, node := range currentNodes {
		if node.Origin != "manual" || node.Kind != "link" || node.ParentID == 0 {
			continue
		}
		parent, ok := currentFolders[node.ParentID]
		if !ok || parent.Origin != "html" {
			continue
		}
		target, ok := importedFolderIDs[currentIdentity[parent.ID]]
		if !ok {
			target = 0
		}
		targets[node.ID] = target
	}
	if len(targets) == 0 {
		return nil
	}

	maxPositions := make(map[int]int)
	hasPosition := make(map[int]bool)
	addPosition := func(parentID, position int) {
		if !hasPosition[parentID] || position > maxPositions[parentID] {
			maxPositions[parentID] = position
			hasPosition[parentID] = true
		}
	}
	for _, node := range importedNodes {
		addPosition(node.ParentID, node.Position)
	}
	for _, node := range currentNodes {
		if node.Origin != "manual" {
			continue
		}
		if _, moving := targets[node.ID]; moving {
			continue
		}
		addPosition(node.ParentID, node.Position)
	}
	links := make([]bookmarkNode, 0, len(targets))
	for _, node := range currentNodes {
		if _, moving := targets[node.ID]; moving {
			links = append(links, node)
		}
	}
	sort.Slice(links, func(i, j int) bool {
		if links[i].ParentID != links[j].ParentID {
			return links[i].ParentID < links[j].ParentID
		}
		if links[i].Position == links[j].Position {
			return links[i].ID < links[j].ID
		}
		return links[i].Position < links[j].Position
	})
	for _, node := range links {
		targetParent := targets[node.ID]
		position := 0
		if hasPosition[targetParent] {
			position = maxPositions[targetParent] + 1
		}
		where := appkit.And(appkit.Eq("node_index", node.ID), appkit.Eq("origin", "manual"), appkit.Eq("kind", "link"))
		if _, err := db.Table(nodesTable).Update(map[string]any{"parent_index": targetParent, "position": position}, &where); err != nil {
			return fmt.Errorf("preserve manually added bookmark link: %w", err)
		}
		maxPositions[targetParent] = position
		hasPosition[targetParent] = true
	}
	return nil
}

func withTx(run func(tx *appkit.MineTx) error) error {
	tx, err := appkit.Me().Begin()
	if err != nil {
		return err
	}
	if err := run(tx); err != nil {
		_ = tx.Rollback()
		return err
	}
	return tx.Commit()
}

func replaceBookmarkLibrary(nodes []bookmarkNode, digest, sourceTitle string) (bookmarkImportMeta, error) {
	meta := bookmarkImportMeta{SourceTitle: sourceTitle, ImportedAt: time.Now().UnixMilli()}
	for _, node := range nodes {
		if node.Kind == "folder" {
			meta.FolderCount++
		} else {
			meta.LinkCount++
		}
	}
	if meta.LinkCount == 0 {
		return bookmarkImportMeta{}, errBookmarkInvalid
	}
	err := withTx(func(tx *appkit.MineTx) error {
		currentNodes, err := bookmarkNodeRelations(tx)
		if err != nil {
			return err
		}
		if err := preserveManualLinksAfterImport(tx, currentNodes, nodes); err != nil {
			return err
		}
		htmlOrigin := appkit.Eq("origin", "html")
		if _, err := tx.Table(nodesTable).Delete(&htmlOrigin); err != nil {
			return err
		}
		columns := []string{"node_index", "parent_index", "kind", "title", "url", "position", "origin", "desktop_pinned", "open_mode", "icon_data"}
		for start := 0; start < len(nodes); start += insertPage {
			end := min(start+insertPage, len(nodes))
			rows := make([][]any, 0, end-start)
			for _, node := range nodes[start:end] {
				rows = append(rows, []any{node.ID, node.ParentID, node.Kind, node.Title, node.URL, node.Position, "html", 0, "tab", ""})
			}
			if _, err := tx.Table(nodesTable).Insert(columns, rows...); err != nil {
				return err
			}
		}
		_, err = tx.Table(importsTable).InsertWith(appkit.InsertOptions{
			Columns:    []string{"id", "digest", "source_title", "folder_count", "link_count", "imported_at"},
			Values:     [][]any{{1, digest, sourceTitle, meta.FolderCount, meta.LinkCount, meta.ImportedAt}},
			OnConflict: &appkit.OnConflict{Columns: []string{"id"}, Action: "update", Update: []string{"digest", "source_title", "folder_count", "link_count", "imported_at"}},
		})
		return err
	})
	if err != nil {
		return bookmarkImportMeta{}, err
	}
	return meta, nil
}

func clearBookmarkLibrary() error {
	return withTx(func(tx *appkit.MineTx) error {
		currentNodes, err := bookmarkNodeRelations(tx)
		if err != nil {
			return err
		}
		if err := preserveManualLinksAfterImport(tx, currentNodes, nil); err != nil {
			return err
		}
		htmlOrigin := appkit.Eq("origin", "html")
		if _, err := tx.Table(nodesTable).Delete(&htmlOrigin); err != nil {
			return err
		}
		_, err = tx.Table(importsTable).Delete(nil)
		return err
	})
}

func bookmarkDesktopEnabled() (bool, error) {
	result, err := appkit.Me().Table(settingsTable).Select(appkit.SelectOptions{Columns: []string{"desktop_enabled"}, Limit: 1})
	if err != nil {
		return false, err
	}
	if len(result.Rows) == 0 {
		return false, nil
	}
	return cellInt(result.Rows[0][0]) != 0, nil
}

func setBookmarkDesktopEnabled(enabled bool) error {
	_, err := appkit.Me().Table(settingsTable).InsertWith(appkit.InsertOptions{
		Columns:    []string{"id", "desktop_enabled"},
		Values:     [][]any{{1, boolInt(enabled)}},
		OnConflict: &appkit.OnConflict{Columns: []string{"id"}, Action: "update", Update: []string{"desktop_enabled"}},
	})
	return err
}

func moveBookmarkLink(id, targetParentID int) (bookmarkNode, error) {
	var node bookmarkNode
	err := withTx(func(tx *appkit.MineTx) error {
		var err error
		node, err = findNode(tx, nodeColumns[:12], id)
		if err != nil {
			return err
		}
		if node.Kind != "link" {
			return errBookmarkInvalid
		}
		sourceParentID := node.ParentID
		if targetParentID != 0 {
			parent, err := findNode(tx, []string{"kind", "origin"}, targetParentID)
			if errors.Is(err, errBookmarkNotFound) {
				return errBookmarkInvalidParent
			}
			if err != nil {
				return err
			}
			compatibleFolder := parent.Origin == "manual" || (node.Origin == "html" && parent.Origin == "html")
			if parent.Kind != "folder" || !compatibleFolder {
				return errBookmarkInvalidParent
			}
		}
		if node.ParentID == targetParentID {
			return nil
		}
		last, err := aggregateInt(tx, "max", "position", condPtr(appkit.And(appkit.Eq("parent_index", targetParentID), appkit.Eq("kind", "link"))), -1)
		if err != nil {
			return err
		}
		node.Position = last + 1
		where := appkit.And(appkit.Eq("node_index", id), appkit.Eq("kind", "link"))
		if _, err := tx.Table(nodesTable).Update(map[string]any{"parent_index": targetParentID, "position": node.Position}, &where); err != nil {
			return err
		}
		node.ParentID = targetParentID
		normalizePositions := func(parentID int) error {
			siblings, err := selectNodes(tx, []string{"node_index"}, condPtr(appkit.And(appkit.Eq("parent_index", parentID), appkit.Eq("kind", "link"))), []appkit.Order{{Column: "position"}, {Column: "node_index"}})
			if err != nil {
				return err
			}
			for position, current := range siblings {
				if _, err := tx.Table(nodesTable).Update(map[string]any{"position": position}, condPtr(appkit.Eq("node_index", current.ID))); err != nil {
					return err
				}
			}
			return nil
		}
		if err := normalizePositions(sourceParentID); err != nil {
			return err
		}
		return normalizePositions(targetParentID)
	})
	if err != nil {
		return bookmarkNode{}, err
	}
	return node, nil
}

func reorderBookmarkSiblings(parentID int, kind string, ids []int) error {
	if kind != "link" && kind != "folder" {
		return errBookmarkInvalidOrder
	}
	if ids == nil || len(ids) > maxBookmarkNodes {
		return errBookmarkInvalidOrder
	}
	return withTx(func(tx *appkit.MineTx) error {
		if parentID != 0 {
			parent, err := findNode(tx, []string{"kind"}, parentID)
			if errors.Is(err, errBookmarkNotFound) {
				return errBookmarkInvalidParent
			}
			if err != nil {
				return err
			}
			if parent.Kind != "folder" {
				return errBookmarkInvalidParent
			}
		}
		siblings, err := selectNodes(tx, []string{"node_index", "position"}, condPtr(appkit.And(appkit.Eq("parent_index", parentID), appkit.Eq("kind", kind))), []appkit.Order{{Column: "position"}, {Column: "node_index"}})
		if err != nil {
			return err
		}
		positions := make([]int, 0, len(siblings))
		validIDs := make(map[int]int, len(siblings))
		for _, sibling := range siblings {
			positions = append(positions, sibling.Position)
			validIDs[sibling.ID] = sibling.Position
		}
		if len(ids) != len(validIDs) {
			return errBookmarkInvalidOrder
		}
		seen := make(map[int]struct{}, len(ids))
		for _, id := range ids {
			if _, exists := validIDs[id]; !exists {
				return errBookmarkInvalidOrder
			}
			if _, exists := seen[id]; exists {
				return errBookmarkInvalidOrder
			}
			seen[id] = struct{}{}
		}
		for index, id := range ids {
			if validIDs[id] == positions[index] {
				continue
			}
			where := appkit.And(appkit.Eq("node_index", id), appkit.Eq("parent_index", parentID), appkit.Eq("kind", kind))
			changed, err := tx.Table(nodesTable).Update(map[string]any{"position": positions[index]}, &where)
			if err != nil {
				return err
			}
			if changed != 1 {
				return errBookmarkInvalidOrder
			}
		}
		return nil
	})
}

func createBookmarkNode(value bookmarkMutation) (bookmarkNode, error) {
	var created bookmarkNode
	err := withTx(func(tx *appkit.MineTx) error {
		count, err := aggregateInt(tx, "count", "", nil, 0)
		if err != nil {
			return err
		}
		if count >= maxBookmarkNodes {
			return errBookmarkLimit
		}
		if value.ParentID != 0 {
			parent, err := findNode(tx, []string{"kind", "origin"}, value.ParentID)
			if errors.Is(err, errBookmarkNotFound) {
				return errBookmarkInvalidParent
			}
			if err != nil {
				return err
			}
			allowedParent := parent.Origin == "manual" || (parent.Origin == "html" && value.Kind == "link")
			if parent.Kind != "folder" || !allowedParent {
				return errBookmarkInvalidParent
			}
		}
		lowest, err := aggregateInt(tx, "min", "node_index", condPtr(appkit.Lt("node_index", 0)), 0)
		if err != nil {
			return err
		}
		id := lowest - 1
		last, err := aggregateInt(tx, "max", "position", condPtr(appkit.Eq("parent_index", value.ParentID)), -1)
		if err != nil {
			return err
		}
		position := last + 1
		pinned := false
		if value.DesktopPinned != nil {
			pinned = *value.DesktopPinned
		}
		if value.Kind != "link" {
			pinned = false
		}
		openMode, iconData, displayMode := "", "", "card"
		showDomain := true
		iconSize := 0
		if value.ShowDomain != nil {
			showDomain = *value.ShowDomain
		}
		if value.IconSize != nil {
			iconSize = *value.IconSize
		}
		if value.Kind == "link" {
			openMode = "tab"
			if value.OpenMode != nil {
				openMode = *value.OpenMode
			}
			if value.DisplayMode != nil {
				displayMode = *value.DisplayMode
			}
			if value.IconData != nil {
				iconData = *value.IconData
			}
			if displayMode == "icon" && iconData == "" {
				return errBookmarkInvalid
			}
		} else if value.DisplayMode != nil {
			displayMode = *value.DisplayMode
		}
		if _, err := tx.Table(nodesTable).Insert(nodeColumns, []any{id, value.ParentID, value.Kind, value.Title, value.URL, position, "manual", boolInt(pinned), openMode, iconData, displayMode, boolInt(showDomain), iconSize}); err != nil {
			return err
		}
		created = bookmarkNode{ID: id, ParentID: value.ParentID, Kind: value.Kind, Title: value.Title, URL: value.URL, Position: position, Origin: "manual", DesktopPinned: pinned, OpenMode: openMode, IconData: iconData, DisplayMode: displayMode, ShowDomain: showDomain, IconSize: iconSize}
		return nil
	})
	if err != nil {
		return bookmarkNode{}, err
	}
	return created, nil
}

// applyBookmarkUpdate 与内置版 updateBookmarkNode 的字段规则相同（纯函数，便于测试）。
func applyBookmarkUpdate(node bookmarkNode, value bookmarkMutation) (bookmarkNode, error) {
	originalURL := node.URL
	node.Title = value.Title
	if node.Kind == "link" {
		normalized, ok := safeBookmarkURL(strings.TrimSpace(value.URL))
		if !ok {
			return bookmarkNode{}, errBookmarkInvalid
		}
		node.URL = normalized
	} else {
		if value.URL != "" {
			return bookmarkNode{}, errBookmarkInvalid
		}
		node.URL = ""
	}
	if value.DesktopPinned != nil {
		if node.Kind != "link" && *value.DesktopPinned {
			return bookmarkNode{}, errBookmarkInvalid
		}
		node.DesktopPinned = *value.DesktopPinned
	}
	if node.Kind != "link" && (value.OpenMode != nil || value.IconData != nil) {
		return bookmarkNode{}, errBookmarkInvalid
	}
	if node.Kind == "link" && value.IconSize != nil {
		return bookmarkNode{}, errBookmarkInvalid
	}
	if node.Kind == "link" {
		if node.OpenMode == "" {
			node.OpenMode = "tab"
		}
		if value.OpenMode != nil {
			node.OpenMode = *value.OpenMode
		}
		if node.DisplayMode == "" {
			node.DisplayMode = "card"
		}
		if value.DisplayMode != nil {
			node.DisplayMode = *value.DisplayMode
		}
		if value.ShowDomain != nil {
			node.ShowDomain = *value.ShowDomain
		}
		if value.IconData != nil {
			node.IconData = *value.IconData
		} else if node.URL != originalURL {
			node.IconData = ""
			if node.DisplayMode == "icon" {
				node.DisplayMode = "card"
			}
		}
		if node.DisplayMode == "icon" && node.IconData == "" {
			return bookmarkNode{}, errBookmarkInvalid
		}
	} else {
		node.OpenMode, node.IconData = "", ""
		if node.DisplayMode == "" {
			node.DisplayMode = "card"
		}
		if value.DisplayMode != nil {
			node.DisplayMode = *value.DisplayMode
		}
		if value.ShowDomain != nil {
			node.ShowDomain = *value.ShowDomain
		}
		if value.IconSize != nil {
			node.IconSize = *value.IconSize
		}
	}
	return node, nil
}

func updateBookmarkNode(id int, value bookmarkMutation) (bookmarkNode, error) {
	db := appkit.Me()
	node, err := findNode(db, nodeColumns, id)
	if err != nil {
		return bookmarkNode{}, err
	}
	node, err = applyBookmarkUpdate(node, value)
	if err != nil {
		return bookmarkNode{}, err
	}
	changed, err := db.Table(nodesTable).Update(map[string]any{
		"title": node.Title, "url": node.URL, "desktop_pinned": boolInt(node.DesktopPinned), "open_mode": node.OpenMode,
		"icon_data": node.IconData, "display_mode": node.DisplayMode, "show_domain": boolInt(node.ShowDomain), "icon_size": node.IconSize,
	}, condPtr(appkit.Eq("node_index", id)))
	if err != nil {
		return bookmarkNode{}, err
	}
	if changed != 1 {
		return bookmarkNode{}, errBookmarkNotFound
	}
	return node, nil
}

func bookmarkLinkURL(id int) (string, error) {
	node, err := findNode(appkit.Me(), []string{"kind", "url"}, id)
	if err != nil {
		return "", err
	}
	if node.Kind != "link" {
		return "", errBookmarkInvalid
	}
	return node.URL, nil
}

func storeBookmarkIcon(id int, address, iconData string) (string, error) {
	db := appkit.Me()
	where := appkit.And(appkit.Eq("node_index", id), appkit.Eq("kind", "link"), appkit.Eq("url", address), appkit.Eq("icon_data", ""))
	changed, err := db.Table(nodesTable).Update(map[string]any{"icon_data": iconData}, &where)
	if err != nil {
		return "", err
	}
	if changed == 1 {
		return iconData, nil
	}
	current, err := findNode(db, []string{"kind", "url", "icon_data"}, id)
	if err != nil {
		return "", err
	}
	if current.Kind != "link" || current.URL != address || current.IconData == "" {
		return "", errBookmarkNotFound
	}
	return current.IconData, nil
}

func deleteBookmarkNode(id int) error {
	return withTx(func(tx *appkit.MineTx) error {
		all, err := selectNodes(tx, relationColumns, nil, nil)
		if err != nil {
			return err
		}
		children := make(map[int][]int)
		nodes := make(map[int]bookmarkNode)
		found := false
		for _, node := range all {
			children[node.ParentID] = append(children[node.ParentID], node.ID)
			nodes[node.ID] = node
			if node.ID == id {
				found = true
			}
		}
		if !found {
			return errBookmarkNotFound
		}
		toDelete := []int{id}
		for i := 0; i < len(toDelete); i++ {
			toDelete = append(toDelete, children[toDelete[i]]...)
			if len(toDelete) > maxBookmarkNodes {
				return errBookmarkLimit
			}
		}
		toDeleteSet := make(map[int]bool, len(toDelete))
		for _, nodeID := range toDelete {
			toDeleteSet[nodeID] = true
		}
		promoted := make(map[int]bool)
		if nodes[id].Origin == "html" {
			maxRootPosition := -1
			for _, node := range nodes {
				if node.ParentID == 0 && !toDeleteSet[node.ID] && node.Position > maxRootPosition {
					maxRootPosition = node.Position
				}
			}
			manualLinks := make([]bookmarkNode, 0)
			for _, nodeID := range toDelete {
				node := nodes[nodeID]
				if node.Origin == "manual" && node.Kind == "link" {
					manualLinks = append(manualLinks, node)
				}
			}
			sort.Slice(manualLinks, func(i, j int) bool {
				if manualLinks[i].ParentID != manualLinks[j].ParentID {
					return manualLinks[i].ParentID < manualLinks[j].ParentID
				}
				if manualLinks[i].Position == manualLinks[j].Position {
					return manualLinks[i].ID < manualLinks[j].ID
				}
				return manualLinks[i].Position < manualLinks[j].Position
			})
			for _, node := range manualLinks {
				maxRootPosition++
				where := appkit.And(appkit.Eq("node_index", node.ID), appkit.Eq("origin", "manual"), appkit.Eq("kind", "link"))
				if _, err := tx.Table(nodesTable).Update(map[string]any{"parent_index": 0, "position": maxRootPosition}, &where); err != nil {
					return err
				}
				promoted[node.ID] = true
			}
		}
		// 每次最多 256 个编号（rows 条件 in 的上限）。
		batch := make([]any, 0, 256)
		flush := func() error {
			if len(batch) == 0 {
				return nil
			}
			where := appkit.In("node_index", batch...)
			if _, err := tx.Table(nodesTable).Delete(&where); err != nil {
				return err
			}
			batch = batch[:0]
			return nil
		}
		for _, nodeID := range toDelete {
			if promoted[nodeID] {
				continue
			}
			batch = append(batch, nodeID)
			if len(batch) == 256 {
				if err := flush(); err != nil {
					return err
				}
			}
		}
		return flush()
	})
}

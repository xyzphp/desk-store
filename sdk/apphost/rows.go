package apphost

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"

	"github.com/xyzphp/desk-store/pkg/appspec"
	"github.com/xyzphp/desk-store/sdk/appkit"
)

// 本地运行器对 db_call 的 info 与个人数据结构化读写（rows.*）的模拟，合同见 docs/spec/02-backend.md 第 3.4 节。
// 目标系统是权威实现；这里按同样的限制校验请求，并强制“属主 = 当前调用者”。

const (
	rowsDefaultLimit   = 100
	rowsMaxLimit       = 1000
	rowsMaxOffset      = 100000
	rowsMaxOrder       = 8
	rowsMaxAggregates  = 8
	rowsMaxGroupBy     = 4
	rowsMaxInsertRows  = 500
	rowsMaxSetColumns  = 64
	rowsMaxInValues    = 256
	rowsMaxGroupItems  = 32
	rowsMaxCondDepth   = 6
	rowsMaxCondLeaves  = 64
	rowsOwnerColumn    = appspec.AccountOwnerColumn
	rowsReservedPrefix = "_app_"
)

var rowsIdentPattern = regexp.MustCompile(`^[a-z_][a-z0-9_]{0,63}$`)

type dbCallRequest struct {
	Scope      string                     `json:"scope"`
	Op         string                     `json:"op"`
	Tx         string                     `json:"tx"`
	SQL        string                     `json:"sql"`
	Args       []json.RawMessage          `json:"args"`
	Table      string                     `json:"table"`
	Columns    []string                   `json:"columns"`
	Where      json.RawMessage            `json:"where"`
	Order      []rowsOrder                `json:"order"`
	Limit      int                        `json:"limit"`
	Offset     int                        `json:"offset"`
	Aggregates []rowsAgg                  `json:"aggregates"`
	GroupBy    []string                   `json:"group_by"`
	Values     [][]json.RawMessage        `json:"values"`
	OnConflict *rowsConflict              `json:"on_conflict"`
	Returning  []string                   `json:"returning"`
	Set        map[string]json.RawMessage `json:"set"`
}

type rowsOrder struct {
	Column string `json:"column"`
	Desc   bool   `json:"desc"`
}

type rowsAgg struct {
	Fn     string `json:"fn"`
	Column string `json:"column"`
	As     string `json:"as"`
}

type rowsConflict struct {
	Columns []string `json:"columns"`
	Action  string   `json:"action"`
	Update  []string `json:"update"`
}

type rowsCond struct {
	column string
	op     string
	value  any
	values []any
	group  string
	items  []*rowsCond
}

func rowsErr(code int32, msg string) error {
	return &appkit.HostError{Op: "db_call", Code: code, Message: msg}
}

// accountRows 判断清单是否声明了 account_mode: rows。
func (h *Host) accountRows() bool {
	return h.manifest != nil && h.manifest.Backend.AccountRows()
}

// storageUID 返回存储键使用的账号编号：rows 模式的个人库只有一个，键固定为 0。
func (h *Host) storageUID(scope string, uid int64) int64 {
	if scope == "account" && h.accountRows() {
		return 0
	}
	return uid
}

func (h *Host) dbInfoLocked(scope string) ([]byte, error) {
	if scope != "" {
		if _, _, err := h.checkStorageScopeDeclared(scope); err != nil {
			return nil, err
		}
	}
	info := map[string]any{"dialect": "sqlite", "server_version": "apphost"}
	if h.manifest != nil && h.manifest.Backend != nil && h.manifest.Backend.Storage != nil && h.manifest.Backend.Storage.Account {
		if h.accountRows() {
			info["account_mode"] = "rows"
		} else {
			info["account_mode"] = "files"
		}
	}
	return json.Marshal(info)
}

// checkStorageScopeDeclared 只检查范围是否在清单中声明，不要求登录调用者。
func (h *Host) checkStorageScopeDeclared(scope string) (bool, bool, error) {
	if h.manifest == nil || h.manifest.Backend == nil {
		return true, false, nil
	}
	for _, declared := range h.manifest.Backend.StorageScopes() {
		if declared == scope {
			return true, false, nil
		}
	}
	return false, false, rowsErr(appkit.CodeDenied, scope+" storage not declared")
}

// handleRowsLocked 执行 rows.* 操作；调用方已持有 h.mu。
func (h *Host) handleRowsLocked(req dbCallRequest) ([]byte, error) {
	if req.Scope != "account" {
		return nil, rowsErr(appkit.CodeInvalid, "rows operations only apply to account storage")
	}
	if !h.accountRows() {
		return nil, rowsErr(appkit.CodeDenied, "rows operations require backend.storage.account_mode: rows")
	}
	owner, _, err := h.checkStorageScope("account", req.Op != "rows.select" && req.Op != "rows.aggregate")
	if err != nil {
		return nil, err
	}
	if !rowsIdentPattern.MatchString(req.Table) || strings.HasPrefix(req.Table, rowsReservedPrefix) {
		return nil, rowsErr(appkit.CodeInvalid, "invalid table")
	}
	if h.sqlOpener != nil {
		var runner sqlRunner
		if req.Tx != "" {
			stx, ok := h.sqlTxs[req.Tx]
			if !ok || stx.scope != "account" {
				return nil, rowsErr(appkit.CodeNotFound, "transaction not found")
			}
			runner = stx.tx
		} else {
			db, err := h.ensureSQLDBLocked("account", 0)
			if err != nil {
				return nil, rowsErr(appkit.CodeErr, err.Error())
			}
			runner = db
		}
		return runRowsSQL(runner, req, owner)
	}
	var target *memDB
	if req.Tx != "" {
		mtx, ok := h.memTxs[req.Tx]
		if !ok || mtx.scope != "account" {
			return nil, rowsErr(appkit.CodeNotFound, "transaction not found")
		}
		target = mtx.snapshot
	} else {
		target = h.ensureMemDBLocked(scopeKey("account", 0))
	}
	return runRowsMem(target, req, owner)
}

// ---- 请求解析与校验（两种执行方式共用） ----

func parseRowsCond(raw json.RawMessage, depth int, leaves *int) (*rowsCond, error) {
	if depth > rowsMaxCondDepth {
		return nil, errors.New("where nested too deep")
	}
	var obj map[string]json.RawMessage
	if err := json.Unmarshal(raw, &obj); err != nil {
		return nil, errors.New("invalid where")
	}
	for _, group := range []string{"and", "or"} {
		itemsRaw, ok := obj[group]
		if !ok {
			continue
		}
		if len(obj) != 1 {
			return nil, errors.New("invalid where group")
		}
		var items []json.RawMessage
		if err := json.Unmarshal(itemsRaw, &items); err != nil || len(items) == 0 || len(items) > rowsMaxGroupItems {
			return nil, errors.New("where group must have 1-32 items")
		}
		node := &rowsCond{group: group}
		for _, item := range items {
			child, err := parseRowsCond(item, depth+1, leaves)
			if err != nil {
				return nil, err
			}
			node.items = append(node.items, child)
		}
		return node, nil
	}
	*leaves++
	if *leaves > rowsMaxCondLeaves {
		return nil, errors.New("too many where conditions")
	}
	var leaf struct {
		Column string          `json:"column"`
		Op     string          `json:"op"`
		Value  json.RawMessage `json:"value"`
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&leaf); err != nil {
		return nil, errors.New("invalid where condition")
	}
	node := &rowsCond{column: leaf.Column, op: leaf.Op}
	switch leaf.Op {
	case "=", "!=", "<", "<=", ">", ">=", "prefix":
		values, err := decodeArgs([]json.RawMessage{leaf.Value})
		if err != nil || values[0] == nil {
			return nil, fmt.Errorf("condition %s %s needs a non-null value", leaf.Column, leaf.Op)
		}
		node.value = values[0]
		if leaf.Op == "prefix" {
			if _, ok := node.value.(string); !ok {
				return nil, errors.New("prefix value must be a string")
			}
		}
	case "in":
		var items []json.RawMessage
		if err := json.Unmarshal(leaf.Value, &items); err != nil || len(items) == 0 || len(items) > rowsMaxInValues {
			return nil, errors.New("in needs 1-256 values")
		}
		values, err := decodeArgs(items)
		if err != nil {
			return nil, err
		}
		node.values = values
	case "is_null", "not_null":
		if len(bytes.TrimSpace(leaf.Value)) > 0 && string(bytes.TrimSpace(leaf.Value)) != "null" {
			return nil, errors.New(leaf.Op + " takes no value")
		}
	default:
		return nil, fmt.Errorf("unsupported where op %q", leaf.Op)
	}
	return node, nil
}

func (c *rowsCond) columns(out map[string]bool) {
	if c == nil {
		return
	}
	if c.group == "" {
		out[c.column] = true
		return
	}
	for _, item := range c.items {
		item.columns(out)
	}
}

// rowsPlan 是校验后的请求。
type rowsPlan struct {
	req     dbCallRequest
	where   *rowsCond
	columns []string
	values  [][]any
	set     []string
	setVals []any
	limit   int
}

func planRows(req dbCallRequest, known []string) (*rowsPlan, error) {
	knownSet := map[string]bool{}
	for _, column := range known {
		knownSet[column] = true
	}
	if !knownSet[rowsOwnerColumn] {
		return nil, errors.New("table is not an account rows table")
	}
	check := func(column string) error {
		if column == rowsOwnerColumn || !rowsIdentPattern.MatchString(column) || !knownSet[column] {
			return fmt.Errorf("unknown column %q", column)
		}
		return nil
	}
	plan := &rowsPlan{req: req}
	if len(bytes.TrimSpace(req.Where)) > 0 && string(bytes.TrimSpace(req.Where)) != "null" {
		leaves := 0
		where, err := parseRowsCond(req.Where, 1, &leaves)
		if err != nil {
			return nil, err
		}
		used := map[string]bool{}
		where.columns(used)
		for column := range used {
			if err := check(column); err != nil {
				return nil, err
			}
		}
		plan.where = where
	}
	plan.limit = req.Limit
	switch req.Op {
	case "rows.select":
		if req.Limit < 0 || req.Limit > rowsMaxLimit || req.Offset < 0 || req.Offset > rowsMaxOffset || len(req.Order) > rowsMaxOrder {
			return nil, errors.New("limit, offset or order out of range")
		}
		if plan.limit == 0 {
			plan.limit = rowsDefaultLimit
		}
		plan.columns = req.Columns
		if len(plan.columns) == 0 {
			for _, column := range known {
				if column != rowsOwnerColumn {
					plan.columns = append(plan.columns, column)
				}
			}
		}
		for _, column := range plan.columns {
			if err := check(column); err != nil {
				return nil, err
			}
		}
		for _, order := range req.Order {
			if err := check(order.Column); err != nil {
				return nil, err
			}
		}
	case "rows.aggregate":
		if len(req.Aggregates) == 0 || len(req.Aggregates) > rowsMaxAggregates || len(req.GroupBy) > rowsMaxGroupBy || req.Limit < 0 || req.Limit > rowsMaxLimit {
			return nil, errors.New("aggregates, group_by or limit out of range")
		}
		if plan.limit == 0 {
			plan.limit = rowsDefaultLimit
		}
		names := map[string]bool{}
		for _, column := range req.GroupBy {
			if err := check(column); err != nil {
				return nil, err
			}
			names[column] = true
		}
		for _, agg := range req.Aggregates {
			switch agg.Fn {
			case "count":
				if agg.Column != "" {
					if err := check(agg.Column); err != nil {
						return nil, err
					}
				}
			case "sum", "min", "max":
				if err := check(agg.Column); err != nil {
					return nil, err
				}
			default:
				return nil, fmt.Errorf("unsupported aggregate %q", agg.Fn)
			}
			if !rowsIdentPattern.MatchString(agg.As) || names[agg.As] {
				return nil, fmt.Errorf("invalid or duplicate aggregate alias %q", agg.As)
			}
			names[agg.As] = true
		}
	case "rows.insert":
		if len(req.Columns) == 0 || len(req.Values) == 0 || len(req.Values) > rowsMaxInsertRows {
			return nil, errors.New("insert needs columns and 1-500 rows")
		}
		seen := map[string]bool{}
		for _, column := range req.Columns {
			if err := check(column); err != nil || seen[column] {
				return nil, fmt.Errorf("invalid or duplicate column %q", column)
			}
			seen[column] = true
		}
		for _, row := range req.Values {
			if len(row) != len(req.Columns) {
				return nil, errors.New("each row must match columns")
			}
			values, err := decodeArgs(row)
			if err != nil {
				return nil, err
			}
			plan.values = append(plan.values, values)
		}
		plan.columns = req.Columns
		if c := req.OnConflict; c != nil {
			if len(c.Columns) == 0 || (c.Action != "ignore" && c.Action != "update") {
				return nil, errors.New("on_conflict needs columns and action ignore or update")
			}
			conflict := map[string]bool{}
			for _, column := range c.Columns {
				if err := check(column); err != nil {
					return nil, err
				}
				conflict[column] = true
			}
			if c.Action == "update" && len(c.Update) == 0 {
				return nil, errors.New("on_conflict update needs update columns")
			}
			for _, column := range c.Update {
				if err := check(column); err != nil || conflict[column] || !seen[column] {
					return nil, fmt.Errorf("invalid on_conflict update column %q", column)
				}
			}
		}
		if len(req.Returning) > 0 && len(req.Values) != 1 {
			return nil, errors.New("returning only applies to single-row insert")
		}
		for _, column := range req.Returning {
			if err := check(column); err != nil {
				return nil, err
			}
		}
	case "rows.update":
		if len(req.Set) == 0 || len(req.Set) > rowsMaxSetColumns {
			return nil, errors.New("set needs 1-64 columns")
		}
		for column := range req.Set {
			if err := check(column); err != nil {
				return nil, err
			}
			plan.set = append(plan.set, column)
		}
		sort.Strings(plan.set)
		for _, column := range plan.set {
			values, err := decodeArgs([]json.RawMessage{req.Set[column]})
			if err != nil {
				return nil, err
			}
			plan.setVals = append(plan.setVals, values[0])
		}
	case "rows.delete":
	default:
		return nil, errors.New("unsupported rows op")
	}
	return plan, nil
}

// ---- 真实 SQLite 驱动执行（WithSQLOpener） ----

type sqlRunner interface {
	Query(query string, args ...any) (*sql.Rows, error)
	Exec(query string, args ...any) (sql.Result, error)
}

func quoteIdent(name string) string { return `"` + name + `"` }

func rowsWhereSQL(c *rowsCond, args *[]any) string {
	if c.group != "" {
		parts := make([]string, len(c.items))
		for i, item := range c.items {
			parts[i] = rowsWhereSQL(item, args)
		}
		joiner := " AND "
		if c.group == "or" {
			joiner = " OR "
		}
		return "(" + strings.Join(parts, joiner) + ")"
	}
	column := quoteIdent(c.column)
	switch c.op {
	case "in":
		marks := make([]string, len(c.values))
		for i, v := range c.values {
			marks[i] = "?"
			*args = append(*args, v)
		}
		return column + " IN (" + strings.Join(marks, ", ") + ")"
	case "prefix":
		*args = append(*args, escapeLikePrefix(c.value.(string))+"%")
		return column + ` LIKE ? ESCAPE '\'`
	case "is_null":
		return column + " IS NULL"
	case "not_null":
		return column + " IS NOT NULL"
	default:
		*args = append(*args, c.value)
		return column + " " + c.op + " ?"
	}
}

func escapeLikePrefix(prefix string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(prefix)
}

func ownerWhereSQL(where *rowsCond, owner int64, args *[]any) string {
	*args = append(*args, owner)
	clause := quoteIdent(rowsOwnerColumn) + " = ?"
	if where != nil {
		clause += " AND " + rowsWhereSQL(where, args)
	}
	return clause
}

func sqlTableColumns(runner sqlRunner, table string) ([]string, error) {
	rows, err := runner.Query(`SELECT name FROM pragma_table_info(?)`, table)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var columns []string
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		columns = append(columns, strings.ToLower(name))
	}
	if len(columns) == 0 {
		return nil, errors.New("unknown table")
	}
	return columns, rows.Err()
}

func runRowsSQL(runner sqlRunner, req dbCallRequest, owner int64) ([]byte, error) {
	known, err := sqlTableColumns(runner, req.Table)
	if err != nil {
		return nil, rowsErr(appkit.CodeInvalid, err.Error())
	}
	plan, err := planRows(req, known)
	if err != nil {
		return nil, rowsErr(appkit.CodeInvalid, err.Error())
	}
	table := quoteIdent(req.Table)
	var args []any
	switch req.Op {
	case "rows.select", "rows.aggregate":
		var query string
		if req.Op == "rows.select" {
			cols := make([]string, len(plan.columns))
			for i, c := range plan.columns {
				cols[i] = quoteIdent(c)
			}
			query = "SELECT " + strings.Join(cols, ", ") + " FROM " + table + " WHERE " + ownerWhereSQL(plan.where, owner, &args)
			if len(req.Order) > 0 {
				orders := make([]string, len(req.Order))
				for i, o := range req.Order {
					orders[i] = quoteIdent(o.Column)
					if o.Desc {
						orders[i] += " DESC"
					}
				}
				query += " ORDER BY " + strings.Join(orders, ", ")
			}
			query += " LIMIT ? OFFSET ?"
			args = append(args, plan.limit, req.Offset)
		} else {
			var items []string
			for _, g := range req.GroupBy {
				items = append(items, quoteIdent(g))
			}
			for _, agg := range req.Aggregates {
				target := "*"
				if agg.Column != "" {
					target = quoteIdent(agg.Column)
				}
				items = append(items, strings.ToUpper(agg.Fn)+"("+target+") AS "+quoteIdent(agg.As))
			}
			query = "SELECT " + strings.Join(items, ", ") + " FROM " + table + " WHERE " + ownerWhereSQL(plan.where, owner, &args)
			if len(req.GroupBy) > 0 {
				groups := make([]string, len(req.GroupBy))
				for i, g := range req.GroupBy {
					groups[i] = quoteIdent(g)
				}
				query += " GROUP BY " + strings.Join(groups, ", ")
			}
			query += " LIMIT ?"
			args = append(args, plan.limit)
		}
		cols, rows, err := querySQL(runner, query, args)
		if err != nil {
			return nil, err
		}
		return json.Marshal(map[string]any{"columns": cols, "rows": encodeOutputRows(rows)})
	case "rows.insert":
		cols := []string{quoteIdent(rowsOwnerColumn)}
		for _, c := range plan.columns {
			cols = append(cols, quoteIdent(c))
		}
		marks := "(" + strings.TrimSuffix(strings.Repeat("?, ", len(cols)), ", ") + ")"
		groups := make([]string, len(plan.values))
		for i, row := range plan.values {
			groups[i] = marks
			args = append(args, owner)
			args = append(args, row...)
		}
		query := "INSERT INTO " + table + " (" + strings.Join(cols, ", ") + ") VALUES " + strings.Join(groups, ", ")
		if c := req.OnConflict; c != nil {
			target := []string{quoteIdent(rowsOwnerColumn)}
			for _, column := range c.Columns {
				target = append(target, quoteIdent(column))
			}
			query += " ON CONFLICT (" + strings.Join(target, ", ") + ")"
			if c.Action == "ignore" {
				query += " DO NOTHING"
			} else {
				sets := make([]string, len(c.Update))
				for i, column := range c.Update {
					sets[i] = quoteIdent(column) + " = excluded." + quoteIdent(column)
				}
				query += " DO UPDATE SET " + strings.Join(sets, ", ")
			}
		}
		if len(req.Returning) > 0 {
			ret := make([]string, len(req.Returning))
			for i, column := range req.Returning {
				ret[i] = quoteIdent(column)
			}
			query += " RETURNING " + strings.Join(ret, ", ")
			cols, rows, err := querySQL(runner, query, args)
			if err != nil {
				return nil, err
			}
			return json.Marshal(map[string]any{
				"rows_affected": len(rows), "last_insert_id": 0,
				"returning": map[string]any{"columns": cols, "rows": encodeOutputRows(rows)},
			})
		}
		return execSQL(runner, query, args)
	case "rows.update":
		sets := make([]string, len(plan.set))
		for i, column := range plan.set {
			sets[i] = quoteIdent(column) + " = ?"
		}
		args = append(args, plan.setVals...)
		query := "UPDATE " + table + " SET " + strings.Join(sets, ", ") + " WHERE " + ownerWhereSQL(plan.where, owner, &args)
		return execSQL(runner, query, args)
	default: // rows.delete
		query := "DELETE FROM " + table + " WHERE " + ownerWhereSQL(plan.where, owner, &args)
		return execSQL(runner, query, args)
	}
}

func querySQL(runner sqlRunner, query string, args []any) ([]string, [][]any, error) {
	rows, err := runner.Query(query, args...)
	if err != nil {
		return nil, nil, rowsErr(appkit.CodeErr, err.Error())
	}
	defer rows.Close()
	cols, err := rows.Columns()
	if err != nil {
		return nil, nil, rowsErr(appkit.CodeErr, err.Error())
	}
	var out [][]any
	for rows.Next() {
		vals := make([]any, len(cols))
		ptrs := make([]any, len(cols))
		for i := range vals {
			ptrs[i] = &vals[i]
		}
		if err := rows.Scan(ptrs...); err != nil {
			return nil, nil, rowsErr(appkit.CodeErr, err.Error())
		}
		out = append(out, vals)
	}
	if err := rows.Err(); err != nil {
		return nil, nil, rowsErr(appkit.CodeErr, err.Error())
	}
	return cols, out, nil
}

func execSQL(runner sqlRunner, query string, args []any) ([]byte, error) {
	res, err := runner.Exec(query, args...)
	if err != nil {
		return nil, rowsErr(appkit.CodeErr, err.Error())
	}
	affected, _ := res.RowsAffected()
	lastID, _ := res.LastInsertId()
	return json.Marshal(map[string]any{"rows_affected": affected, "last_insert_id": lastID})
}

// ---- 内存引擎执行（默认） ----

func memTableColumns(tbl *memTable) []string {
	columns := make([]string, len(tbl.columns))
	for i, c := range tbl.columns {
		columns[i] = c.name
	}
	return columns
}

func (c *rowsCond) match(row map[string]any) bool {
	if c == nil {
		return true
	}
	switch c.group {
	case "and":
		for _, item := range c.items {
			if !item.match(row) {
				return false
			}
		}
		return true
	case "or":
		for _, item := range c.items {
			if item.match(row) {
				return true
			}
		}
		return false
	}
	val := row[c.column]
	switch c.op {
	case "is_null":
		return val == nil
	case "not_null":
		return val != nil
	case "in":
		for _, v := range c.values {
			if equalSQLValues(val, v) {
				return true
			}
		}
		return false
	case "prefix":
		s, ok := val.(string)
		return ok && strings.HasPrefix(s, c.value.(string))
	}
	if val == nil {
		return false
	}
	cmp := compareSQLValues(val, c.value)
	switch c.op {
	case "=":
		return equalSQLValues(val, c.value)
	case "!=":
		return !equalSQLValues(val, c.value)
	case "<":
		return cmp < 0
	case "<=":
		return cmp <= 0
	case ">":
		return cmp > 0
	default:
		return cmp >= 0
	}
}

func runRowsMem(db *memDB, req dbCallRequest, owner int64) ([]byte, error) {
	tbl, ok := db.tables[req.Table]
	if !ok {
		return nil, rowsErr(appkit.CodeInvalid, "unknown table")
	}
	plan, err := planRows(req, memTableColumns(tbl))
	if err != nil {
		return nil, rowsErr(appkit.CodeInvalid, err.Error())
	}
	mine := func(row map[string]any) bool {
		return equalSQLValues(row[rowsOwnerColumn], owner) && plan.where.match(row)
	}
	switch req.Op {
	case "rows.select":
		var matched []map[string]any
		for _, row := range tbl.rows {
			if mine(row) {
				matched = append(matched, row)
			}
		}
		sort.SliceStable(matched, func(i, j int) bool {
			for _, o := range req.Order {
				cmp := compareSQLValues(matched[i][o.Column], matched[j][o.Column])
				if cmp != 0 {
					return (cmp < 0) != o.Desc
				}
			}
			return false
		})
		if req.Offset >= len(matched) {
			matched = nil
		} else {
			matched = matched[req.Offset:]
		}
		if len(matched) > plan.limit {
			matched = matched[:plan.limit]
		}
		out := make([][]any, len(matched))
		for i, row := range matched {
			out[i] = make([]any, len(plan.columns))
			for j, c := range plan.columns {
				out[i][j] = row[c]
			}
		}
		return json.Marshal(map[string]any{"columns": plan.columns, "rows": encodeOutputRows(out)})
	case "rows.aggregate":
		type bucket struct {
			key  []any
			rows []map[string]any
		}
		var buckets []*bucket
		index := map[string]*bucket{}
		for _, row := range tbl.rows {
			if !mine(row) {
				continue
			}
			key := make([]any, len(req.GroupBy))
			for i, g := range req.GroupBy {
				key[i] = row[g]
			}
			id := fmt.Sprint(key...)
			b, ok := index[id]
			if !ok {
				b = &bucket{key: key}
				index[id] = b
				buckets = append(buckets, b)
			}
			b.rows = append(b.rows, row)
		}
		if len(req.GroupBy) == 0 && len(buckets) == 0 {
			buckets = append(buckets, &bucket{})
		}
		columns := append([]string(nil), req.GroupBy...)
		for _, agg := range req.Aggregates {
			columns = append(columns, agg.As)
		}
		var out [][]any
		for _, b := range buckets {
			if len(out) >= plan.limit {
				break
			}
			row := append([]any(nil), b.key...)
			for _, agg := range req.Aggregates {
				row = append(row, memAggregate(agg, b.rows))
			}
			out = append(out, row)
		}
		return json.Marshal(map[string]any{"columns": columns, "rows": encodeOutputRows(out)})
	case "rows.insert":
		var affected, lastID int64
		var returning [][]any
		for _, values := range plan.values {
			row := make(map[string]any, len(tbl.columns))
			for _, c := range tbl.columns {
				if c.hasDefault {
					row[c.name] = c.defaultVal
				} else {
					row[c.name] = nil
				}
			}
			row[rowsOwnerColumn] = owner
			for i, c := range plan.columns {
				row[c] = values[i]
			}
			if tbl.pkCol != "" && tbl.autoInc {
				if row[tbl.pkCol] == nil {
					tbl.nextID++
					row[tbl.pkCol] = tbl.nextID
				} else if id, ok := asInt64(row[tbl.pkCol]); ok && id > tbl.nextID {
					tbl.nextID = id
				}
				lastID, _ = asInt64(row[tbl.pkCol])
			}
			conflict := -1
			if c := req.OnConflict; c != nil {
				for idx, existing := range tbl.rows {
					same := equalSQLValues(existing[rowsOwnerColumn], owner)
					for _, column := range c.Columns {
						same = same && equalSQLValues(existing[column], row[column])
					}
					if same {
						conflict = idx
						break
					}
				}
			}
			if conflict >= 0 {
				if req.OnConflict.Action == "ignore" {
					continue
				}
				for _, column := range req.OnConflict.Update {
					tbl.rows[conflict][column] = row[column]
				}
				row = tbl.rows[conflict]
			} else {
				tbl.rows = append(tbl.rows, row)
			}
			affected++
			if len(req.Returning) > 0 {
				ret := make([]any, len(req.Returning))
				for i, column := range req.Returning {
					ret[i] = row[column]
				}
				returning = append(returning, ret)
			}
		}
		result := map[string]any{"rows_affected": affected, "last_insert_id": lastID}
		if len(req.Returning) > 0 {
			result["returning"] = map[string]any{"columns": req.Returning, "rows": encodeOutputRows(returning)}
		}
		return json.Marshal(result)
	case "rows.update":
		var affected int64
		for _, row := range tbl.rows {
			if !mine(row) {
				continue
			}
			for i, column := range plan.set {
				row[column] = plan.setVals[i]
			}
			affected++
		}
		return json.Marshal(map[string]any{"rows_affected": affected})
	default: // rows.delete
		kept := tbl.rows[:0]
		var affected int64
		for _, row := range tbl.rows {
			if mine(row) {
				affected++
				continue
			}
			kept = append(kept, row)
		}
		tbl.rows = kept
		return json.Marshal(map[string]any{"rows_affected": affected})
	}
}

func memAggregate(agg rowsAgg, rows []map[string]any) any {
	switch agg.Fn {
	case "count":
		var n int64
		for _, row := range rows {
			if agg.Column == "" || row[agg.Column] != nil {
				n++
			}
		}
		return n
	case "sum":
		var sumInt int64
		var sumFloat float64
		isFloat, seen := false, false
		for _, row := range rows {
			switch v := row[agg.Column].(type) {
			case float64:
				isFloat, seen = true, true
				sumFloat += v
			case nil:
			default:
				if n, ok := asInt64(v); ok {
					seen = true
					sumInt += n
				}
			}
		}
		if !seen {
			return nil
		}
		if isFloat {
			return sumFloat + float64(sumInt)
		}
		return sumInt
	default: // min / max
		var best any
		for _, row := range rows {
			v := row[agg.Column]
			if v == nil {
				continue
			}
			if best == nil || (agg.Fn == "min" && compareSQLValues(v, best) < 0) || (agg.Fn == "max" && compareSQLValues(v, best) > 0) {
				best = v
			}
		}
		return best
	}
}

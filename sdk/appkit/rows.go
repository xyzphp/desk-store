package appkit

import (
	"bytes"
	"encoding/json"
	"errors"
)

// 个人数据结构化读写（account_mode: rows），合同见 docs/spec/02-backend.md 第 3.4 节。
// 目标系统为每条语句自动加上“属主 = 当前调用者”，模块不需要也不能处理 _owner_id。

// DBInfo 是 db_call("info") 的结果。
type DBInfo struct {
	Dialect       string `json:"dialect"`
	ServerVersion string `json:"server_version,omitempty"`
	AccountMode   string `json:"account_mode,omitempty"`
}

// Info 返回当前范围数据库的方言与个人数据模式；旧目标系统不支持时按 sqlite 处理。
func (d *ScopeDB) Info() (DBInfo, error) {
	raw, err := json.Marshal(dbCallPayload{Scope: d.scope, Op: "info"})
	if err != nil {
		return DBInfo{}, err
	}
	resp, err := abiDBCall(raw)
	if err != nil {
		var hostErr *HostError
		if errors.As(err, &hostErr) && hostErr.Code == CodeInvalid {
			return DBInfo{Dialect: "sqlite"}, nil
		}
		return DBInfo{}, err
	}
	var info DBInfo
	if err := json.Unmarshal(resp, &info); err != nil {
		return DBInfo{}, err
	}
	if info.Dialect == "" {
		info.Dialect = "sqlite"
	}
	return info, nil
}

// Cond 是 rows.* 的条件树节点，用 Eq、In、And 等函数构造。
type Cond struct {
	column string
	op     string
	value  any
	group  string
	items  []Cond
}

// MarshalJSON 输出合同规定的条件树格式。
func (c Cond) MarshalJSON() ([]byte, error) {
	if c.group != "" {
		items := c.items
		if items == nil {
			items = []Cond{}
		}
		return json.Marshal(map[string][]Cond{c.group: items})
	}
	leaf := map[string]any{"column": c.column, "op": c.op}
	if c.op != "is_null" && c.op != "not_null" {
		leaf["value"] = encodeRowValue(c.value)
	}
	return json.Marshal(leaf)
}

func leaf(column, op string, value any) Cond { return Cond{column: column, op: op, value: value} }

// Eq 等条件函数构造叶子节点。
func Eq(column string, value any) Cond     { return leaf(column, "=", value) }
func Ne(column string, value any) Cond     { return leaf(column, "!=", value) }
func Lt(column string, value any) Cond     { return leaf(column, "<", value) }
func Le(column string, value any) Cond     { return leaf(column, "<=", value) }
func Gt(column string, value any) Cond     { return leaf(column, ">", value) }
func Ge(column string, value any) Cond     { return leaf(column, ">=", value) }
func Prefix(column, prefix string) Cond    { return leaf(column, "prefix", prefix) }
func IsNull(column string) Cond            { return leaf(column, "is_null", nil) }
func NotNull(column string) Cond           { return leaf(column, "not_null", nil) }
func In(column string, values ...any) Cond { return leaf(column, "in", values) }

// And / Or 组合条件。
func And(items ...Cond) Cond { return Cond{group: "and", items: items} }
func Or(items ...Cond) Cond  { return Cond{group: "or", items: items} }

// Order 是排序项。
type Order struct {
	Column string `json:"column"`
	Desc   bool   `json:"desc,omitempty"`
}

// SelectOptions 是 rows.select 的参数；Columns 为空表示全部列（不含 _owner_id）。
type SelectOptions struct {
	Columns []string
	Where   *Cond
	Order   []Order
	Limit   int
	Offset  int
}

// Agg 是一项统计：Fn 为 count、sum、min、max；count 可省略 Column。
type Agg struct {
	Fn     string `json:"fn"`
	Column string `json:"column,omitempty"`
	As     string `json:"as"`
}

// AggregateOptions 是 rows.aggregate 的参数。
type AggregateOptions struct {
	Aggregates []Agg
	GroupBy    []string
	Where      *Cond
	Limit      int
}

// OnConflict 指定插入冲突时的处理：Action 为 ignore 或 update。目标系统会自动在冲突列前加上属主列。
type OnConflict struct {
	Columns []string `json:"columns"`
	Action  string   `json:"action"`
	Update  []string `json:"update,omitempty"`
}

// InsertOptions 是 rows.insert 的参数；Returning 只用于单行插入。
type InsertOptions struct {
	Columns    []string
	Values     [][]any
	OnConflict *OnConflict
	Returning  []string
}

// RowsWriteResult 是 rows.insert / update / delete 的结果。
type RowsWriteResult struct {
	RowsAffected int64          `json:"rows_affected"`
	LastInsertID int64          `json:"last_insert_id"`
	Returning    *DBQueryResult `json:"returning,omitempty"`
}

// Mine 访问当前调用者的个人数据（account 范围）。
type Mine struct {
	tx string
}

// Me 返回当前调用者的个人数据客户端。
func Me() *Mine { return &Mine{} }

// Table 选择个人库中的一张表。
func (m *Mine) Table(name string) *RowsTable { return &RowsTable{table: name, tx: m.tx} }

// Begin 在个人库上开启事务；事务内用返回值的 Table 读写。
func (m *Mine) Begin() (*MineTx, error) {
	txID, err := execDBBegin("account")
	if err != nil {
		return nil, err
	}
	return &MineTx{Mine: Mine{tx: txID}}, nil
}

// MineTx 是个人库上的事务。
type MineTx struct {
	Mine
}

func (t *MineTx) Commit() error   { return execDBEnd("account", t.tx, "commit") }
func (t *MineTx) Rollback() error { return execDBEnd("account", t.tx, "rollback") }

// RowsTable 是个人库中的一张表。
type RowsTable struct {
	table string
	tx    string
}

type rowsPayload struct {
	Scope      string         `json:"scope"`
	Op         string         `json:"op"`
	Tx         string         `json:"tx,omitempty"`
	Table      string         `json:"table"`
	Columns    []string       `json:"columns,omitempty"`
	Where      *Cond          `json:"where,omitempty"`
	Order      []Order        `json:"order,omitempty"`
	Limit      int            `json:"limit,omitempty"`
	Offset     int            `json:"offset,omitempty"`
	Aggregates []Agg          `json:"aggregates,omitempty"`
	GroupBy    []string       `json:"group_by,omitempty"`
	Values     [][]any        `json:"values,omitempty"`
	OnConflict *OnConflict    `json:"on_conflict,omitempty"`
	Returning  []string       `json:"returning,omitempty"`
	Set        map[string]any `json:"set,omitempty"`
}

func (t *RowsTable) payload(op string) rowsPayload {
	return rowsPayload{Scope: "account", Op: op, Tx: t.tx, Table: t.table}
}

// Select 按条件读取自己的行。
func (t *RowsTable) Select(opts SelectOptions) (*DBQueryResult, error) {
	p := t.payload("rows.select")
	p.Columns, p.Where, p.Order, p.Limit, p.Offset = opts.Columns, opts.Where, opts.Order, opts.Limit, opts.Offset
	return callRowsQuery(p)
}

// Aggregate 对自己的行做计数与简单统计。
func (t *RowsTable) Aggregate(opts AggregateOptions) (*DBQueryResult, error) {
	p := t.payload("rows.aggregate")
	p.Aggregates, p.GroupBy, p.Where, p.Limit = opts.Aggregates, opts.GroupBy, opts.Where, opts.Limit
	return callRowsQuery(p)
}

// Insert 插入一行或多行，属主由目标系统填写。
func (t *RowsTable) Insert(columns []string, rows ...[]any) (RowsWriteResult, error) {
	return t.InsertWith(InsertOptions{Columns: columns, Values: rows})
}

// InsertWith 插入行，可指定冲突处理与返回列。
func (t *RowsTable) InsertWith(opts InsertOptions) (RowsWriteResult, error) {
	p := t.payload("rows.insert")
	p.Columns, p.OnConflict, p.Returning = opts.Columns, opts.OnConflict, opts.Returning
	p.Values = make([][]any, len(opts.Values))
	for i, row := range opts.Values {
		p.Values[i] = encodeDBArgs(row)
	}
	return callRowsWrite(p)
}

// Update 修改符合条件的自己的行；where 为 nil 表示自己的全部行。
func (t *RowsTable) Update(set map[string]any, where *Cond) (int64, error) {
	p := t.payload("rows.update")
	p.Set = make(map[string]any, len(set))
	for column, value := range set {
		p.Set[column] = encodeRowValue(value)
	}
	p.Where = where
	res, err := callRowsWrite(p)
	return res.RowsAffected, err
}

// Delete 删除符合条件的自己的行；where 为 nil 表示自己的全部行。
func (t *RowsTable) Delete(where *Cond) (int64, error) {
	p := t.payload("rows.delete")
	p.Where = where
	res, err := callRowsWrite(p)
	return res.RowsAffected, err
}

func encodeRowValue(value any) any {
	if values, ok := value.([]any); ok {
		return encodeDBArgs(values)
	}
	encoded := encodeDBArgs([]any{value})
	return encoded[0]
}

func callRowsQuery(p rowsPayload) (*DBQueryResult, error) {
	raw, err := json.Marshal(p)
	if err != nil {
		return nil, err
	}
	resp, err := abiDBCall(raw)
	if err != nil {
		return nil, err
	}
	return decodeQueryResult(resp)
}

func callRowsWrite(p rowsPayload) (RowsWriteResult, error) {
	raw, err := json.Marshal(p)
	if err != nil {
		return RowsWriteResult{}, err
	}
	resp, err := abiDBCall(raw)
	if err != nil {
		return RowsWriteResult{}, err
	}
	dec := json.NewDecoder(bytes.NewReader(resp))
	dec.UseNumber()
	var out RowsWriteResult
	if err := dec.Decode(&out); err != nil {
		return RowsWriteResult{}, err
	}
	if out.Returning != nil {
		for r := range out.Returning.Rows {
			for c, cell := range out.Returning.Rows[r] {
				out.Returning.Rows[r][c] = normalizeDBCell(cell)
			}
		}
	}
	return out, nil
}

func decodeQueryResult(resp []byte) (*DBQueryResult, error) {
	dec := json.NewDecoder(bytes.NewReader(resp))
	dec.UseNumber()
	var out DBQueryResult
	if err := dec.Decode(&out); err != nil {
		return nil, err
	}
	for r := range out.Rows {
		for c, cell := range out.Rows[r] {
			out.Rows[r][c] = normalizeDBCell(cell)
		}
	}
	return &out, nil
}

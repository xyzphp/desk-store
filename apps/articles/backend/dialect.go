package main

import (
	"database/sql"
	"regexp"
	"strings"

	"github.com/xyzphp/desk-store/sdk/appkit"
)

// 应用数据可放在本机 SQLite、MySQL 或 PostgreSQL（清单 backend.storage.dialects）。
// 代码统一按 SQLite 写法书写 SQL 并使用 ? 占位符（目标系统按方言改写占位符），
// 只有下面几处方言差异在执行前改写：
//   - INSERT OR IGNORE：MySQL 改为 ON DUPLICATE KEY UPDATE 首列 = 首列（只忽略主键冲突），PostgreSQL 追加 ON CONFLICT DO NOTHING；
//   - ON CONFLICT(...) DO UPDATE SET c = excluded.c：PostgreSQL 原样支持，MySQL 改为 ON DUPLICATE KEY UPDATE c = VALUES(c)；
//   - 新行编号：PostgreSQL 用 RETURNING id，其余用 LastInsertId。
// 这些表除主键外没有唯一索引，MySQL 的 ON DUPLICATE KEY 与 SQLite 的冲突目标等价。

var (
	insertOrIgnoreRe = regexp.MustCompile(`(?is)^\s*INSERT\s+OR\s+IGNORE\s+INTO\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*([A-Za-z_][A-Za-z0-9_]*)`)
	onConflictRe     = regexp.MustCompile(`(?is)ON\s+CONFLICT\s*\([^)]*\)\s*DO\s+UPDATE\s+SET`)
	excludedRe       = regexp.MustCompile(`(?i)\bexcluded\.([A-Za-z_][A-Za-z0-9_]*)`)
)

// storageDialect 返回应用数据所在数据库的方言；共享库与公开库总在同一处。
func storageDialect() string {
	info, err := appkit.DB("shared").Info()
	if err != nil || info.Dialect == "" {
		return "sqlite"
	}
	return info.Dialect
}

// portableSQL 把 SQLite 写法的插入语句改写为当前方言。
func portableSQL(query string) string {
	return portableSQLFor(storageDialect(), query)
}

func portableSQLFor(dialect, query string) string {
	switch dialect {
	case "mysql":
		if m := insertOrIgnoreRe.FindStringSubmatchIndex(query); m != nil {
			first := query[m[4]:m[5]]
			head := insertOrIgnoreRe.ReplaceAllString(query[:m[1]], "INSERT INTO $1($2")
			return strings.TrimRight(head+query[m[1]:], " \t\r\n;") + " ON DUPLICATE KEY UPDATE " + first + " = " + first
		}
		if onConflictRe.MatchString(query) {
			query = onConflictRe.ReplaceAllString(query, "ON DUPLICATE KEY UPDATE")
			return excludedRe.ReplaceAllString(query, "VALUES($1)")
		}
	case "postgres":
		if m := insertOrIgnoreRe.FindStringSubmatchIndex(query); m != nil {
			head := insertOrIgnoreRe.ReplaceAllString(query[:m[1]], "INSERT INTO $1($2")
			return strings.TrimRight(head+query[m[1]:], " \t\r\n;") + " ON CONFLICT DO NOTHING"
		}
	}
	return query
}

type sqlRunner interface {
	Exec(query string, args ...any) (sql.Result, error)
	QueryRow(query string, args ...any) *sql.Row
}

// insertReturningID 执行插入并返回新行的 id 列。
func insertReturningID(db sqlRunner, query string, args ...any) (int64, error) {
	if storageDialect() == "postgres" {
		var id int64
		err := db.QueryRow(query+" RETURNING id", args...).Scan(&id)
		return id, err
	}
	res, err := db.Exec(query, args...)
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

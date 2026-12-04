package appspec

import (
	"errors"
	"fmt"
	"strings"
)

// 个人库（account_mode: rows）的表结构静态检查，合同见 docs/spec/02-backend.md 第 5.1 节。
// 这里只按迁移文本做保守检查（宁可更严格）；目标系统执行迁移后会读取实际表结构再核对一次。

// AccountOwnerColumn 是个人库每张表的属主列，由目标系统填写。
const AccountOwnerColumn = "_owner_id"

func checkAccountRowsMigrationSQL(sql string) error {
	statements, err := splitSQL(sql)
	if err != nil {
		return err
	}
	for _, statement := range statements {
		if err := checkAccountRowsStatement(statement); err != nil {
			return err
		}
	}
	return nil
}

func checkAccountRowsStatement(statement string) error {
	words := strings.Fields(strings.ToUpper(statement))
	if len(words) < 2 || words[0] != "CREATE" && words[0] != "ALTER" {
		return nil
	}
	i := 1
	if words[0] == "CREATE" && (words[i] == "TEMP" || words[i] == "TEMPORARY") {
		i++
	}
	if i >= len(words) {
		return nil
	}
	switch {
	case words[0] == "CREATE" && (words[i] == "VIEW" || words[i] == "TRIGGER"):
		return errors.New("个人库不允许 CREATE VIEW 与 CREATE TRIGGER")
	case words[0] == "CREATE" && words[i] == "TABLE":
		return checkAccountCreateTable(statement)
	case words[0] == "CREATE" && words[i] == "UNIQUE":
		return checkAccountUniqueIndex(statement)
	case words[0] == "ALTER" && words[i] == "TABLE":
		return checkAccountAlterTable(statement)
	}
	return nil
}

func checkAccountCreateTable(statement string) error {
	open := strings.IndexByte(statement, '(')
	end := strings.LastIndexByte(statement, ')')
	if open < 0 || end <= open {
		return errors.New("个人库的 CREATE TABLE 必须带列定义（不支持 CREATE TABLE ... AS SELECT）")
	}
	head := strings.Fields(statement[:open])
	if len(head) == 0 {
		return errors.New("CREATE TABLE 语法无效")
	}
	table := normalizeSQLIdent(head[len(head)-1])
	if err := checkAccountTableName(table); err != nil {
		return err
	}
	parts := splitTopLevel(statement[open+1:end], ',')
	if len(parts) == 0 {
		return fmt.Errorf("表 %s 没有列定义", table)
	}
	first := strings.Fields(parts[0])
	if len(first) < 2 || normalizeSQLIdent(first[0]) != AccountOwnerColumn {
		return fmt.Errorf("个人库表 %s 的第一列必须是 %s INTEGER NOT NULL", table, AccountOwnerColumn)
	}
	firstUpper := strings.ToUpper(parts[0])
	if !strings.HasPrefix(strings.ToUpper(first[1]), "INT") || !strings.Contains(firstUpper, "NOT NULL") {
		return fmt.Errorf("个人库表 %s 的第一列必须是 %s INTEGER NOT NULL", table, AccountOwnerColumn)
	}
	if strings.Contains(firstUpper, "PRIMARY KEY") || containsSQLWord(firstUpper, "UNIQUE") || containsSQLWord(firstUpper, "REFERENCES") {
		return fmt.Errorf("个人库表 %s 的 %s 不能单独作为主键、唯一键或外键", table, AccountOwnerColumn)
	}
	hasPrimaryKey := false
	for _, part := range parts[1:] {
		part = strings.TrimSpace(part)
		upper := strings.ToUpper(part)
		if strings.HasPrefix(upper, "CONSTRAINT ") {
			fields := strings.Fields(part)
			if len(fields) < 3 {
				return fmt.Errorf("表 %s 的约束语法无效", table)
			}
			part = strings.TrimSpace(part[strings.Index(part, fields[1])+len(fields[1]):])
			upper = strings.ToUpper(part)
		}
		switch {
		case strings.HasPrefix(upper, "PRIMARY KEY"):
			if hasPrimaryKey {
				return fmt.Errorf("表 %s 声明了多个主键", table)
			}
			hasPrimaryKey = true
			if !constraintStartsWithOwner(part) {
				return fmt.Errorf("个人库表 %s 的复合主键必须以 %s 开头", table, AccountOwnerColumn)
			}
		case strings.HasPrefix(upper, "UNIQUE"):
			if !constraintStartsWithOwner(part) {
				return fmt.Errorf("个人库表 %s 的唯一约束必须以 %s 开头", table, AccountOwnerColumn)
			}
		case strings.HasPrefix(upper, "FOREIGN KEY"):
			if !constraintStartsWithOwner(part) {
				return fmt.Errorf("个人库表 %s 的外键必须以 %s 开头", table, AccountOwnerColumn)
			}
			ref := strings.Index(upper, "REFERENCES")
			if ref < 0 || !constraintStartsWithOwner(part[ref:]) {
				return fmt.Errorf("个人库表 %s 的外键必须引用目标表的 (%s, ...)", table, AccountOwnerColumn)
			}
		case strings.HasPrefix(upper, "CHECK"):
		default:
			// 列定义：只允许单列 INTEGER PRIMARY KEY，禁止列级唯一与外键。
			fields := strings.Fields(part)
			column := ""
			if len(fields) > 0 {
				column = normalizeSQLIdent(fields[0])
			}
			if column == AccountOwnerColumn {
				return fmt.Errorf("个人库表 %s 重复定义了 %s", table, AccountOwnerColumn)
			}
			if containsSQLWord(upper, "UNIQUE") {
				return fmt.Errorf("个人库表 %s 的列 %s 不能单独唯一，唯一约束必须以 %s 开头", table, column, AccountOwnerColumn)
			}
			if containsSQLWord(upper, "REFERENCES") {
				return fmt.Errorf("个人库表 %s 的列 %s 不能使用列级外键，请用 FOREIGN KEY (%s, ...)", table, column, AccountOwnerColumn)
			}
			if strings.Contains(upper, "PRIMARY KEY") {
				if hasPrimaryKey {
					return fmt.Errorf("表 %s 声明了多个主键", table)
				}
				if len(fields) < 2 || strings.ToUpper(fields[1]) != "INTEGER" {
					return fmt.Errorf("个人库表 %s 的单列主键只能是 INTEGER PRIMARY KEY", table)
				}
				hasPrimaryKey = true
			}
		}
	}
	if !hasPrimaryKey {
		return fmt.Errorf("个人库表 %s 必须显式声明主键（以 %s 开头的复合主键，或单列 INTEGER PRIMARY KEY）", table, AccountOwnerColumn)
	}
	return nil
}

func checkAccountUniqueIndex(statement string) error {
	upper := strings.ToUpper(statement)
	on := strings.Index(upper, " ON ")
	if on < 0 {
		return errors.New("CREATE UNIQUE INDEX 语法无效")
	}
	if !constraintStartsWithOwner(statement[on:]) {
		return fmt.Errorf("个人库的唯一索引必须以 %s 开头", AccountOwnerColumn)
	}
	return nil
}

func checkAccountAlterTable(statement string) error {
	upper := strings.ToUpper(statement)
	if idx := strings.Index(upper, " RENAME TO "); idx >= 0 {
		return checkAccountTableName(normalizeSQLIdent(strings.TrimSpace(statement[idx+len(" RENAME TO "):])))
	}
	if !strings.Contains(upper, " ADD ") {
		return nil
	}
	if strings.Contains(upper, "PRIMARY KEY") || containsSQLWord(upper, "UNIQUE") || containsSQLWord(upper, "REFERENCES") {
		return errors.New("个人库新增列不能带主键、唯一或外键约束")
	}
	if strings.Contains(strings.ToLower(statement), AccountOwnerColumn) {
		return fmt.Errorf("个人库不能新增或修改 %s 列", AccountOwnerColumn)
	}
	return nil
}

func checkAccountTableName(table string) error {
	if strings.HasPrefix(table, "_app_") || strings.HasPrefix(table, "sqlite_") {
		return fmt.Errorf("表名 %s 使用了保留前缀 _app_ 或 sqlite_", table)
	}
	return nil
}

// constraintStartsWithOwner 判断片段中第一个括号内的第一列是否为 _owner_id。
func constraintStartsWithOwner(fragment string) bool {
	open := strings.IndexByte(fragment, '(')
	if open < 0 {
		return false
	}
	end := strings.IndexByte(fragment[open:], ')')
	if end < 0 {
		return false
	}
	columns := splitTopLevel(fragment[open+1:open+end], ',')
	if len(columns) == 0 {
		return false
	}
	first := strings.Fields(columns[0])
	return len(first) > 0 && normalizeSQLIdent(first[0]) == AccountOwnerColumn
}

func normalizeSQLIdent(token string) string {
	token = strings.TrimSpace(token)
	token = strings.Trim(token, "\"`[]")
	if dot := strings.LastIndexByte(token, '.'); dot >= 0 {
		token = strings.Trim(token[dot+1:], "\"`[]")
	}
	return strings.ToLower(token)
}

func containsSQLWord(upper, word string) bool {
	for _, field := range strings.FieldsFunc(upper, func(r rune) bool {
		return !(r == '_' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9')
	}) {
		if field == word {
			return true
		}
	}
	return false
}

// splitTopLevel 按分隔符拆分，忽略括号与引号内的分隔符。
func splitTopLevel(text string, sep rune) []string {
	var parts []string
	var current strings.Builder
	depth := 0
	var quote rune
	for _, char := range text {
		switch {
		case quote != 0:
			if char == quote {
				quote = 0
			}
		case char == '\'' || char == '"' || char == '`':
			quote = char
		case char == '(':
			depth++
		case char == ')':
			depth--
		case char == sep && depth == 0:
			if part := strings.TrimSpace(current.String()); part != "" {
				parts = append(parts, part)
			}
			current.Reset()
			continue
		}
		current.WriteRune(char)
	}
	if part := strings.TrimSpace(current.String()); part != "" {
		parts = append(parts, part)
	}
	return parts
}

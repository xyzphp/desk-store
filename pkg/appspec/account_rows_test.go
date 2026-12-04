package appspec

import (
	"slices"
	"strings"
	"testing"
)

func rowsManifest(storage string) string {
	return strings.Replace(mixedManifest, `"storage": {"shared": true, "public": true}`, `"storage": `+storage, 1)
}

func rowsFiles(account string) []File {
	return append(mixedFiles(), File{Path: "backend/migrations/account/0001_init.sql", Content: []byte(account)})
}

const validAccountRows = `CREATE TABLE notes (
  _owner_id INTEGER NOT NULL,
  id INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (_owner_id, id),
  UNIQUE (_owner_id, title)
);
CREATE TABLE tags (_owner_id INTEGER NOT NULL, id INTEGER PRIMARY KEY, name TEXT,
  FOREIGN KEY (_owner_id, id) REFERENCES notes (_owner_id, id));
CREATE UNIQUE INDEX tags_name ON tags (_owner_id, name);
ALTER TABLE notes ADD COLUMN body TEXT;`

func TestAccountRowsAcceptsValidSchemaAndMarks(t *testing.T) {
	m, err := ParseManifest([]byte(rowsManifest(`{"shared": true, "public": true, "account": true, "account_mode": "rows", "dialects": ["sqlite"]}`)), rowsFiles(validAccountRows))
	if err != nil {
		t.Fatalf("ParseManifest() error = %v", err)
	}
	if !m.Backend.AccountRows() {
		t.Fatal("AccountRows() = false")
	}
	marks := m.formatTwoCapabilities()
	for _, want := range []string{"storage.account", "storage.account.rows", "storage.dialects"} {
		if !slices.Contains(marks, want) {
			t.Errorf("capabilities %v missing %s", marks, want)
		}
	}
}

func TestAccountRowsRejectsInvalidSchema(t *testing.T) {
	cases := map[string]string{
		"owner not first":     `CREATE TABLE notes (id INTEGER PRIMARY KEY, _owner_id INTEGER NOT NULL);`,
		"owner nullable":      `CREATE TABLE notes (_owner_id INTEGER, id INTEGER PRIMARY KEY);`,
		"no primary key":      `CREATE TABLE notes (_owner_id INTEGER NOT NULL, id INTEGER);`,
		"pk without owner":    `CREATE TABLE notes (_owner_id INTEGER NOT NULL, id TEXT, PRIMARY KEY (id));`,
		"text single pk":      `CREATE TABLE notes (_owner_id INTEGER NOT NULL, id TEXT PRIMARY KEY);`,
		"unique without":      `CREATE TABLE notes (_owner_id INTEGER NOT NULL, id INTEGER PRIMARY KEY, title TEXT, UNIQUE (title));`,
		"column unique":       `CREATE TABLE notes (_owner_id INTEGER NOT NULL, id INTEGER PRIMARY KEY, title TEXT UNIQUE);`,
		"column references":   `CREATE TABLE notes (_owner_id INTEGER NOT NULL, id INTEGER PRIMARY KEY, parent INTEGER REFERENCES notes(id));`,
		"view":                `CREATE TABLE notes (_owner_id INTEGER NOT NULL, id INTEGER PRIMARY KEY); CREATE VIEW v AS SELECT * FROM notes;`,
		"trigger":             `CREATE TABLE notes (_owner_id INTEGER NOT NULL, id INTEGER PRIMARY KEY); CREATE TRIGGER t AFTER INSERT ON notes BEGIN SELECT 1; END;`,
		"unique index":        `CREATE TABLE notes (_owner_id INTEGER NOT NULL, id INTEGER PRIMARY KEY, title TEXT); CREATE UNIQUE INDEX i ON notes (title);`,
		"reserved table":      `CREATE TABLE _app_notes (_owner_id INTEGER NOT NULL, id INTEGER PRIMARY KEY);`,
		"alter unique column": `CREATE TABLE notes (_owner_id INTEGER NOT NULL, id INTEGER PRIMARY KEY); ALTER TABLE notes ADD COLUMN code TEXT UNIQUE;`,
	}
	manifest := rowsManifest(`{"shared": true, "public": true, "account": true, "account_mode": "rows"}`)
	for name, sql := range cases {
		if _, err := ParseManifest([]byte(manifest), rowsFiles(sql)); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	// 旧模式不检查个人库表结构。
	legacy := rowsManifest(`{"shared": true, "public": true, "account": true}`)
	if _, err := ParseManifest([]byte(legacy), rowsFiles(`CREATE TABLE notes (id INTEGER PRIMARY KEY);`)); err != nil {
		t.Fatalf("legacy account mode: %v", err)
	}
}

func TestStorageModeAndDialectDeclarations(t *testing.T) {
	cases := map[string]string{
		"files mode spelled":   `{"shared": true, "public": true, "account": true, "account_mode": "files"}`,
		"mode without account": `{"shared": true, "public": true, "account_mode": "rows"}`,
		"missing sqlite":       `{"shared": true, "public": true, "dialects": ["mysql"]}`,
		"unknown dialect":      `{"shared": true, "public": true, "dialects": ["sqlite", "oracle"]}`,
		"duplicate dialect":    `{"shared": true, "public": true, "dialects": ["sqlite", "sqlite"]}`,
	}
	for name, storage := range cases {
		if _, err := ParseManifest([]byte(rowsManifest(storage)), mixedFiles()); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestDialectMigrationsMustMatchSQLite(t *testing.T) {
	manifest := rowsManifest(`{"shared": true, "public": true, "dialects": ["sqlite", "mysql"]}`)
	mysql := []File{
		{Path: "backend/migrations-mysql/shared/0001_init.sql", Content: []byte("CREATE TABLE notes (id BIGINT AUTO_INCREMENT PRIMARY KEY, body TEXT NOT NULL);")},
		{Path: "backend/migrations-mysql/shared/0002_add-title.sql", Content: []byte("ALTER TABLE notes ADD COLUMN title VARCHAR(200) NOT NULL DEFAULT '';")},
		{Path: "backend/migrations-mysql/public/0001_init.sql", Content: []byte("CREATE TABLE published (id BIGINT PRIMARY KEY);")},
	}
	if _, err := ParseManifest([]byte(manifest), append(mixedFiles(), mysql...)); err != nil {
		t.Fatalf("matching mysql migrations: %v", err)
	}
	if _, err := ParseManifest([]byte(manifest), append(mixedFiles(), mysql[:2]...)); err == nil {
		t.Fatal("missing mysql public migration should be rejected")
	}
	undeclared := File{Path: "backend/migrations-postgres/shared/0001_init.sql", Content: []byte("CREATE TABLE notes (id BIGSERIAL PRIMARY KEY);")}
	if _, err := ParseManifest([]byte(manifest), append(append(mixedFiles(), mysql...), undeclared)); err == nil {
		t.Fatal("undeclared postgres migrations should be rejected")
	}
	digests := MigrationDigests(append(mixedFiles(), mysql...))
	if len(digests["mysql/shared"]) != 2 || len(digests["shared"]) != 2 {
		t.Fatalf("digests: %v", digests)
	}
}

func TestCompareMigrationsAllowsAccountReset(t *testing.T) {
	previous := map[string][]MigrationDigest{
		"shared":  {{ID: "0001_init", SHA256: "a"}},
		"account": {{ID: "0001_init", SHA256: "old"}, {ID: "0002_more", SHA256: "old2"}},
	}
	current := map[string][]MigrationDigest{
		"shared":  {{ID: "0001_init", SHA256: "a"}},
		"account": {{ID: "0001_rows", SHA256: "new"}},
	}
	if err := CompareMigrations(previous, current); err == nil {
		t.Fatal("account renumbering without reset should fail")
	}
	if err := CompareMigrations(previous, current, AccountMigrationKeys()...); err != nil {
		t.Fatalf("account reset: %v", err)
	}
	current["shared"] = []MigrationDigest{{ID: "0001_init", SHA256: "changed"}}
	if err := CompareMigrations(previous, current, AccountMigrationKeys()...); err == nil {
		t.Fatal("reset must not skip other scopes")
	}
}

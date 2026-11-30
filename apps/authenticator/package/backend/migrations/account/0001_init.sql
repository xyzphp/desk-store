CREATE TABLE authenticator_key (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    tag BLOB NOT NULL
);

CREATE TABLE authenticator_entries (
    id TEXT PRIMARY KEY,
    sealed BLOB NOT NULL,
    on_desktop INTEGER NOT NULL DEFAULT 0 CHECK (on_desktop IN (0, 1)),
    created_at INTEGER NOT NULL
);

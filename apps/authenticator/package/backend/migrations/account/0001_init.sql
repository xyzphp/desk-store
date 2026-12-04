CREATE TABLE authenticator_key (
    _owner_id INTEGER NOT NULL,
    id INTEGER NOT NULL CHECK (id = 1),
    tag BLOB NOT NULL,
    PRIMARY KEY (_owner_id, id)
);

CREATE TABLE authenticator_entries (
    _owner_id INTEGER NOT NULL,
    id TEXT NOT NULL,
    sealed BLOB NOT NULL,
    on_desktop INTEGER NOT NULL DEFAULT 0 CHECK (on_desktop IN (0, 1)),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (_owner_id, id)
);

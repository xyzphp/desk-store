CREATE TABLE authenticator_key (
    _owner_id BIGINT NOT NULL,
    id BIGINT NOT NULL CHECK (id = 1),
    tag VARBINARY(64) NOT NULL,
    PRIMARY KEY (_owner_id, id)
);

CREATE TABLE authenticator_entries (
    _owner_id BIGINT NOT NULL,
    id VARCHAR(32) NOT NULL,
    sealed BLOB NOT NULL,
    on_desktop SMALLINT NOT NULL DEFAULT 0 CHECK (on_desktop IN (0, 1)),
    created_at BIGINT NOT NULL,
    PRIMARY KEY (_owner_id, id)
);

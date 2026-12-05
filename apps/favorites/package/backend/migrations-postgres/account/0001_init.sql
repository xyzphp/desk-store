CREATE TABLE bookmark_nodes (
    _owner_id BIGINT NOT NULL,
    node_index INTEGER NOT NULL,
    parent_index INTEGER NOT NULL,
    kind VARCHAR(8) NOT NULL CHECK (kind IN ('folder', 'link')),
    title TEXT NOT NULL,
    url VARCHAR(2048) NOT NULL DEFAULT '',
    position INTEGER NOT NULL,
    origin VARCHAR(8) NOT NULL DEFAULT 'html' CHECK (origin IN ('html', 'manual')),
    desktop_pinned SMALLINT NOT NULL DEFAULT 0 CHECK (desktop_pinned IN (0, 1)),
    open_mode VARCHAR(16) NOT NULL DEFAULT 'tab',
    icon_data TEXT NOT NULL DEFAULT '',
    display_mode VARCHAR(16) NOT NULL DEFAULT 'card',
    show_domain SMALLINT NOT NULL DEFAULT 1 CHECK (show_domain IN (0, 1)),
    icon_size SMALLINT NOT NULL DEFAULT 0 CHECK (icon_size = 0 OR icon_size BETWEEN 16 AND 48),
    PRIMARY KEY (_owner_id, node_index)
);

CREATE INDEX bookmark_nodes_owner_parent ON bookmark_nodes (_owner_id, parent_index, position);

CREATE TABLE bookmark_imports (
    _owner_id BIGINT NOT NULL,
    id BIGINT NOT NULL CHECK (id = 1),
    digest VARCHAR(128) NOT NULL,
    source_title TEXT NOT NULL,
    folder_count INTEGER NOT NULL,
    link_count INTEGER NOT NULL,
    imported_at BIGINT NOT NULL,
    PRIMARY KEY (_owner_id, id)
);

CREATE TABLE bookmark_settings (
    _owner_id BIGINT NOT NULL,
    id BIGINT NOT NULL CHECK (id = 1),
    desktop_enabled SMALLINT NOT NULL DEFAULT 0 CHECK (desktop_enabled IN (0, 1)),
    PRIMARY KEY (_owner_id, id)
);

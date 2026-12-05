CREATE TABLE bookmark_nodes (
    _owner_id INTEGER NOT NULL,
    node_index INTEGER NOT NULL,
    parent_index INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('folder', 'link')),
    title TEXT NOT NULL,
    url TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL,
    origin TEXT NOT NULL DEFAULT 'html' CHECK (origin IN ('html', 'manual')),
    desktop_pinned INTEGER NOT NULL DEFAULT 0 CHECK (desktop_pinned IN (0, 1)),
    open_mode TEXT NOT NULL DEFAULT 'tab',
    icon_data TEXT NOT NULL DEFAULT '',
    display_mode TEXT NOT NULL DEFAULT 'card',
    show_domain INTEGER NOT NULL DEFAULT 1 CHECK (show_domain IN (0, 1)),
    icon_size INTEGER NOT NULL DEFAULT 0 CHECK (icon_size = 0 OR icon_size BETWEEN 16 AND 48),
    PRIMARY KEY (_owner_id, node_index)
);

CREATE INDEX bookmark_nodes_owner_parent ON bookmark_nodes (_owner_id, parent_index, position);

CREATE TABLE bookmark_imports (
    _owner_id INTEGER NOT NULL,
    id INTEGER NOT NULL CHECK (id = 1),
    digest TEXT NOT NULL,
    source_title TEXT NOT NULL,
    folder_count INTEGER NOT NULL,
    link_count INTEGER NOT NULL,
    imported_at INTEGER NOT NULL,
    PRIMARY KEY (_owner_id, id)
);

CREATE TABLE bookmark_settings (
    _owner_id INTEGER NOT NULL,
    id INTEGER NOT NULL CHECK (id = 1),
    desktop_enabled INTEGER NOT NULL DEFAULT 0 CHECK (desktop_enabled IN (0, 1)),
    PRIMARY KEY (_owner_id, id)
);

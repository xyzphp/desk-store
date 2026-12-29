CREATE TABLE wall_projects (
    _owner_id INTEGER NOT NULL,
    id TEXT NOT NULL,
    name TEXT NOT NULL,
    cols INTEGER NOT NULL,
    row_count INTEGER NOT NULL,
    done_count INTEGER NOT NULL,
    project_json TEXT NOT NULL,
    revision INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (_owner_id, id)
);

CREATE INDEX wall_projects_recent ON wall_projects (_owner_id, updated_at, id);

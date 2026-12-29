CREATE TABLE wall_projects (
    _owner_id BIGINT NOT NULL,
    id VARCHAR(32) NOT NULL,
    name VARCHAR(50) NOT NULL,
    cols BIGINT NOT NULL,
    row_count BIGINT NOT NULL,
    done_count BIGINT NOT NULL,
    project_json MEDIUMTEXT NOT NULL,
    revision BIGINT NOT NULL,
    updated_at BIGINT NOT NULL,
    PRIMARY KEY (_owner_id, id)
);

CREATE INDEX wall_projects_recent ON wall_projects (_owner_id, updated_at, id);

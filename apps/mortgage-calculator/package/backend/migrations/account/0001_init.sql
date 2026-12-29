CREATE TABLE mortgage_plans (
    _owner_id INTEGER NOT NULL,
    id TEXT NOT NULL,
    name TEXT NOT NULL,
    plan_json TEXT NOT NULL,
    revision INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    featured_at INTEGER NOT NULL,
    PRIMARY KEY (_owner_id, id)
);

CREATE INDEX mortgage_plans_order ON mortgage_plans (_owner_id, featured_at, created_at, id);

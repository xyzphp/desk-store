CREATE TABLE mortgage_plans (
    _owner_id BIGINT NOT NULL,
    id VARCHAR(32) NOT NULL,
    name VARCHAR(50) NOT NULL,
    plan_json MEDIUMTEXT NOT NULL,
    revision BIGINT NOT NULL,
    created_at BIGINT NOT NULL,
    featured_at BIGINT NOT NULL,
    PRIMARY KEY (_owner_id, id)
);

CREATE INDEX mortgage_plans_order ON mortgage_plans (_owner_id, featured_at, created_at, id);

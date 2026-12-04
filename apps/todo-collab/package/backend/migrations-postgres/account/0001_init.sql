CREATE TABLE IF NOT EXISTS personal_pins (
  _owner_id BIGINT NOT NULL,
  task_id BIGINT NOT NULL,
  pinned_at BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (_owner_id, task_id)
);

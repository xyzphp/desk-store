CREATE TABLE IF NOT EXISTS personal_pins (
  _owner_id INTEGER NOT NULL,
  task_id INTEGER NOT NULL,
  pinned_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (_owner_id, task_id)
);

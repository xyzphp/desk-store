ALTER TABLE tasks ADD COLUMN priority VARCHAR(16) NOT NULL DEFAULT 'normal';
CREATE INDEX tasks_priority_idx ON tasks(board_id, priority, id);

CREATE TABLE IF NOT EXISTS boards (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  created_by BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tasks (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  board_id BIGINT NOT NULL,
  title VARCHAR(700) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'open',
  created_by BIGINT NOT NULL DEFAULT 0,
  created_by_name VARCHAR(255) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL DEFAULT 0
);

CREATE INDEX tasks_board_idx ON tasks(board_id, id);

INSERT INTO boards (id, title, created_by, created_at) VALUES (1, '团队待办', 0, 0);

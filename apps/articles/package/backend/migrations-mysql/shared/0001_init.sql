CREATE TABLE IF NOT EXISTS user_article_taxonomies (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  kind VARCHAR(16) NOT NULL CHECK(kind IN ('category', 'tag')),
  name TEXT NOT NULL,
  parent_id BIGINT NOT NULL DEFAULT 0,
  revision BIGINT NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX article_taxonomy_owner_idx ON user_article_taxonomies(user_id, kind);

CREATE TABLE IF NOT EXISTS user_articles (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT NOT NULL,
  author_name TEXT NOT NULL DEFAULT (''),
  draft_json MEDIUMTEXT NOT NULL,
  published_json MEDIUMTEXT NOT NULL,
  visibility VARCHAR(16) NOT NULL DEFAULT 'private' CHECK(visibility IN ('private', 'public')),
  revision BIGINT NOT NULL DEFAULT 1,
  published_at BIGINT NOT NULL DEFAULT 0,
  trashed_at BIGINT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX article_owner_idx ON user_articles(user_id, trashed_at, updated_at);
CREATE INDEX article_public_idx ON user_articles(visibility, trashed_at, published_at);

CREATE TABLE IF NOT EXISTS user_article_files (
  article_id BIGINT NOT NULL,
  file_id BIGINT NOT NULL,
  draft_ref SMALLINT NOT NULL DEFAULT 0 CHECK(draft_ref IN (0, 1)),
  published_ref SMALLINT NOT NULL DEFAULT 0 CHECK(published_ref IN (0, 1)),
  created_at BIGINT NOT NULL,
  PRIMARY KEY(article_id, file_id),
  FOREIGN KEY (article_id) REFERENCES user_articles(id) ON DELETE CASCADE
);
CREATE INDEX article_file_reference_idx ON user_article_files(file_id);

CREATE TABLE IF NOT EXISTS user_article_public_taxonomies (
  article_id BIGINT NOT NULL,
  taxonomy_id BIGINT NOT NULL,
  PRIMARY KEY(article_id, taxonomy_id),
  FOREIGN KEY (article_id) REFERENCES user_articles(id) ON DELETE CASCADE,
  FOREIGN KEY (taxonomy_id) REFERENCES user_article_taxonomies(id)
);
CREATE INDEX article_public_taxonomy_idx ON user_article_public_taxonomies(taxonomy_id);

CREATE TABLE IF NOT EXISTS article_file_meta (
  file_id BIGINT NOT NULL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  name TEXT NOT NULL,
  media_type VARCHAR(255) NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  width BIGINT NOT NULL DEFAULT 0,
  height BIGINT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX article_file_meta_owner_idx ON article_file_meta(user_id, updated_at);

CREATE TABLE IF NOT EXISTS article_site_settings (
  id BIGINT NOT NULL PRIMARY KEY CHECK(id = 1),
  config_json MEDIUMTEXT NOT NULL,
  revision BIGINT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS article_site_files (
  site_id BIGINT NOT NULL,
  file_id BIGINT NOT NULL,
  PRIMARY KEY(site_id, file_id),
  FOREIGN KEY (site_id) REFERENCES article_site_settings(id)
);
CREATE INDEX article_site_file_reference_idx ON article_site_files(file_id);

CREATE TABLE IF NOT EXISTS article_site_quotes (
  quote_day VARCHAR(16) NOT NULL PRIMARY KEY,
  quote_text TEXT NOT NULL DEFAULT (''),
  status VARCHAR(16) NOT NULL CHECK(status IN ('pending', 'ready', 'failed')),
  source VARCHAR(16) NOT NULL CHECK(source IN ('api', 'manual')),
  revision BIGINT NOT NULL DEFAULT 1,
  fetched_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE INDEX article_quote_status_day_idx ON article_site_quotes(status, quote_day);

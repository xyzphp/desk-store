CREATE TABLE IF NOT EXISTS public_articles (
  id BIGINT NOT NULL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  published_json TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK(visibility IN ('private', 'public')),
  published_at BIGINT NOT NULL DEFAULT 0,
  cover_file_id BIGINT NOT NULL DEFAULT 0,
  cover_width BIGINT NOT NULL DEFAULT 0,
  cover_height BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS public_articles_vis_idx ON public_articles(visibility, published_at);
CREATE INDEX IF NOT EXISTS public_articles_user_idx ON public_articles(user_id, published_at);

CREATE TABLE IF NOT EXISTS public_taxonomies (
  id BIGINT NOT NULL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('category', 'tag')),
  name TEXT NOT NULL,
  parent_id BIGINT NOT NULL DEFAULT 0,
  revision BIGINT NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS public_taxonomies_parent_idx ON public_taxonomies(parent_id);

CREATE TABLE IF NOT EXISTS public_article_taxonomies (
  article_id BIGINT NOT NULL,
  taxonomy_id BIGINT NOT NULL,
  PRIMARY KEY(article_id, taxonomy_id)
);
CREATE INDEX IF NOT EXISTS public_article_tax_idx ON public_article_taxonomies(taxonomy_id);

CREATE TABLE IF NOT EXISTS public_article_files (
  article_id BIGINT NOT NULL,
  file_id BIGINT NOT NULL,
  name TEXT NOT NULL,
  media_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  width BIGINT NOT NULL DEFAULT 0,
  height BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY(article_id, file_id)
);
CREATE INDEX IF NOT EXISTS public_article_files_fid_idx ON public_article_files(file_id);

CREATE TABLE IF NOT EXISTS public_site_settings (
  id BIGINT NOT NULL PRIMARY KEY CHECK(id = 1),
  config_json TEXT NOT NULL,
  revision BIGINT NOT NULL DEFAULT 0,
  updated_at BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public_site_files (
  file_id BIGINT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  media_type TEXT NOT NULL DEFAULT 'image/png',
  width BIGINT NOT NULL DEFAULT 0,
  height BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public_site_quotes (
  quote_day TEXT NOT NULL PRIMARY KEY,
  quote_text TEXT NOT NULL
);

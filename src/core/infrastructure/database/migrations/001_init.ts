export interface Migration {
  version: number
  name: string
  sql: string
}

const migration001: Migration = {
  version: 1,
  name: 'baseline-schema',
  sql: `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);
CREATE TABLE library_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  source_kind TEXT NOT NULL CHECK(source_kind IN ('url','file')),
  source_uri TEXT NOT NULL,
  canonical_uri TEXT,
  dedupe_key TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  current_version_id TEXT REFERENCES document_versions(id)
    DEFERRABLE INITIALLY DEFERRED,
  favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1)),
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE document_versions (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  content_hash TEXT NOT NULL,
  original_path TEXT NOT NULL,
  markdown_path TEXT NOT NULL,
  parser_version TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  etag TEXT,
  last_modified TEXT,
  UNIQUE(document_id, content_hash)
);
CREATE TABLE chunks (
  id INTEGER PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
  ordinal INTEGER NOT NULL,
  heading_path TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  start_char INTEGER NOT NULL,
  end_char INTEGER NOT NULL,
  token_count INTEGER NOT NULL,
  chunker_version TEXT NOT NULL,
  UNIQUE(version_id, ordinal)
);
CREATE INDEX chunks_version_idx ON chunks(version_id);
CREATE TABLE tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE document_tags (
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY(document_id, tag_id)
);
CREATE TABLE collections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE collection_documents (
  collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  PRIMARY KEY(collection_id, document_id)
);
CREATE TABLE assets (
  hash TEXT PRIMARY KEY,
  relative_path TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL,
  byte_size INTEGER NOT NULL
);
CREATE TABLE version_assets (
  version_id TEXT NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
  asset_hash TEXT NOT NULL REFERENCES assets(hash),
  original_url TEXT NOT NULL,
  PRIMARY KEY(version_id, asset_hash, original_url)
);
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN
    ('queued','running','succeeded','partial','failed','cancelled','interrupted')),
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE job_items (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  stage TEXT NOT NULL,
  state TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  error_code TEXT,
  error_message TEXT,
  UNIQUE(job_id, item_key)
);
CREATE INDEX job_items_state_idx ON job_items(state, next_attempt_at);
CREATE TABLE embedding_profiles (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  fingerprint TEXT NOT NULL UNIQUE,
  dimensions INTEGER NOT NULL CHECK(dimensions > 0),
  metric TEXT NOT NULL CHECK(metric IN ('cosine','l2')),
  config_json TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('building','ready','failed','retired')),
  vector_table TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE chunk_embeddings (
  profile_id TEXT NOT NULL REFERENCES embedding_profiles(id) ON DELETE CASCADE,
  chunk_id INTEGER NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK(state IN ('pending','ready','failed')),
  error_message TEXT,
  PRIMARY KEY(profile_id, chunk_id)
);
CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user','assistant')),
  content TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  state TEXT NOT NULL CHECK(state IN ('streaming','completed','cancelled','failed')),
  created_at TEXT NOT NULL
);
CREATE TABLE message_citations (
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  citation_no INTEGER NOT NULL,
  document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
  version_id TEXT REFERENCES document_versions(id) ON DELETE SET NULL,
  chunk_id INTEGER REFERENCES chunks(id) ON DELETE SET NULL,
  snapshot_json TEXT NOT NULL,
  PRIMARY KEY(message_id, citation_no)
);

CREATE VIRTUAL TABLE chunk_fts USING fts5(
  title_tokens,
  heading_tokens,
  body_tokens,
  tokenize = 'unicode61'
);
`
}

export const migrations: Migration[] = [migration001]

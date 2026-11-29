-- PREPARED ONLY. Separate explicit authorization is required before application.
CREATE TABLE connect_instagram_connections (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL UNIQUE REFERENCES companies(id) ON DELETE CASCADE,
  instagram_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  token TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  expires_at TIMESTAMPTZ(3) NOT NULL,
  refreshed_at TIMESTAMPTZ(3) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE connect_instagram_replies (
  id TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL REFERENCES connect_instagram_connections(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('PENDING','ACCEPTED','FAILED','UNKNOWN')),
  meta_id TEXT,
  actor_id TEXT NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX connect_instagram_replies_connection_id_created_at_idx ON connect_instagram_replies(connection_id, created_at);

-- PREPARED ONLY. Requires separate explicit authorization before application.
-- Prerequisite: 20261129140000_connect_instagram.
CREATE TABLE connect_instagram_webhook_events (
  id TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL REFERENCES connect_instagram_connections(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  meta_id TEXT NOT NULL,
  occurred_at TIMESTAMPTZ(3) NOT NULL,
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX connect_instagram_webhook_events_connection_id_created_at_idx ON connect_instagram_webhook_events(connection_id, created_at);

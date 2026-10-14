CREATE TABLE IF NOT EXISTS runtime_assets (
    path text PRIMARY KEY,
    content bytea NOT NULL,
    sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
    byte_size bigint NOT NULL CHECK (byte_size > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);

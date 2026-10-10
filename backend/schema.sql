-- ERIP metadata model for the planned PostgreSQL/PostGIS persistence layer.
-- The current local API reads the generated filesystem catalog; apply this
-- schema only after a PostGIS service is configured and credentials are set.

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS aois (
    id text PRIMARY KEY,
    name text NOT NULL,
    geom geometry(MultiPolygon, 4326) NOT NULL,
    properties jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS datasets (
    id text PRIMARY KEY,
    title text NOT NULL,
    provider text,
    source_url text,
    source_version text,
    date_start date,
    date_end date,
    native_crs text,
    native_resolution jsonb,
    units text,
    license text,
    attribution text,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS processing_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    aoi_id text NOT NULL REFERENCES aois(id),
    method_version text NOT NULL,
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    status text NOT NULL CHECK (status IN ('running','succeeded','failed')),
    config jsonb NOT NULL DEFAULT '{}'::jsonb,
    manifest jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_summary text
);

CREATE TABLE IF NOT EXISTS layers (
    id text NOT NULL,
    run_id uuid NOT NULL REFERENCES processing_runs(id),
    aoi_id text NOT NULL REFERENCES aois(id),
    dataset_id text REFERENCES datasets(id),
    title text NOT NULL,
    domain text NOT NULL,
    asset_uri text NOT NULL,
    preview_uri text,
    crs text,
    resolution jsonb,
    units text,
    method jsonb NOT NULL DEFAULT '{}'::jsonb,
    style jsonb NOT NULL DEFAULT '{}'::jsonb,
    status text NOT NULL DEFAULT 'screening_unvalidated',
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (id, run_id)
);

CREATE TABLE IF NOT EXISTS risk_evidence (
    id bigserial PRIMARY KEY,
    layer_id text NOT NULL,
    run_id uuid NOT NULL,
    dataset_id text REFERENCES datasets(id),
    evidence_role text NOT NULL,
    weight numeric CHECK (weight IS NULL OR (weight >= 0 AND weight <= 1)),
    transform jsonb NOT NULL DEFAULT '{}'::jsonb,
    limitation text,
    FOREIGN KEY (layer_id, run_id) REFERENCES layers(id, run_id)
);

CREATE INDEX IF NOT EXISTS aois_geom_gix ON aois USING gist (geom);

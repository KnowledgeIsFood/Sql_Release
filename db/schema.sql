-- Starter schema for the Sql_Release development environment.
-- Idempotent: safe to apply repeatedly during environment setup.

CREATE TABLE IF NOT EXISTS releases (
    id          BIGSERIAL PRIMARY KEY,
    version     TEXT        NOT NULL UNIQUE,
    description TEXT        NOT NULL DEFAULT '',
    released_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed a couple of demo rows without creating duplicates on re-run.
INSERT INTO releases (version, description)
VALUES
    ('0.1.0', 'Initial development environment bootstrap'),
    ('0.2.0', 'PostgreSQL dev database provisioned')
ON CONFLICT (version) DO NOTHING;

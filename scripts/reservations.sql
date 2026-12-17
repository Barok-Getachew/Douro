-- Reservations table. Run once in the Supabase SQL editor.
CREATE TABLE IF NOT EXISTS reservations (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT        NOT NULL,
  email       TEXT        NOT NULL,
  phone       TEXT        NOT NULL,
  party_size  INTEGER     NOT NULL CHECK (party_size BETWEEN 1 AND 20),
  date        DATE        NOT NULL,
  time        TEXT        NOT NULL,
  notes       TEXT,
  status      TEXT        NOT NULL DEFAULT 'confirmed',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Only the server (service role) touches this table; no public policies on purpose.
ALTER TABLE reservations ENABLE ROW LEVEL SECURITY;

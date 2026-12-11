CREATE TABLE IF NOT EXISTS profile (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  student_name text NOT NULL DEFAULT '',
  last_route text NOT NULL DEFAULT '#/home',
  epoch bigint NOT NULL DEFAULT 0
);
INSERT INTO profile(id) VALUES(1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS attempts (
  id text PRIMARY KEY,
  payload jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS active_quizzes (
  quiz_type text PRIMARY KEY,
  revision bigint NOT NULL,
  payload jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS operations (
  id text PRIMARY KEY,
  outcome jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  access_code_hash text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS login_failures (
  ip_hash text PRIMARY KEY,
  count integer NOT NULL,
  window_start timestamptz NOT NULL
);

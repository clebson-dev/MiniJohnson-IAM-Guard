-- MJ IAM Guard — schema PostgreSQL 16
-- Executado por server/migrate.js. Todas as instruções são idempotentes.

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('ADMIN', 'SPONSOR', 'THIRD_PARTY', 'IAM_ANALYST', 'APPROVER', 'AUDITOR', 'CISO')),
  title text,
  totp_secret text,
  totp_pending_secret text,
  totp_pending_created_at timestamptz,
  totp_enabled boolean NOT NULL DEFAULT false,
  totp_enrolled_at timestamptz,
  recovery_codes jsonb,
  disabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Migração idempotente para bancos criados antes do TOTP individual.
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_pending_secret text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_pending_created_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enrolled_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_codes jsonb;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ip text,
  user_agent text,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expires_idx ON sessions (expires_at);

-- Desafios curtos entre a validação da senha e o segundo fator.
-- O cookie mj_mfa guarda apenas o token opaco; o banco guarda o hash.
CREATE TABLE IF NOT EXISTS auth_challenges (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('LOGIN', 'ENROLL')),
  attempts integer NOT NULL DEFAULT 0,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_challenges_user_idx ON auth_challenges (user_id);
CREATE INDEX IF NOT EXISTS auth_challenges_expires_idx ON auth_challenges (expires_at);

-- Links de enrolment/recuperação de autenticador gerados por um ADMIN.
-- O token em claro só existe na URL entregue ao usuário; o banco guarda o hash.
CREATE TABLE IF NOT EXISTS enrollment_tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  attempts integer NOT NULL DEFAULT 0,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  password_verified_at timestamptz,
  used_at timestamptz
);
-- Migração idempotente para bancos criados antes do fluxo de link one-time.
ALTER TABLE enrollment_tokens ADD COLUMN IF NOT EXISTS password_verified_at timestamptz;
CREATE INDEX IF NOT EXISTS enrollment_tokens_user_idx ON enrollment_tokens (user_id);
CREATE INDEX IF NOT EXISTS enrollment_tokens_expires_idx ON enrollment_tokens (expires_at);

CREATE TABLE IF NOT EXISTS vendors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  type text NOT NULL,
  contact_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES vendors(id),
  code text NOT NULL UNIQUE,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'Ativo' CHECK (status IN ('Ativo', 'Encerrado', 'Suspenso')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS systems (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  owner_id uuid REFERENCES users(id),
  criticality text NOT NULL DEFAULT 'Média' CHECK (criticality IN ('Baixa', 'Média', 'Alta', 'Crítica')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS campaigns (
  id text PRIMARY KEY,
  name text NOT NULL,
  quarter text NOT NULL,
  starts_on date NOT NULL,
  due_on date NOT NULL,
  d5_on date NOT NULL,
  d7_on date NOT NULL,
  status text NOT NULL DEFAULT 'Em andamento' CHECK (status IN ('Planejada', 'Em andamento', 'Concluída', 'Encerrada')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS identities (
  id text PRIMARY KEY,
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  vendor_id uuid REFERENCES vendors(id),
  type text NOT NULL,
  system_id uuid REFERENCES systems(id),
  permission text NOT NULL,
  previous_permission text,
  controls text,
  owner_id uuid REFERENCES users(id),
  contract_id uuid REFERENCES contracts(id),
  last_login_at timestamptz,
  mfa boolean NOT NULL DEFAULT true,
  pam_jit boolean NOT NULL DEFAULT false,
  is_nhi boolean NOT NULL DEFAULT false,
  risk text NOT NULL DEFAULT 'Médio' CHECK (risk IN ('Baixo', 'Médio', 'Alto', 'Crítico')),
  ai_recommendation text NOT NULL DEFAULT 'Manter' CHECK (ai_recommendation IN ('Manter', 'Reduzir', 'Revogar')),
  ai_reason text,
  decision text NOT NULL DEFAULT 'Pendente' CHECK (decision IN ('Pendente', 'Manter', 'Reduzir', 'Revogar')),
  decision_deadline text,
  decision_justification text,
  decision_evidence text,
  decision_by uuid REFERENCES users(id),
  decision_at timestamptz,
  status text NOT NULL DEFAULT 'Ativo' CHECK (status IN ('Ativo', 'Suspenso', 'Revogado', 'Expirado')),
  valid_from date NOT NULL DEFAULT current_date,
  valid_until date,
  campaign_id text REFERENCES campaigns(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS identities_campaign_idx ON identities (campaign_id);
CREATE INDEX IF NOT EXISTS identities_status_idx ON identities (status);
CREATE INDEX IF NOT EXISTS identities_owner_idx ON identities (owner_id);

CREATE TABLE IF NOT EXISTS requests (
  id text PRIMARY KEY,
  ticket text NOT NULL UNIQUE,
  requester_id uuid NOT NULL REFERENCES users(id),
  identity_name text NOT NULL,
  vendor_id uuid NOT NULL REFERENCES vendors(id),
  system_id uuid NOT NULL REFERENCES systems(id),
  type text NOT NULL,
  permission text NOT NULL,
  justification text NOT NULL,
  contract_end_date date NOT NULL,
  owner_id uuid NOT NULL REFERENCES users(id),
  privileged boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'Pendente' CHECK (status IN ('Pendente', 'Aprovada', 'Rejeitada', 'Provisionada', 'Cancelada')),
  provisioned_identity_id text REFERENCES identities(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS requests_status_idx ON requests (status);

CREATE TABLE IF NOT EXISTS approvals (
  id bigserial PRIMARY KEY,
  request_id text NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  approver_id uuid NOT NULL REFERENCES users(id),
  stage text NOT NULL CHECK (stage IN ('OWNER', 'CISO')),
  decision text NOT NULL CHECK (decision IN ('Aprovado', 'Rejeitado')),
  justification text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS approvals_request_idx ON approvals (request_id);

CREATE TABLE IF NOT EXISTS abac_evaluations (
  id bigserial PRIMARY KEY,
  identity_id text REFERENCES identities(id) ON DELETE SET NULL,
  actor_id uuid REFERENCES users(id),
  attributes jsonb NOT NULL,
  decision text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Trilha append-only com encadeamento de hash (hash chain).
-- UPDATE/DELETE são bloqueados por trigger; a exportação WORM é feita fora do banco.
CREATE TABLE IF NOT EXISTS audit_log (
  id bigserial PRIMARY KEY,
  event_time timestamptz NOT NULL DEFAULT now(),
  event_type text NOT NULL,
  identity_id text,
  identity_label text,
  actor_id uuid,
  actor_label text NOT NULL,
  action text NOT NULL,
  justification text,
  evidence text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  prev_hash text,
  hash text NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_log_time_idx ON audit_log (event_time DESC);
CREATE INDEX IF NOT EXISTS audit_log_identity_idx ON audit_log (identity_id);

CREATE OR REPLACE FUNCTION audit_log_append_only()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log é append-only: UPDATE e DELETE são proibidos';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_no_update ON audit_log;
CREATE TRIGGER audit_log_no_update
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();

-- Metadados de execução (jobs, versão do seed).
CREATE TABLE IF NOT EXISTS app_meta (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Marca da plataforma (linha única). O ADMIN altera nome, logo e cores pela SPA.
-- O logo é guardado como data URL no banco para sobreviver a rebuilds do container.
CREATE TABLE IF NOT EXISTS tenant_brand (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  display_name text NOT NULL,
  logo_data_url text,
  primary_color text NOT NULL,
  secondary_color text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL
);

INSERT INTO tenant_brand (id, display_name, logo_data_url, primary_color, secondary_color)
VALUES (1, 'MJ IAM Guard', NULL, '#D71600', '#5C5C5C')
ON CONFLICT (id) DO NOTHING;

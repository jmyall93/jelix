CREATE TABLE oidc_flows (
  state_hash TEXT PRIMARY KEY,
  browser_hash TEXT NOT NULL,
  nonce TEXT NOT NULL,
  pkce_verifier TEXT NOT NULL,
  product TEXT NOT NULL,
  product_challenge TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_oidc_flows_expiry ON oidc_flows(expires_at);
CREATE TABLE identity_sessions (
  session_hash TEXT PRIMARY KEY,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_identity_sessions_expiry ON identity_sessions(expires_at);
CREATE TABLE product_launch_codes (
  code_hash TEXT PRIMARY KEY,
  product TEXT NOT NULL,
  challenge TEXT NOT NULL,
  session_hash TEXT NOT NULL,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  company_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_product_launch_codes_expiry ON product_launch_codes(expires_at);

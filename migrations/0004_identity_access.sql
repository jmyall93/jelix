CREATE TABLE IF NOT EXISTS identity_entitlements (
 id TEXT PRIMARY KEY,
 organization_id TEXT NOT NULL,
 product TEXT NOT NULL CHECK(product IN ('pulse','jworks','trace')),
 native_company_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('active','suspended')),
 ends_at INTEGER,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 UNIQUE(product,native_company_id)
);
CREATE TABLE IF NOT EXISTS identity_product_links (
 id TEXT PRIMARY KEY,
 entitlement_id TEXT NOT NULL REFERENCES identity_entitlements(id),
 issuer TEXT NOT NULL,
 subject TEXT NOT NULL,
 native_user_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('active','suspended')),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 UNIQUE(entitlement_id,issuer,subject),
 UNIQUE(entitlement_id,native_user_id)
);
CREATE INDEX IF NOT EXISTS identity_product_lookup ON identity_product_links(issuer,subject,state);
CREATE TABLE IF NOT EXISTS identity_access_audit (
 id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL,
 entitlement_id TEXT NOT NULL, link_id TEXT, created_at INTEGER NOT NULL
);

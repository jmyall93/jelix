CREATE TABLE IF NOT EXISTS hq_organizations (
 id TEXT PRIMARY KEY,
 company_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
 name TEXT NOT NULL,
 created_by TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS hq_organization_products (
 organization_id TEXT NOT NULL REFERENCES hq_organizations(id),
 product TEXT NOT NULL CHECK(product IN ('pulse','jworks','trace')),
 native_company_id TEXT,
 pending_code TEXT,
 updated_by TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (organization_id,product),
 UNIQUE (product,native_company_id),
 UNIQUE (product,pending_code),
 CHECK ((native_company_id IS NULL AND pending_code IS NOT NULL)
     OR (native_company_id IS NOT NULL AND pending_code IS NULL))
);

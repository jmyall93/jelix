CREATE TABLE IF NOT EXISTS owner_account (
 id INTEGER PRIMARY KEY CHECK(id=1),
 email TEXT NOT NULL,
 setup_hash TEXT,
 setup_expires INTEGER,
 password_salt TEXT,
 password_hash TEXT,
 session_key TEXT
);

-- Initial schema for the family shopping list.
-- All timestamps are Unix epoch milliseconds.

CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  google_sub  TEXT NOT NULL UNIQUE,      -- Google's stable account id
  email       TEXT NOT NULL,
  google_name TEXT,                      -- default display name when joining a family
  created_at  INTEGER NOT NULL
);

-- Login sessions. Only a SHA-256 hash of the cookie token is stored.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- One family = one shopping list. `version` goes up on every change,
-- so phones can cheaply ask "has anything changed?".
CREATE TABLE families (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  version    INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- A person's name and color are per family.
-- Leaving or being removed sets left_at; the row is kept so items they added
-- can still show their (grey) initial.
-- The admin is the current member with the earliest joined_at.
CREATE TABLE memberships (
  family_id    TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  color        TEXT NOT NULL
               CHECK (color IN ('orange','blue','teal','purple','pink','green','amber','slate')),
  joined_at    INTEGER NOT NULL,
  left_at      INTEGER,
  PRIMARY KEY (family_id, user_id)
);
-- One family per person.
CREATE UNIQUE INDEX memberships_one_family_per_user
  ON memberships(user_id) WHERE left_at IS NULL;
-- No two current members of a family share a color.
CREATE UNIQUE INDEX memberships_unique_color
  ON memberships(family_id, color) WHERE left_at IS NULL;

-- Item ids are created on the phone, so undo can put back the exact same item.
CREATE TABLE items (
  id         TEXT PRIMARY KEY,
  family_id  TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,  -- 1 = in the cart
  added_by   TEXT NOT NULL REFERENCES users(id),
  updated_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX items_family ON items(family_id);

-- At most one invite link per family. Revoking deletes the row.
CREATE TABLE invites (
  token      TEXT PRIMARY KEY,
  family_id  TEXT NOT NULL UNIQUE REFERENCES families(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

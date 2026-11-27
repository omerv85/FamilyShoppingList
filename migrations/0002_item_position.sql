-- Manual ordering of items. Lower position = higher in the list.
-- Fractional values let an item be moved between two others without renumbering.
ALTER TABLE items ADD COLUMN position REAL NOT NULL DEFAULT 0;

-- Keep today's order (newest first) for existing items.
UPDATE items SET position = -created_at;

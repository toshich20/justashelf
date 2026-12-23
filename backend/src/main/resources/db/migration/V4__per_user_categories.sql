-- Per-user independent categories: each user owns their own copy of categories

ALTER TABLE categories
    ADD COLUMN owner_id BIGINT REFERENCES users(id) ON DELETE CASCADE;

-- Drop global unique constraint on slug
ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_slug_key;

-- Allow cascading delete of items when a user (and their categories) is deleted;
-- manual deletion of non-empty categories is still blocked in CategoryService.
ALTER TABLE items DROP CONSTRAINT IF EXISTS items_category_id_fkey;
ALTER TABLE items
    ADD CONSTRAINT items_category_id_fkey
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE;

DO $$
DECLARE
    first_user_id BIGINT;
    other_user RECORD;
BEGIN
    SELECT id INTO first_user_id FROM users ORDER BY id ASC LIMIT 1;

    IF first_user_id IS NULL THEN
        -- Fresh DB with no users yet: default categories will be seeded per user on registration
        DELETE FROM categories WHERE owner_id IS NULL;
    ELSE
        -- First user keeps existing category rows (preserving all existing item.category_id references)
        UPDATE categories
        SET owner_id = first_user_id,
            created_by = COALESCE(created_by, first_user_id)
        WHERE owner_id IS NULL;

        -- Every other existing user gets their own independent copy of the default categories
        FOR other_user IN SELECT id FROM users WHERE id <> first_user_id ORDER BY id ASC LOOP
            INSERT INTO categories (slug, name, icon, accent_color, description, field_schema, is_system, created_by, owner_id)
            SELECT c.slug, c.name, c.icon, c.accent_color, c.description, c.field_schema, FALSE, other_user.id, other_user.id
            FROM categories c
            WHERE c.owner_id = first_user_id
            ORDER BY c.id ASC;

            -- Remap any items owned by other_user to point to their own copied categories
            UPDATE items i
            SET category_id = my_cat.id
            FROM categories orig_cat
            JOIN categories my_cat
              ON my_cat.owner_id = other_user.id
             AND LOWER(my_cat.slug) = LOWER(orig_cat.slug)
            WHERE i.owner_id = other_user.id
              AND i.category_id = orig_cat.id
              AND orig_cat.owner_id <> other_user.id;
        END LOOP;
    END IF;
END $$;

ALTER TABLE categories ALTER COLUMN owner_id SET NOT NULL;

CREATE UNIQUE INDEX uq_categories_owner_slug ON categories (owner_id, LOWER(slug));
CREATE INDEX idx_categories_owner_id ON categories (owner_id);

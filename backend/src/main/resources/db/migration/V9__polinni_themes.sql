ALTER TABLE users
    DROP CONSTRAINT IF EXISTS chk_users_theme;

UPDATE users
SET theme = 'polinni_dark'
WHERE theme = 'modern';

ALTER TABLE users
    ADD CONSTRAINT chk_users_theme CHECK (theme IN ('tui', 'polinni_dark', 'polinni_light'));

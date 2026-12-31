ALTER TABLE users
    ADD COLUMN theme VARCHAR(32) NOT NULL DEFAULT 'tui';

ALTER TABLE users
    ADD CONSTRAINT chk_users_theme CHECK (theme IN ('tui', 'modern'));

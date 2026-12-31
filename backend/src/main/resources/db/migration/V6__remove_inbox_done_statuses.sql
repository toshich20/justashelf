-- Remove INBOX and DONE item statuses; only SAVED and ARCHIVED remain.
UPDATE items SET status = 'SAVED' WHERE status = 'INBOX';
UPDATE items SET status = 'ARCHIVED' WHERE status = 'DONE';
UPDATE items SET status = 'SAVED' WHERE status NOT IN ('SAVED', 'ARCHIVED');

ALTER TABLE items
    ADD CONSTRAINT chk_items_status CHECK (status IN ('SAVED', 'ARCHIVED'));

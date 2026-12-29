ALTER TABLE ops_participants ADD COLUMN approval_mode ENUM('admin','commerce') NOT NULL DEFAULT 'admin';
UPDATE ops_participants SET approval_mode='commerce' WHERE legacy_attendee_id IS NOT NULL;

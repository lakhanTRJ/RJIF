ALTER TABLE provider_meetings ADD COLUMN rating TINYINT UNSIGNED NULL, ADD CONSTRAINT chk_provider_meeting_rating CHECK (rating IS NULL OR rating BETWEEN 1 AND 5);

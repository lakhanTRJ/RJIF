CREATE TABLE participant_pass_labels (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 legacy_attendee_id BIGINT UNSIGNED NULL UNIQUE,
 participant_id BIGINT UNSIGNED NULL UNIQUE,
 label VARCHAR(40) NOT NULL,
 updated_by BIGINT UNSIGNED NULL,
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 FOREIGN KEY (legacy_attendee_id) REFERENCES order_attendees(id) ON DELETE CASCADE,
 FOREIGN KEY (participant_id) REFERENCES ops_participants(id) ON DELETE CASCADE,
 FOREIGN KEY (updated_by) REFERENCES admin_users(id) ON DELETE SET NULL,
 CONSTRAINT chk_pass_label_target CHECK ((legacy_attendee_id IS NULL) <> (participant_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

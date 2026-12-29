CREATE TABLE ops_staff_photos (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 staff_user_id BIGINT UNSIGNED NOT NULL,
 storage_key VARCHAR(100) NOT NULL UNIQUE,
 mime_type VARCHAR(100) NOT NULL,
 content_hash CHAR(64) NOT NULL,
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_ops_staff_photo (event_id,staff_user_id),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id),
 FOREIGN KEY (staff_user_id) REFERENCES admin_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_feedback_grants (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 public_id CHAR(36) NOT NULL UNIQUE,
 meeting_id BIGINT UNSIGNED NOT NULL,
 token_hash CHAR(64) NOT NULL UNIQUE,
 created_by BIGINT UNSIGNED NOT NULL,
 expires_at DATETIME(3) NOT NULL,
 consumed_at DATETIME(3) NULL,
 revoked_at DATETIME(3) NULL,
 FOREIGN KEY (meeting_id) REFERENCES ops_meetings(id),
 FOREIGN KEY (created_by) REFERENCES admin_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_delegate_feedback (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 meeting_id BIGINT UNSIGNED NOT NULL,
 grant_id BIGINT UNSIGNED NULL UNIQUE,
 recorded_by BIGINT UNSIGNED NULL,
 rating TINYINT UNSIGNED NOT NULL,
 comments TEXT NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (meeting_id) REFERENCES ops_meetings(id),
 FOREIGN KEY (grant_id) REFERENCES ops_feedback_grants(id),
 FOREIGN KEY (recorded_by) REFERENCES admin_users(id),
 CONSTRAINT chk_ops_delegate_rating CHECK (rating BETWEEN 1 AND 5)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

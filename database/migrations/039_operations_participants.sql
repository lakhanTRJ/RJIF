CREATE TABLE ops_participants (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 public_id CHAR(36) NOT NULL UNIQUE,
 event_id BIGINT UNSIGNED NOT NULL,
 category ENUM('delegate','provider_representative') NOT NULL DEFAULT 'delegate',
 legacy_attendee_id BIGINT UNSIGNED NULL,
 registration_type VARCHAR(50) NOT NULL DEFAULT 'manual',
 approval_status ENUM('pending','approved','revoked') NOT NULL DEFAULT 'pending',
 full_name VARCHAR(255) NOT NULL,
 designation VARCHAR(255) NOT NULL DEFAULT '',
 company VARCHAR(255) NOT NULL DEFAULT '',
 email VARCHAR(255) NOT NULL DEFAULT '',
 mobile VARCHAR(40) NOT NULL DEFAULT '',
 whatsapp VARCHAR(40) NOT NULL DEFAULT '',
 city VARCHAR(120) NOT NULL DEFAULT '',
 state VARCHAR(120) NOT NULL DEFAULT '',
 country VARCHAR(120) NOT NULL DEFAULT '',
 business_category VARCHAR(120) NOT NULL DEFAULT '',
 service_interests JSON NULL,
 product_interests JSON NULL,
 photo_asset_id BIGINT UNSIGNED NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_ops_attendee_edition (event_id,legacy_attendee_id),
 UNIQUE KEY uq_ops_participant_event (id,event_id),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id),
 FOREIGN KEY (legacy_attendee_id) REFERENCES order_attendees(id),
 INDEX idx_ops_participant_event_category (event_id,category,approval_status),
 INDEX idx_ops_participant_event_name (event_id,full_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_rm_assignments (
 participant_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 manager_user_id BIGINT UNSIGNED NOT NULL,
 assigned_by BIGINT UNSIGNED NOT NULL,
 assigned_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (participant_id,event_id) REFERENCES ops_participants(id,event_id),
 FOREIGN KEY (manager_user_id) REFERENCES admin_users(id),
 FOREIGN KEY (assigned_by) REFERENCES admin_users(id),
 INDEX idx_ops_manager_assignments (event_id,manager_user_id,participant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_assignment_history (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 participant_id BIGINT UNSIGNED NOT NULL,
 previous_manager_id BIGINT UNSIGNED NULL,
 manager_user_id BIGINT UNSIGNED NULL,
 assigned_by BIGINT UNSIGNED NOT NULL,
 reason VARCHAR(1000) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (participant_id) REFERENCES ops_participants(id),
 FOREIGN KEY (assigned_by) REFERENCES admin_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_participant_notes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 participant_id BIGINT UNSIGNED NOT NULL,
 author_id BIGINT UNSIGNED NOT NULL,
 body TEXT NOT NULL,
 follow_up_at DATETIME(3) NULL,
 status ENUM('open','completed') NOT NULL DEFAULT 'open',
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (participant_id) REFERENCES ops_participants(id),
 FOREIGN KEY (author_id) REFERENCES admin_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_assets (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 participant_id BIGINT UNSIGNED NOT NULL,
 uploaded_by BIGINT UNSIGNED NOT NULL,
 storage_key VARCHAR(100) NOT NULL UNIQUE,
 mime_type VARCHAR(100) NOT NULL,
 byte_size INT UNSIGNED NOT NULL,
 content_hash CHAR(64) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (participant_id) REFERENCES ops_participants(id),
 FOREIGN KEY (uploaded_by) REFERENCES admin_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE ops_participants ADD CONSTRAINT fk_ops_participant_photo FOREIGN KEY (photo_asset_id) REFERENCES ops_assets(id);

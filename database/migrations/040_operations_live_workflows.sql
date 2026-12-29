CREATE TABLE ops_provider_organisations (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 public_id CHAR(36) NOT NULL UNIQUE,
 name VARCHAR(255) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_provider_profiles (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 organisation_id BIGINT UNSIGNED NOT NULL,
 details JSON NOT NULL,
 approval_status ENUM('draft','pending','approved','rejected') NOT NULL DEFAULT 'draft',
 approved_by BIGINT UNSIGNED NULL,
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_ops_provider_profile (event_id,organisation_id),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id),
 FOREIGN KEY (organisation_id) REFERENCES ops_provider_organisations(id),
 FOREIGN KEY (approved_by) REFERENCES admin_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_booth_allocations (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 organisation_id BIGINT UNSIGNED NOT NULL,
 booth_code VARCHAR(40) NOT NULL,
 legacy_booking_id BIGINT UNSIGNED NULL,
 capacity SMALLINT UNSIGNED NULL,
 is_active TINYINT NOT NULL DEFAULT 1,
 UNIQUE KEY uq_ops_edition_booth (event_id,booth_code),
 UNIQUE KEY uq_ops_allocation_event (id,event_id),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id),
 FOREIGN KEY (organisation_id) REFERENCES ops_provider_organisations(id),
 CONSTRAINT chk_ops_booth_capacity CHECK (capacity IS NULL OR capacity>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_operator_memberships (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 organisation_id BIGINT UNSIGNED NOT NULL,
 allocation_id BIGINT UNSIGNED NOT NULL,
 account_id BIGINT UNSIGNED NOT NULL,
 capacity SMALLINT UNSIGNED NULL DEFAULT 1,
 is_active TINYINT NOT NULL DEFAULT 1,
 UNIQUE KEY uq_ops_operator_membership (event_id,account_id,allocation_id),
 FOREIGN KEY (allocation_id,event_id) REFERENCES ops_booth_allocations(id,event_id),
 FOREIGN KEY (organisation_id) REFERENCES ops_provider_organisations(id),
 FOREIGN KEY (account_id) REFERENCES provider_accounts(id),
 CONSTRAINT chk_ops_operator_capacity CHECK (capacity IS NULL OR capacity>0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_representatives (
 participant_id BIGINT UNSIGNED PRIMARY KEY,
 organisation_id BIGINT UNSIGNED NOT NULL,
 FOREIGN KEY (participant_id) REFERENCES ops_participants(id),
 FOREIGN KEY (organisation_id) REFERENCES ops_provider_organisations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_passes (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 participant_id BIGINT UNSIGNED NOT NULL,
 event_id BIGINT UNSIGNED NOT NULL,
 pass_number VARCHAR(100) NOT NULL UNIQUE,
 credential_hash CHAR(64) NOT NULL UNIQUE,
 legacy_pass_id BIGINT UNSIGNED NULL UNIQUE,
 status ENUM('active','revoked','cancelled') NOT NULL DEFAULT 'active',
 replaces_id BIGINT UNSIGNED NULL,
 issued_by BIGINT UNSIGNED NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (participant_id,event_id) REFERENCES ops_participants(id,event_id),
 FOREIGN KEY (legacy_pass_id) REFERENCES digital_passes(id),
 FOREIGN KEY (replaces_id) REFERENCES ops_passes(id),
 FOREIGN KEY (issued_by) REFERENCES admin_users(id),
 INDEX idx_ops_participant_pass (participant_id,status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_presence (
 participant_id BIGINT UNSIGNED PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 is_inside TINYINT NOT NULL DEFAULT 0,
 last_movement_at DATETIME(3) NULL,
 FOREIGN KEY (participant_id,event_id) REFERENCES ops_participants(id,event_id),
 INDEX idx_ops_presence_event (event_id,is_inside)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_attendance_movements (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 participant_id BIGINT UNSIGNED NOT NULL,
 event_id BIGINT UNSIGNED NOT NULL,
 direction ENUM('in','out') NOT NULL,
 source ENUM('gate','booth','admin_correction','legacy_import') NOT NULL,
 event_date DATE NOT NULL,
 occurred_at DATETIME(3) NOT NULL,
 gate_id BIGINT UNSIGNED NULL,
 admin_user_id BIGINT UNSIGNED NULL,
 operator_membership_id BIGINT UNSIGNED NULL,
 correction_of BIGINT UNSIGNED NULL,
 reason VARCHAR(1000) NULL,
 FOREIGN KEY (participant_id,event_id) REFERENCES ops_participants(id,event_id),
 FOREIGN KEY (gate_id) REFERENCES ops_gates(id),
 FOREIGN KEY (admin_user_id) REFERENCES admin_users(id),
 FOREIGN KEY (operator_membership_id) REFERENCES ops_operator_memberships(id),
 FOREIGN KEY (correction_of) REFERENCES ops_attendance_movements(id),
 INDEX idx_ops_attendance_event (event_id,event_date,occurred_at),
 INDEX idx_ops_attendance_participant (participant_id,occurred_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_meetings (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 participant_id BIGINT UNSIGNED NOT NULL,
 organisation_id BIGINT UNSIGNED NOT NULL,
 allocation_id BIGINT UNSIGNED NOT NULL,
 operator_membership_id BIGINT UNSIGNED NOT NULL,
 station VARCHAR(80) NULL,
 status ENUM('in_progress','completed','cancelled') NOT NULL DEFAULT 'in_progress',
 started_at DATETIME(3) NOT NULL,
 ended_at DATETIME(3) NULL,
 duration_seconds INT UNSIGNED NULL,
 outcome VARCHAR(100) NULL,
 interest_level VARCHAR(50) NULL,
 rating TINYINT UNSIGNED NULL,
 products_discussed TEXT NULL,
 notes TEXT NULL,
 follow_up TEXT NULL,
 follow_up_contact VARCHAR(500) NULL,
 FOREIGN KEY (participant_id,event_id) REFERENCES ops_participants(id,event_id),
 FOREIGN KEY (organisation_id) REFERENCES ops_provider_organisations(id),
 FOREIGN KEY (allocation_id,event_id) REFERENCES ops_booth_allocations(id,event_id),
 FOREIGN KEY (operator_membership_id) REFERENCES ops_operator_memberships(id),
 CONSTRAINT chk_ops_meeting_rating CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
 INDEX idx_ops_delegate_meetings (participant_id,status),
 INDEX idx_ops_booth_meetings (allocation_id,status),
 INDEX idx_ops_operator_meetings (operator_membership_id,status),
 INDEX idx_ops_event_meetings (event_id,status,started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_meeting_history (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 meeting_id BIGINT UNSIGNED NOT NULL,
 action VARCHAR(80) NOT NULL,
 admin_user_id BIGINT UNSIGNED NULL,
 operator_membership_id BIGINT UNSIGNED NULL,
 reason VARCHAR(1000) NULL,
 details JSON NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (meeting_id) REFERENCES ops_meetings(id),
 FOREIGN KEY (admin_user_id) REFERENCES admin_users(id),
 FOREIGN KEY (operator_membership_id) REFERENCES ops_operator_memberships(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

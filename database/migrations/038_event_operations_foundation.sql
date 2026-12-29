ALTER TABLE admin_users MODIFY role ENUM('event_staff','editor','administrator','article_publisher','relationship_manager') NOT NULL DEFAULT 'editor';
CREATE TABLE ops_event_editions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 public_id CHAR(36) NOT NULL UNIQUE,
 forum ENUM('india','south') NOT NULL,
 edition_key VARCHAR(80) NOT NULL,
 name VARCHAR(255) NOT NULL,
 starts_at DATETIME(3) NOT NULL,
 ends_at DATETIME(3) NOT NULL,
 timezone VARCHAR(100) NOT NULL DEFAULT 'Asia/Kolkata',
 venue VARCHAR(500) NOT NULL,
 status ENUM('draft','open','closed') NOT NULL DEFAULT 'draft',
 ops_enabled TINYINT NOT NULL DEFAULT 0,
 branding JSON NULL,
 created_by BIGINT UNSIGNED NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_ops_forum_edition (forum,edition_key),
 FOREIGN KEY (created_by) REFERENCES admin_users(id),
 CONSTRAINT chk_ops_edition_times CHECK (ends_at>starts_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_event_days (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 local_date DATE NOT NULL,
 opens_at DATETIME(3) NOT NULL,
 closes_at DATETIME(3) NOT NULL,
 UNIQUE KEY uq_ops_event_day (event_id,local_date),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id),
 CONSTRAINT chk_ops_day_times CHECK (closes_at>opens_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_gates (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 name VARCHAR(100) NOT NULL,
 is_active TINYINT NOT NULL DEFAULT 1,
 UNIQUE KEY uq_ops_event_gate (event_id,name),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_staff_memberships (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 admin_user_id BIGINT UNSIGNED NOT NULL,
 gate_id BIGINT UNSIGNED NULL,
 can_edit_delegates TINYINT NOT NULL DEFAULT 0,
 is_active TINYINT NOT NULL DEFAULT 1,
 profile JSON NULL,
 UNIQUE KEY uq_ops_event_staff (event_id,admin_user_id),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id),
 FOREIGN KEY (admin_user_id) REFERENCES admin_users(id),
 FOREIGN KEY (gate_id) REFERENCES ops_gates(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_audit_log (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NULL,
 admin_user_id BIGINT UNSIGNED NULL,
 provider_account_id BIGINT UNSIGNED NULL,
 action VARCHAR(100) NOT NULL,
 entity_type VARCHAR(100) NOT NULL,
 entity_id VARCHAR(100) NOT NULL,
 reason VARCHAR(1000) NULL,
 details JSON NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id),
 FOREIGN KEY (admin_user_id) REFERENCES admin_users(id),
 FOREIGN KEY (provider_account_id) REFERENCES provider_accounts(id),
 INDEX idx_ops_audit_event (event_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_request_results (
 event_id BIGINT UNSIGNED NOT NULL,
 actor_key VARCHAR(100) NOT NULL,
 operation VARCHAR(80) NOT NULL,
 request_key CHAR(36) NOT NULL,
 payload_hash CHAR(64) NOT NULL,
 response JSON NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (event_id,actor_key,operation,request_key),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ops_account_grants (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 public_id CHAR(36) NOT NULL UNIQUE,
 event_id BIGINT UNSIGNED NOT NULL,
 staff_user_id BIGINT UNSIGNED NULL,
 provider_account_id BIGINT UNSIGNED NULL,
 auth_version INT NOT NULL,
 purpose ENUM('activation','reset') NOT NULL,
 token_hash CHAR(64) NOT NULL UNIQUE,
 expires_at DATETIME(3) NOT NULL,
 consumed_at DATETIME(3) NULL,
 initiated_by BIGINT UNSIGNED NULL,
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id),
 FOREIGN KEY (staff_user_id) REFERENCES admin_users(id),
 FOREIGN KEY (provider_account_id) REFERENCES provider_accounts(id),
 FOREIGN KEY (initiated_by) REFERENCES admin_users(id),
 CONSTRAINT chk_ops_account_grant_actor CHECK ((staff_user_id IS NULL) <> (provider_account_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_notification_jobs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 public_id CHAR(36) NOT NULL UNIQUE,
 event_id BIGINT UNSIGNED NOT NULL,
 kind ENUM('account_access','pass_issued','assignment','announcement','meeting_follow_up') NOT NULL,
 channel ENUM('email','whatsapp') NOT NULL,
 recipient VARCHAR(255) NOT NULL,
 payload JSON NOT NULL,
 status ENUM('pending','processing','sent','accepted','failed') NOT NULL DEFAULT 'pending',
 attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
 next_attempt_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 claimed_at DATETIME(3) NULL,
 last_error_code VARCHAR(80) NULL,
 provider_reference VARCHAR(150) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id),
 INDEX idx_ops_notification_ready (status,next_attempt_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE ops_notification_attempts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 job_id BIGINT UNSIGNED NOT NULL,
 result VARCHAR(40) NOT NULL,
 error_code VARCHAR(80) NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (job_id) REFERENCES ops_notification_jobs(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

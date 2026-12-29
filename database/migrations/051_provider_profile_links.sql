CREATE TABLE ops_provider_profile_links (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 public_id CHAR(36) NOT NULL UNIQUE,
 event_id BIGINT UNSIGNED NOT NULL,
 organisation_id BIGINT UNSIGNED NOT NULL,
 token_hash CHAR(64) NOT NULL UNIQUE,
 created_by BIGINT UNSIGNED NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 expires_at DATETIME(3) NOT NULL,
 submitted_at DATETIME(3) NULL,
 revoked_at DATETIME(3) NULL,
 FOREIGN KEY (event_id,organisation_id) REFERENCES ops_provider_profiles(event_id,organisation_id),
 FOREIGN KEY (created_by) REFERENCES admin_users(id),
 INDEX idx_ops_provider_links (event_id,organisation_id,expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

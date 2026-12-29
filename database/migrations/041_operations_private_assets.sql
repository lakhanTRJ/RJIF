ALTER TABLE ops_provider_profiles ADD COLUMN approved_details JSON NULL;
UPDATE ops_provider_profiles SET approved_details=details WHERE approval_status='approved';
CREATE TABLE ops_provider_assets (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 organisation_id BIGINT UNSIGNED NOT NULL,
 kind ENUM('logo','catalogue','brochure','product_photo','company_photo','promotional_material') NOT NULL,
 storage_key VARCHAR(100) NOT NULL UNIQUE,
 original_name VARCHAR(255) NOT NULL,
 mime_type VARCHAR(100) NOT NULL,
 byte_size INT UNSIGNED NOT NULL,
 content_hash CHAR(64) NOT NULL,
 uploaded_by_admin BIGINT UNSIGNED NULL,
 uploaded_by_provider BIGINT UNSIGNED NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id),
 FOREIGN KEY (organisation_id) REFERENCES ops_provider_organisations(id),
 FOREIGN KEY (uploaded_by_admin) REFERENCES admin_users(id),
 FOREIGN KEY (uploaded_by_provider) REFERENCES provider_accounts(id),
 INDEX idx_ops_provider_asset (event_id,organisation_id,kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

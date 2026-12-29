ALTER TABLE ops_provider_assets ADD COLUMN is_approved TINYINT NOT NULL DEFAULT 0, ADD COLUMN approved_by BIGINT UNSIGNED NULL, ADD FOREIGN KEY (approved_by) REFERENCES admin_users(id);

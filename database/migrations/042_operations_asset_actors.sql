ALTER TABLE ops_assets MODIFY uploaded_by BIGINT UNSIGNED NULL, ADD COLUMN uploaded_by_provider BIGINT UNSIGNED NULL, ADD FOREIGN KEY (uploaded_by_provider) REFERENCES provider_accounts(id);

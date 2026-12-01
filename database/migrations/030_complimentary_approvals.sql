ALTER TABLE commerce_products ADD COLUMN requires_approval TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE commerce_orders
 ADD COLUMN complimentary_approval VARCHAR(20) NULL,
 ADD COLUMN complimentary_company_key VARCHAR(255) NULL,
 ADD COLUMN complimentary_reviewed_by BIGINT UNSIGNED NULL,
 ADD COLUMN complimentary_reviewed_at TIMESTAMP NULL,
 ADD INDEX idx_complimentary_company (product_id,complimentary_company_key);

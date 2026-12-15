ALTER TABLE award_invitations ADD COLUMN fee_waived TINYINT(1) NOT NULL DEFAULT 0, ADD COLUMN waiver_reason VARCHAR(500) NULL;

-- Restore the organiser's standard fee; individual free invitations do not alter it.
UPDATE commerce_products SET sale_price_paise=5000000,requires_approval=0 WHERE code='awards-registration' AND kind='award_fee';

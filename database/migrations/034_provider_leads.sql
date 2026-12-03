CREATE TABLE provider_accounts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 email VARCHAR(255) NOT NULL UNIQUE,
 company_name VARCHAR(255) NOT NULL,
 company_key CHAR(64) NOT NULL,
 password_hash VARCHAR(255) NOT NULL,
 booth_code VARCHAR(20) NOT NULL,
 event_year SMALLINT UNSIGNED NOT NULL,
 is_active TINYINT NOT NULL DEFAULT 1,
 auth_version INT NOT NULL DEFAULT 1,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_provider_account_booth FOREIGN KEY (booth_code) REFERENCES service_booths(code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE provider_leads (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 booth_code VARCHAR(20) NOT NULL,
 event_year SMALLINT UNSIGNED NOT NULL,
 company_key CHAR(64) NOT NULL,
 pass_id BIGINT UNSIGNED NOT NULL,
 collected_by BIGINT UNSIGNED NOT NULL,
 full_name VARCHAR(255) NOT NULL,
 company VARCHAR(255) NOT NULL DEFAULT '',
 email VARCHAR(255) NOT NULL DEFAULT '',
 phone VARCHAR(40) NOT NULL DEFAULT '',
 notes TEXT NULL,
 consented_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 consent_version VARCHAR(40) NOT NULL DEFAULT 'booth-contact-sharing-v1',
 last_scanned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_provider_lead (booth_code,event_year,company_key,pass_id),
 CONSTRAINT fk_provider_lead_account FOREIGN KEY (collected_by) REFERENCES provider_accounts(id),
 CONSTRAINT fk_provider_lead_booth FOREIGN KEY (booth_code) REFERENCES service_booths(code),
 CONSTRAINT fk_provider_lead_pass FOREIGN KEY (pass_id) REFERENCES digital_passes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

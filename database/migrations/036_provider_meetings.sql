CREATE TABLE provider_meetings (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 lead_id BIGINT UNSIGNED NOT NULL,
 started_by BIGINT UNSIGNED NOT NULL,
 ended_by BIGINT UNSIGNED NULL,
 started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 ended_at DATETIME(3) NULL,
 feedback TEXT NULL,
 feedback_by BIGINT UNSIGNED NULL,
 feedback_at DATETIME(3) NULL,
 FOREIGN KEY (lead_id) REFERENCES provider_leads(id),
 FOREIGN KEY (started_by) REFERENCES provider_accounts(id),
 FOREIGN KEY (ended_by) REFERENCES provider_accounts(id),
 FOREIGN KEY (feedback_by) REFERENCES provider_accounts(id),
 INDEX idx_meeting_lead_active (lead_id,ended_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE provider_meeting_requests (
 booth_code VARCHAR(20) NOT NULL,
 event_year SMALLINT UNSIGNED NOT NULL,
 company_key CHAR(64) NOT NULL,
 request_id CHAR(36) NOT NULL,
 meeting_id BIGINT UNSIGNED NOT NULL,
 action ENUM('started','ended') NOT NULL,
 PRIMARY KEY (booth_code,event_year,company_key,request_id),
 FOREIGN KEY (meeting_id) REFERENCES provider_meetings(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

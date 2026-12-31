CREATE TABLE ops_email_dispatches (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 event_id BIGINT UNSIGNED NOT NULL,
 campaign_key VARCHAR(80) NOT NULL,
 recipient_key CHAR(64) NOT NULL,
 job_id BIGINT UNSIGNED NOT NULL,
 created_by BIGINT UNSIGNED NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 UNIQUE KEY uq_ops_email_dispatch(event_id,campaign_key,recipient_key),
 FOREIGN KEY(event_id) REFERENCES ops_event_editions(id),
 FOREIGN KEY(job_id) REFERENCES ops_notification_jobs(id) ON DELETE CASCADE,
 FOREIGN KEY(created_by) REFERENCES admin_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

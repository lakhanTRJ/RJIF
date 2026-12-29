CREATE TABLE ops_legacy_imports (
 event_id BIGINT UNSIGNED NOT NULL,
 source_kind ENUM('first_entry','meeting') NOT NULL,
 source_id BIGINT UNSIGNED NOT NULL,
 target_id BIGINT UNSIGNED NOT NULL,
 imported_by BIGINT UNSIGNED NOT NULL,
 imported_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY (event_id,source_kind,source_id),
 FOREIGN KEY (event_id) REFERENCES ops_event_editions(id),
 FOREIGN KEY (imported_by) REFERENCES admin_users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

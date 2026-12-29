ALTER TABLE ops_event_editions ADD COLUMN settings JSON NULL;
CREATE TABLE ops_meeting_stations (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 allocation_id BIGINT UNSIGNED NOT NULL,
 name VARCHAR(80) NOT NULL,
 is_active TINYINT NOT NULL DEFAULT 1,
 UNIQUE KEY uq_ops_booth_station (allocation_id,name),
 FOREIGN KEY (allocation_id) REFERENCES ops_booth_allocations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

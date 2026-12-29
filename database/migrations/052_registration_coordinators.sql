CREATE TABLE registration_coordinators (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(160) NOT NULL,
 name_key VARCHAR(160) COLLATE utf8mb4_bin NOT NULL UNIQUE,
 created_by BIGINT UNSIGNED NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY (created_by) REFERENCES admin_users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE registration_coordination (
 order_id BIGINT UNSIGNED PRIMARY KEY,
 coordinator_id BIGINT UNSIGNED NOT NULL,
 assigned_by BIGINT UNSIGNED NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (order_id) REFERENCES commerce_orders(id) ON DELETE CASCADE,
 FOREIGN KEY (coordinator_id) REFERENCES registration_coordinators(id),
 FOREIGN KEY (assigned_by) REFERENCES admin_users(id) ON DELETE SET NULL,
 INDEX idx_registration_coordinator (coordinator_id,order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

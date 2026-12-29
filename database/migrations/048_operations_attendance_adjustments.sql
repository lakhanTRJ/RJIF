CREATE TABLE ops_attendance_adjustments (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 movement_id BIGINT UNSIGNED NOT NULL,
 action ENUM('void','reinstate') NOT NULL,
 admin_user_id BIGINT UNSIGNED NOT NULL,
 reason VARCHAR(1000) NOT NULL,
 created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 FOREIGN KEY (movement_id) REFERENCES ops_attendance_movements(id),
 FOREIGN KEY (admin_user_id) REFERENCES admin_users(id),
 INDEX idx_ops_movement_adjustment (movement_id,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE SQL SECURITY INVOKER VIEW ops_effective_attendance AS
 SELECT m.* FROM ops_attendance_movements m
 WHERE COALESCE((SELECT a.action FROM ops_attendance_adjustments a WHERE a.movement_id=m.id ORDER BY a.id DESC LIMIT 1),'reinstate')<>'void';

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  store_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,
  method ENUM('CASH','QR','MB') NOT NULL DEFAULT 'CASH',
  amount INT NOT NULL DEFAULT 0,
  ref VARCHAR(64) NULL,
  paid_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_payments_store_time (store_id, paid_at),
  KEY idx_payments_order (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DROP PROCEDURE IF EXISTS _fc_migrate_003;
DELIMITER //
CREATE PROCEDURE _fc_migrate_003()
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'order_items'
      AND COLUMN_NAME = 'store_id'
  ) THEN
    ALTER TABLE order_items ADD COLUMN store_id BIGINT UNSIGNED NOT NULL DEFAULT 0;
    ALTER TABLE order_items ADD KEY idx_order_items_store (store_id);
    UPDATE order_items oi
    JOIN orders o ON o.id = oi.order_id
    SET oi.store_id = o.store_id
    WHERE oi.store_id = 0;
  END IF;
END//
DELIMITER ;

CALL _fc_migrate_003();
DROP PROCEDURE _fc_migrate_003;
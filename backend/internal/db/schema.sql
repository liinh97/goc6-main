CREATE TABLE IF NOT EXISTS stores (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS store_settings (
  store_id BIGINT UNSIGNED PRIMARY KEY,
  remote_enabled TINYINT(1) NOT NULL DEFAULT 0,
  daily_code VARCHAR(32) NOT NULL DEFAULT '0000',
  best_seller_mode ENUM('MANUAL','AUTO') NOT NULL DEFAULT 'MANUAL',
  best_seller_skus JSON NULL,
  avg_seconds_per_order INT NOT NULL DEFAULT 150,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  KEY idx_store_settings_remote (remote_enabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS orders (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  store_id BIGINT UNSIGNED NOT NULL,
  order_type ENUM('ONSITE','REMOTE') NOT NULL DEFAULT 'ONSITE',

  order_code VARCHAR(32) NOT NULL,
  queue_date CHAR(8) NOT NULL,              -- YYYYMMDD
  queue_position INT NOT NULL,              -- STT
  device_id_hash CHAR(64) NOT NULL,         -- sha256(did [+ pepper])
  order_token_hash CHAR(64) NOT NULL,       -- sha256(token)

  order_status ENUM('ACTIVE','CANCELED','CLOSED') NOT NULL DEFAULT 'ACTIVE',
  fulfillment_status ENUM('QUEUED','READY') NOT NULL DEFAULT 'QUEUED',
  payment_status ENUM('UNPAID','PAID') NOT NULL DEFAULT 'UNPAID',

  note VARCHAR(500) NULL,
  reclaim_until DATETIME NULL,

  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  UNIQUE KEY uk_store_order_code (store_id, order_code),

  -- queue queries
  KEY idx_store_queue (store_id, queue_date, order_status, fulfillment_status, queue_position),

  -- payment queries
  KEY idx_store_payment (store_id, payment_status, updated_at),

  -- device analytics / anti-abuse
  KEY idx_store_device (store_id, device_id_hash, created_at)

) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS order_items (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  store_id BIGINT UNSIGNED NOT NULL,
  order_id BIGINT UNSIGNED NOT NULL,

  sku VARCHAR(64) NOT NULL,
  name VARCHAR(160) NOT NULL,
  qty INT NOT NULL,
  price INT NOT NULL DEFAULT 0, -- vnd

  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  KEY idx_items_order (order_id),
  KEY idx_items_store_order (store_id, order_id),
  KEY idx_items_store_sku (store_id, sku)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  store_id BIGINT UNSIGNED NOT NULL,

  type VARCHAR(64) NOT NULL,
  payload JSON NULL,
  read_at DATETIME NULL,

  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  KEY idx_notif_store_read (store_id, read_at, created_at),
  KEY idx_notif_store_type (store_id, type, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- --------------------
-- Seed tối thiểu
-- --------------------
INSERT INTO stores (id, name)
VALUES (1, 'FoodCart')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO store_settings (store_id, remote_enabled, daily_code, best_seller_mode, best_seller_skus, avg_seconds_per_order)
VALUES (1, 0, '1234', 'MANUAL', JSON_ARRAY('nem-chua-ran','khoai-tay-chien','banh-ran'), 150)
ON DUPLICATE KEY UPDATE
  remote_enabled = VALUES(remote_enabled),
  daily_code = VALUES(daily_code),
  best_seller_mode = VALUES(best_seller_mode),
  best_seller_skus = VALUES(best_seller_skus),
  avg_seconds_per_order = VALUES(avg_seconds_per_order);


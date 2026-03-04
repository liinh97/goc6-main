CREATE TABLE IF NOT EXISTS menu_items (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  store_id BIGINT UNSIGNED NOT NULL,
  sku VARCHAR(64) NOT NULL,
  name VARCHAR(160) NOT NULL,
  price INT NOT NULL DEFAULT 0, -- vnd
  active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  UNIQUE KEY uk_store_sku (store_id, sku),
  KEY idx_store_active_sort (store_id, active, sort_order, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS best_seller_overrides (
  store_id BIGINT UNSIGNED PRIMARY KEY,
  skus JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seed menu mẫu cho store 1
INSERT INTO menu_items (store_id, sku, name, price, active, sort_order)
VALUES
  (1, 'nem-chua-ran', 'Nem chua rán', 6500, 1, 10),
  (1, 'khoai-tay-chien', 'Khoai tây chiên', 15000, 1, 20),
  (1, 'banh-ran', 'Bánh rán', 8000, 1, 30)
ON DUPLICATE KEY UPDATE
  name=VALUES(name),
  price=VALUES(price),
  active=VALUES(active),
  sort_order=VALUES(sort_order);


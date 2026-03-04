-- 00X_add_user_id_orders.sql
-- Add orders.user_id + helpful indexes (no foreign key)

SET @db := DATABASE();

-- ----------------------------
-- 1) Add column user_id
-- ----------------------------
SELECT COUNT(*) INTO @col_exists
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = @db
  AND TABLE_NAME = 'orders'
  AND COLUMN_NAME = 'user_id';

SET @sql := IF(
  @col_exists = 0,
  "ALTER TABLE orders
     ADD COLUMN user_id BIGINT NULL AFTER store_id",
  "SELECT 'SKIP: orders.user_id already exists' AS msg"
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ----------------------------
-- 2) Index: (store_id, user_id, created_at)
-- ----------------------------
SELECT COUNT(*) INTO @idx_exists
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = @db
  AND TABLE_NAME = 'orders'
  AND INDEX_NAME = 'idx_orders_store_user_created';

SET @sql := IF(
  @idx_exists = 0,
  "CREATE INDEX idx_orders_store_user_created
     ON orders(store_id, user_id, created_at)",
  "SELECT 'SKIP: idx_orders_store_user_created already exists' AS msg"
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ----------------------------
-- 3) Index: (store_id, device_id_hash, created_at)
-- (hỗ trợ guest history / chống scan chậm)
-- ----------------------------
SELECT COUNT(*) INTO @idx_exists2
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = @db
  AND TABLE_NAME = 'orders'
  AND INDEX_NAME = 'idx_orders_store_device_created';

SET @sql := IF(
  @idx_exists2 = 0,
  "CREATE INDEX idx_orders_store_device_created
     ON orders(store_id, device_id_hash, created_at)",
  "SELECT 'SKIP: idx_orders_store_device_created already exists' AS msg"
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


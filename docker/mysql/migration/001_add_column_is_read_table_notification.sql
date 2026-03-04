-- 001_add_column_is_read_table_notification.sql
SET @db := DATABASE();

SELECT COUNT(*) INTO @col_exists
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = @db
  AND TABLE_NAME = 'notifications'
  AND COLUMN_NAME = 'is_read';

SET @sql := IF(
  @col_exists = 0,
  "ALTER TABLE notifications
     ADD COLUMN is_read TINYINT(1)
       AS (read_at IS NOT NULL) STORED
       AFTER read_at",
  "SELECT 'SKIP: notifications.is_read already exists' AS msg"
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

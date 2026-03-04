-- 002_create_users_table.sql
SET @db := DATABASE();

-- users
SET @tbl_exists := (
  SELECT COUNT(*)
  FROM information_schema.TABLES
  WHERE TABLE_SCHEMA=@db AND TABLE_NAME='users'
);

SET @sql := IF(
  @tbl_exists = 0,
  "CREATE TABLE users (
    id BIGINT NOT NULL AUTO_INCREMENT,
    store_id BIGINT NULL,
    role VARCHAR(20) NOT NULL,              -- CUSTOMER | OWNER | ...
    phone VARCHAR(20) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    status TINYINT NOT NULL DEFAULT 1,      -- 1 active, 0 disabled
    last_login_at DATETIME NULL,
    created_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_users_phone (phone),
    KEY idx_users_role (role),
    KEY idx_users_store_role (store_id, role),
    KEY idx_users_status (status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
  "SELECT 'SKIP: users already exists' AS msg"
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- --------------------
-- Seed admin OWNER
-- phone: 0337468363
-- password: admin
-- NOTE: thay <BCRYPT_HASH_HERE> bằng bcrypt hash thật của chuỗi 'admin'
-- --------------------

SET @admin_phone := '0337468363';
SET @admin_hash := '$2a$10$GJpy6BW3JRLFm6auvOVU4.iMKnlwWc6Vlt1eQomunKaS3tnSk1ZAG';

SET @admin_exists := (
  SELECT COUNT(*)
  FROM users
  WHERE phone = @admin_phone
);

SET @sql := IF(
  @admin_exists = 0,
  CONCAT(
    "INSERT INTO users (store_id, role, phone, password_hash, status, created_at, updated_at)
     VALUES (1, 'OWNER', '", @admin_phone, "', '", @admin_hash, "', 1, NOW(), NOW())"
  ),
  "SELECT 'SKIP: admin user already exists' AS msg"
);

PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

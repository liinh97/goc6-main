package handlers

import (
	"context"
	"fmt"
	"time"
	"database/sql"

	"github.com/redis/go-redis/v9"
)

// zset: rl:{store}:{device}:unpaid  member=orderID score=unix
func rlKey(storeID int64, deviceHash string) string {
	return fmt.Sprintf("rl:%d:%s:unpaid", storeID, deviceHash)
}

func rateLimitCanCreate(ctx context.Context, rdb *redis.Client, storeID int64, deviceHash string, max int, window time.Duration) (bool, int, error) {
	if rdb == nil {
		return true, 0, nil
	}
	key := rlKey(storeID, deviceHash)
	n, err := rdb.SCard(ctx, key).Result()
	if err != nil {
		return false, 0, err
	}
	if int(n) >= max {
		return false, int(n), nil
	}
	// ensure TTL exists
	_ = rdb.Expire(ctx, key, window).Err()
	return true, int(n), nil
}

func rateLimitAllowCreate(ctx context.Context, rdb *redis.Client, storeID int64, deviceHash string) (bool, int64, error) {
	key := rlKey(storeID, deviceHash)
	now := time.Now().Unix()
	cut := now - int64(30*60)

	pipe := rdb.Pipeline()
	pipe.ZRemRangeByScore(ctx, key, "0", fmt.Sprintf("%d", cut))
	card := pipe.ZCard(ctx, key)
	pipe.Expire(ctx, key, 2*time.Hour) // housekeeping
	_, err := pipe.Exec(ctx)
	if err != nil {
		return false, 0, err
	}

	n := card.Val()
	if n >= 2 {
		return false, n, nil
	}
	return true, n, nil
}

func rateLimitAddOrder(ctx context.Context, rdb *redis.Client, storeID int64, deviceHash string, orderID int64, window time.Duration) {
	if rdb == nil {
		return
	}
	key := rlKey(storeID, deviceHash)

	_ = rdb.ZAdd(ctx, key, redis.Z{
		Score:  float64(time.Now().Unix()),
		Member: fmt.Sprintf("%d", orderID),
	}).Err()

	// TTL nên >= window để key tự dọn, nhưng window 30m thì cứ 2h cũng được
	ttl := window
	if ttl < 30*time.Minute {
		ttl = 30 * time.Minute
	}
	if ttl < 2*time.Hour {
		ttl = 2 * time.Hour // housekeeping cho ổn định
	}
	_ = rdb.Expire(ctx, key, ttl).Err()
}

func rateLimitRemoveOrder(ctx context.Context, rdb *redis.Client, storeID int64, deviceHash string, orderID int64) {
	if rdb == nil {
		return
	}
	key := rlKey(storeID, deviceHash)
	_ = rdb.ZRem(ctx, key, fmt.Sprintf("%d", orderID)).Err()
}

// get device_hash from device_id
func deviceHash(deviceID string) string {
	return sha256hex(deviceID)
}

// helper for SQL null checking (optional)
func sqlNullString(s sql.NullString) string {
	if s.Valid {
		return s.String
	}
	return ""
}

package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
	"time"
	"sort"
)

type PublicHandler struct {
	DB *sql.DB
}

func getStoreID(r *http.Request) (int64, error) {
	s := r.URL.Query().Get("store_id")
	if s == "" {
		s = "1"
	}
	return strconv.ParseInt(s, 10, 64)
}

func (h PublicHandler) GetSettings(w http.ResponseWriter, r *http.Request) {
	storeID, err := getStoreID(r)
	if err != nil {
		http.Error(w, "bad store_id", http.StatusBadRequest)
		return
	}

	var remoteEnabled int
	var avgSeconds int
	err = h.DB.QueryRowContext(r.Context(), `
		SELECT remote_enabled, avg_seconds_per_order
		FROM store_settings WHERE store_id=?
	`, storeID).Scan(&remoteEnabled, &avgSeconds)
	if err != nil {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}

	out := map[string]any{
		"store_id":              storeID,
		"remote_enabled":        remoteEnabled == 1,
		"avg_seconds_per_order": avgSeconds,
	}
	writeJSON(w, out)
}

func (h PublicHandler) GetMenu(w http.ResponseWriter, r *http.Request) {
	storeID, err := getStoreID(r)
	if err != nil {
		http.Error(w, "bad store_id", http.StatusBadRequest)
		return
	}

	rows, err := h.DB.QueryContext(r.Context(), `
		SELECT sku, name, price, active, sort_order
		FROM menus
		WHERE store_id=?
		ORDER BY sort_order ASC, sku ASC
	`, storeID)
	if err != nil {
		http.Error(w, "db error", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var items []map[string]any
	for rows.Next() {
		var sku, name string
		var price, active, sort int
		if err := rows.Scan(&sku, &name, &price, &active, &sort); err != nil {
			http.Error(w, "scan error", http.StatusInternalServerError)
			return
		}
		if active != 1 {
			continue
		}
		items = append(items, map[string]any{
			"sku":        sku,
			"name":       name,
			"price":      price,
			"active":     active == 1,
			"sort_order": sort,
		})
	}

	writeJSON(w, items)
}

func (h PublicHandler) GetBestSellers(w http.ResponseWriter, r *http.Request) {
	storeID, err := getStoreID(r)
	if err != nil {
		http.Error(w, "bad store_id", http.StatusBadRequest)
		return
	}

	var mode string
	var bestJSON sql.NullString
	var avgSeconds int

	err = h.DB.QueryRowContext(r.Context(), `
		SELECT best_seller_mode, best_seller_skus, avg_seconds_per_order
		FROM store_settings WHERE store_id=?
	`, storeID).Scan(&mode, &bestJSON, &avgSeconds)
	if err != nil {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}

	// MANUAL: dùng best_seller_skus trong store_settings
	// AUTO: lấy top 3 SKU 7 ngày qua, fallback best_seller_skus nếu rỗng
	var skus []string
	if mode == "MANUAL" && bestJSON.Valid && bestJSON.String != "" {
		_ = json.Unmarshal([]byte(bestJSON.String), &skus)
	}

	if mode == "AUTO" || len(skus) == 0 {
		skus = h.autoTop3Skus(r, storeID)
		if len(skus) == 0 && bestJSON.Valid && bestJSON.String != "" {
			_ = json.Unmarshal([]byte(bestJSON.String), &skus)
		}
	}

	// map sku -> menu item
	if len(skus) > 3 {
		skus = skus[:3]
	}
	out := make([]map[string]any, 0, len(skus))
	for _, sku := range skus {
		var name string
		var price int
		err := h.DB.QueryRowContext(r.Context(), `
			SELECT name, price FROM menus
			WHERE store_id=? AND sku=? LIMIT 1
		`, storeID, sku).Scan(&name, &price)
		if err != nil {
			continue
		}
		out = append(out, map[string]any{
			"sku":   sku,
			"name":  name,
			"price": price,
		})
	}

	writeJSON(w, out)
}

func (h PublicHandler) autoTop3Skus(r *http.Request, storeID int64) []string {
	rows, err := h.DB.QueryContext(r.Context(), `
		SELECT oi.sku, SUM(oi.qty) AS total_qty
		FROM order_items oi
		JOIN orders o ON o.id = oi.order_id
		WHERE o.store_id=?
		  AND o.order_status <> 'CANCELED'
		  AND o.created_at >= (NOW() - INTERVAL 7 DAY)
		GROUP BY oi.sku
		ORDER BY total_qty DESC
		LIMIT 3
	`, storeID)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var skus []string
	for rows.Next() {
		var sku string
		var total int
		if err := rows.Scan(&sku, &total); err == nil {
			skus = append(skus, sku)
		}
	}
	return skus
}

func (h PublicHandler) GetQueue(w http.ResponseWriter, r *http.Request) {
	storeID, err := getStoreID(r)
	if err != nil {
		http.Error(w, "bad store_id", http.StatusBadRequest)
		return
	}

	var avgSeconds int
	_ = h.DB.QueryRowContext(r.Context(), `
		SELECT avg_seconds_per_order
		FROM store_settings WHERE store_id=?
	`, storeID).Scan(&avgSeconds)
	if avgSeconds <= 0 {
		avgSeconds = 150
	}

	// ✅ “today” theo giờ VN (+07), không phụ thuộc timezone DB
	loc := time.FixedZone("ICT", 7*60*60) // +07:00, không phụ thuộc tzdata
	today := time.Now().In(loc).Format("20060102")

	var activeQueued int
	_ = h.DB.QueryRowContext(r.Context(), `
		SELECT COUNT(*)
		FROM orders
		WHERE store_id=?
			AND queue_date=?
		  	AND order_status='ACTIVE'
		  	AND fulfillment_status='QUEUED'
	`, storeID, today).Scan(&activeQueued)

	var readyUnpaid int
	_ = h.DB.QueryRowContext(r.Context(), `
		SELECT COUNT(*)
		FROM orders
		WHERE store_id=?
			AND queue_date=?
		  	AND order_status='ACTIVE'
		  	AND fulfillment_status='READY'
		  	AND payment_status='UNPAID'
	`, storeID, today).Scan(&readyUnpaid)

	out := map[string]any{
		"store_id":             storeID,
		"active_queued_count":  activeQueued,
		"ready_unpaid_count":   readyUnpaid,
		"avg_seconds_per_order": avgSeconds,
		"server_time":          time.Now().Format(time.RFC3339),
	}
	writeJSON(w, out)
}

func (h PublicHandler) GetPublicOrders(w http.ResponseWriter, r *http.Request) {
	storeID, err := getStoreID(r)
	if err != nil {
		http.Error(w, "bad store_id", http.StatusBadRequest)
		return
	}

	// ✅ “today” theo +07, không phụ thuộc tzdata
	loc := time.FixedZone("ICT", 7*60*60)
	now := time.Now() // thời gian tuyệt đối, trừ created_at ok
	today := time.Now().In(loc).Format("20060102")

	// avgSeconds
	var avgSeconds int
	_ = h.DB.QueryRowContext(r.Context(), `
		SELECT avg_seconds_per_order
		FROM store_settings WHERE store_id=?
	`, storeID).Scan(&avgSeconds)
	if avgSeconds <= 0 {
		avgSeconds = 150
	}

	// ✅ Query 1: positions của các đơn ACTIVE+QUEUED để tính ahead (đã sort)
	queuedPos := make([]int, 0, 256)
	qr, err := h.DB.QueryContext(r.Context(), `
		SELECT queue_position
		FROM orders
		WHERE store_id=?
		  AND queue_date=?
		  AND order_status='ACTIVE'
		  AND fulfillment_status='QUEUED'
		ORDER BY queue_position ASC
		LIMIT 500
	`, storeID, today)
	if err != nil {
		http.Error(w, "db error", http.StatusInternalServerError)
		return
	}
	for qr.Next() {
		var pos int
		if err := qr.Scan(&pos); err != nil {
			_ = qr.Close()
			http.Error(w, "scan error", http.StatusInternalServerError)
			return
		}
		queuedPos = append(queuedPos, pos)
	}
	_ = qr.Close()
	sort.Ints(queuedPos)

	// ✅ Query 2: list public orders (không lấy CANCELED/COMPLETED)
	// Lưu ý: phải SELECT created_at để tính elapsed
	rows, err := h.DB.QueryContext(r.Context(), `
		SELECT id, order_code, queue_position, order_status, fulfillment_status, payment_status, created_at
		FROM orders
		WHERE store_id=?
		  AND queue_date=?
		  AND order_status='ACTIVE'
		  AND fulfillment_status IN ('QUEUED','READY','DELIVERING')
		ORDER BY queue_position ASC
		LIMIT 200
	`, storeID, today)
	if err != nil {
		http.Error(w, "db error", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	type pubOrder struct {
		ID                int64     `json:"id"`
		OrderCode         string    `json:"order_code"`
		STT               int       `json:"stt"`
		OrderStatus       string    `json:"order_status"`
		FulfillmentStatus string    `json:"fulfillment_status"`
		PaymentStatus     string    `json:"payment_status"`
		CreatedAt         time.Time `json:"created_at"`
		ETAMinutes        int       `json:"eta_minutes"`
	}

	list := make([]pubOrder, 0, 200)
	for rows.Next() {
		var o pubOrder
		if err := rows.Scan(&o.ID, &o.OrderCode, &o.STT, &o.OrderStatus, &o.FulfillmentStatus, &o.PaymentStatus, &o.CreatedAt); err != nil {
			http.Error(w, "scan error", http.StatusInternalServerError)
			return
		}

		eta := 0

		// ✅ ETA meaningful chỉ khi ACTIVE + QUEUED
		if o.OrderStatus == "ACTIVE" && o.FulfillmentStatus == "QUEUED" {
			ahead := sort.SearchInts(queuedPos, o.STT) // count < STT

			totalSec := (ahead + 1) * avgSeconds // ✅ tính cả đơn của mình
			elapsedSec := int(now.Sub(o.CreatedAt).Seconds())
			if elapsedSec < 0 {
				elapsedSec = 0 // phòng timezone/clock lệch
			}

			remainSec := totalSec - elapsedSec
			if remainSec < 0 {
				remainSec = 0
			}

			eta = (remainSec + 59) / 60 // ceil
		}

		o.ETAMinutes = eta
		list = append(list, o)
	}

	if err := rows.Err(); err != nil {
		http.Error(w, "rows error", http.StatusInternalServerError)
		return
	}

	writeJSON(w, list)
}

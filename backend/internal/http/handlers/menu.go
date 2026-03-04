package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"time"
	"errors"

	"github.com/redis/go-redis/v9"
	"github.com/go-sql-driver/mysql"
)

type MenuHandler struct {
	DB  *sql.DB
	RDB *redis.Client
}

type MenuItem struct {
	SKU       string `json:"sku"`
	Name      string `json:"name"`
	Price     int    `json:"price"`
	Active    bool   `json:"active"`
	SortOrder int    `json:"sort_order"`
}

// ---------------- Public ----------------

func (h MenuHandler) PublicMenu(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)

	rows, err := h.DB.QueryContext(r.Context(), `
		SELECT sku, name, price, active, sort_order
		FROM menu_items
		WHERE store_id=? AND active=1
		ORDER BY sort_order ASC, id ASC
	`, storeID)
	if err != nil {
		http.Error(w, "query menu failed: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	out := make([]MenuItem, 0)
	for rows.Next() {
		var it MenuItem
		var active int
		if err := rows.Scan(&it.SKU, &it.Name, &it.Price, &active, &it.SortOrder); err != nil {
			http.Error(w, "scan menu failed: "+err.Error(), http.StatusInternalServerError)
			return
		}
		it.Active = active == 1
		out = append(out, it)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(out)
}

func (h MenuHandler) PublicBestSellers(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)
	items, err := h.computeBestSellers(r, storeID)
	if err != nil {
		http.Error(w, "best sellers failed: "+err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(items)
}

// ---------------- Owner ----------------

func (h MenuHandler) OwnerMenu(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)

	rows, err := h.DB.QueryContext(r.Context(), `
		SELECT sku, name, price, active, sort_order
		FROM menu_items
		WHERE store_id=?
		ORDER BY active DESC, sort_order ASC, id ASC
	`, storeID)
	if err != nil {
		http.Error(w, "query owner menu failed: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	out := make([]MenuItem, 0)
	for rows.Next() {
		var it MenuItem
		var active int
		if err := rows.Scan(&it.SKU, &it.Name, &it.Price, &active, &it.SortOrder); err != nil {
			http.Error(w, "scan owner menu failed: "+err.Error(), http.StatusInternalServerError)
			return
		}
		it.Active = active == 1
		out = append(out, it)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(out)
}

type UpsertMenuReq struct {
	Items []MenuItem `json:"items"`
}

func (h MenuHandler) OwnerUpsertMenu(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)

	var req UpsertMenuReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad json: "+err.Error(), http.StatusBadRequest)
		return
	}
	if len(req.Items) == 0 {
		http.Error(w, "items required", http.StatusBadRequest)
		return
	}

	tx, err := h.DB.BeginTx(r.Context(), &sql.TxOptions{})
	if err != nil {
		http.Error(w, "tx begin failed: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	for _, it := range req.Items {
		sku := strings.TrimSpace(it.SKU)
		name := strings.TrimSpace(it.Name)
		if sku == "" || name == "" {
			continue
		}
		active := 0
		if it.Active {
			active = 1
		}

		_, err := tx.ExecContext(r.Context(), `
			INSERT INTO menu_items(store_id, sku, name, price, active, sort_order)
			VALUES(?, ?, ?, ?, ?, ?)
			ON DUPLICATE KEY UPDATE
			  name=VALUES(name),
			  price=VALUES(price),
			  active=VALUES(active),
			  sort_order=VALUES(sort_order)
		`, storeID, sku, name, it.Price, active, it.SortOrder)
		if err != nil {
			http.Error(w, "upsert failed: "+err.Error(), http.StatusInternalServerError)
			return
		}
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "commit failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if h.RDB != nil {
		_ = h.RDB.Del(r.Context(), bestSellerCacheKey(storeID)).Err()
	}

	w.WriteHeader(http.StatusOK)
}

func (h MenuHandler) OwnerToggleMenu(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)
	sku := strings.TrimSpace(r.URL.Query().Get("sku"))
	activeStr := strings.TrimSpace(r.URL.Query().Get("active"))
	if sku == "" || (activeStr != "0" && activeStr != "1") {
		http.Error(w, "sku and active=0|1 required", http.StatusBadRequest)
		return
	}

	_, err := h.DB.ExecContext(r.Context(), `
		UPDATE menu_items SET active=?
		WHERE store_id=? AND sku=?
	`, activeStr, storeID, sku)
	if err != nil {
		http.Error(w, "update failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if h.RDB != nil {
		_ = h.RDB.Del(r.Context(), bestSellerCacheKey(storeID)).Err()
	}

	w.WriteHeader(http.StatusOK)
}

func (h MenuHandler) OwnerMenuDelete(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)

	var req struct {
		SKU string `json:"sku"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid json body", http.StatusBadRequest)
		return
	}

	sku := strings.TrimSpace(req.SKU)
	if sku == "" {
		http.Error(w, "sku required", http.StatusBadRequest)
		return
	}

	res, err := h.DB.ExecContext(r.Context(), `
		DELETE FROM menu_items
		WHERE store_id=? AND sku=?
	`, storeID, sku)
	if err != nil {
		var me *mysql.MySQLError
		if errors.As(err, &me) && me.Number == 1451 {
			http.Error(w, "cannot delete: item is referenced", http.StatusConflict)
			return
		}
		http.Error(w, "delete failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	aff, _ := res.RowsAffected()
	if aff == 0 {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}

	if h.RDB != nil {
		_ = h.RDB.Del(r.Context(), bestSellerCacheKey(storeID)).Err()
	}

	w.WriteHeader(http.StatusOK)
}

// ---------------- Best Sellers ----------------

func bestSellerCacheKey(storeID int64) string {
	return "bs:auto:" + itoa64(storeID)
}

func itoa64(v int64) string {
	if v == 0 {
		return "0"
	}
	sign := ""
	if v < 0 {
		sign = "-"
		v = -v
	}
	buf := make([]byte, 0, 20)
	for v > 0 {
		d := v % 10
		buf = append([]byte{byte('0' + d)}, buf...)
		v = v / 10
	}
	return sign + string(buf)
}

func (h MenuHandler) OwnerGetBestSellers(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)

	mode := "MANUAL"
	_ = h.DB.QueryRowContext(r.Context(),
		`SELECT best_seller_mode FROM store_settings WHERE store_id=?`, storeID,
	).Scan(&mode)
	mode = strings.ToUpper(mode)

	overrideSkus, _ := h.getOverrideSkus(r, storeID)
	defaultSkus, _ := h.getDefaultSkus(r, storeID)
	autoSkus, _ := h.computeAutoBestSellerSkus(r, storeID)

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"mode":          mode,
		"override_skus": overrideSkus,
		"default_skus":  defaultSkus,
		"auto_skus":     autoSkus,
	})
}

type SetBestSellersReq struct {
	Skus []string `json:"skus"`
}

func (h MenuHandler) OwnerSetBestSellers(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)

	var req SetBestSellersReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad json: "+err.Error(), http.StatusBadRequest)
		return
	}

	clean := make([]string, 0, 3)
	seen := map[string]bool{}
	for _, s := range req.Skus {
		s = strings.TrimSpace(s)
		if s == "" || seen[s] {
			continue
		}
		seen[s] = true
		clean = append(clean, s)
		if len(clean) >= 3 {
			break
		}
	}
	if len(clean) == 0 {
		http.Error(w, "skus required", http.StatusBadRequest)
		return
	}

	b, _ := json.Marshal(clean)

	tx, err := h.DB.BeginTx(r.Context(), &sql.TxOptions{})
	if err != nil {
		http.Error(w, "tx begin failed: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	_, err = tx.ExecContext(r.Context(), `
		INSERT INTO best_seller_overrides(store_id, skus)
		VALUES(?, ?)
		ON DUPLICATE KEY UPDATE skus=VALUES(skus)
	`, storeID, b)
	if err != nil {
		http.Error(w, "save override failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	_, err = tx.ExecContext(r.Context(), `
		UPDATE store_settings SET best_seller_mode='MANUAL'
		WHERE store_id=?
	`, storeID)
	if err != nil {
		http.Error(w, "set mode manual failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "commit failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if h.RDB != nil {
		_ = h.RDB.Del(r.Context(), bestSellerCacheKey(storeID)).Err()
	}

	w.WriteHeader(http.StatusOK)
}

type SetBestSellerModeReq struct {
	Mode string `json:"mode"`
}

func (h MenuHandler) OwnerSetBestSellerMode(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)

	var req SetBestSellerModeReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad json: "+err.Error(), http.StatusBadRequest)
		return
	}
	mode := strings.ToUpper(strings.TrimSpace(req.Mode))
	if mode != "MANUAL" && mode != "AUTO" {
		http.Error(w, "mode must be MANUAL or AUTO", http.StatusBadRequest)
		return
	}

	_, err := h.DB.ExecContext(r.Context(), `
		UPDATE store_settings SET best_seller_mode=?
		WHERE store_id=?
	`, mode, storeID)
	if err != nil {
		http.Error(w, "update mode failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if h.RDB != nil {
		_ = h.RDB.Del(r.Context(), bestSellerCacheKey(storeID)).Err()
	}

	w.WriteHeader(http.StatusOK)
}

// ---------------- Internal compute ----------------

func (h MenuHandler) computeBestSellers(r *http.Request, storeID int64) ([]MenuItem, error) {
	mode := "MANUAL"
	_ = h.DB.QueryRowContext(r.Context(),
		`SELECT best_seller_mode FROM store_settings WHERE store_id=?`, storeID,
	).Scan(&mode)
	mode = strings.ToUpper(mode)

	var skus []string
	if mode == "AUTO" {
		auto, err := h.computeAutoBestSellerSkus(r, storeID)
		if err != nil || len(auto) == 0 {
			skus, _ = h.getDefaultSkus(r, storeID)
		} else {
			skus = auto
		}
	} else {
		ov, _ := h.getOverrideSkus(r, storeID)
		if len(ov) > 0 {
			skus = ov
		} else {
			skus, _ = h.getDefaultSkus(r, storeID)
		}
	}

	items := make([]MenuItem, 0, 3)
	for _, sku := range skus {
		var it MenuItem
		var active int
		err := h.DB.QueryRowContext(r.Context(), `
			SELECT sku, name, price, active, sort_order
			FROM menu_items
			WHERE store_id=? AND sku=? AND active=1
			LIMIT 1
		`, storeID, sku).Scan(&it.SKU, &it.Name, &it.Price, &active, &it.SortOrder)
		if err != nil {
			continue
		}
		it.Active = active == 1
		items = append(items, it)
		if len(items) >= 3 {
			break
		}
	}

	return items, nil
}

func (h MenuHandler) getOverrideSkus(r *http.Request, storeID int64) ([]string, error) {
	var raw []byte
	err := h.DB.QueryRowContext(r.Context(),
		`SELECT skus FROM best_seller_overrides WHERE store_id=?`, storeID,
	).Scan(&raw)
	if err != nil {
		return nil, err
	}
	var skus []string
	if err := json.Unmarshal(raw, &skus); err != nil {
		return nil, err
	}
	return skus, nil
}

func (h MenuHandler) getDefaultSkus(r *http.Request, storeID int64) ([]string, error) {
	var raw []byte
	err := h.DB.QueryRowContext(r.Context(),
		`SELECT COALESCE(best_seller_skus, JSON_ARRAY()) FROM store_settings WHERE store_id=?`, storeID,
	).Scan(&raw)
	if err != nil {
		return nil, err
	}
	var skus []string
	_ = json.Unmarshal(raw, &skus)
	return skus, nil
}

// AUTO: top 3 sku last 7 days, cache 10 minutes
func (h MenuHandler) computeAutoBestSellerSkus(r *http.Request, storeID int64) ([]string, error) {
	key := bestSellerCacheKey(storeID)
	if h.RDB != nil {
		if s, err := h.RDB.Get(r.Context(), key).Result(); err == nil && s != "" {
			var skus []string
			if json.Unmarshal([]byte(s), &skus) == nil && len(skus) > 0 {
				return skus, nil
			}
		}
	}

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
		return nil, err
	}
	defer rows.Close()

	skus := make([]string, 0, 3)
	for rows.Next() {
		var sku string
		var total int
		if err := rows.Scan(&sku, &total); err != nil {
			return nil, err
		}
		skus = append(skus, sku)
	}

	if len(skus) > 0 && h.RDB != nil {
		b, _ := json.Marshal(skus)
		_ = h.RDB.Set(r.Context(), key, string(b), 10*time.Minute).Err()
	}

	return skus, nil
}

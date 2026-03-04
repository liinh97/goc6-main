package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
)

type SettingsHandler struct {
	DB *sql.DB
}

func (h SettingsHandler) GetPublic(w http.ResponseWriter, r *http.Request) {
	// MVP: store_id fixed = 1. Later: derive from domain/path.
	storeID := storeIDFromRequest(r)

	var remoteEnabled int
	var dailyCode string
	var bestSellerMode string
	var bestSellerSkus sql.NullString
	var avgSec int

	row := h.DB.QueryRow(`
		SELECT remote_enabled, daily_code, best_seller_mode, best_seller_skus, avg_seconds_per_order
		FROM store_settings WHERE store_id = ?`, storeID)

	if err := row.Scan(&remoteEnabled, &dailyCode, &bestSellerMode, &bestSellerSkus, &avgSec); err != nil {
		http.Error(w, "settings not found", http.StatusNotFound)
		return
	}

	resp := map[string]any{
		"store_id":              storeID,
		"remote_enabled":        remoteEnabled == 1,
		"best_seller_mode":      bestSellerMode,
		"best_seller_skus_json": bestSellerSkus.String,
		"avg_seconds_per_order": avgSec,
		// daily_code is NOT public
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}


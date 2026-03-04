package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
	"time"
)

type NotificationsHandler struct {
	DB *sql.DB
}

type NotiRow struct {
	ID        int64           `json:"id"`
	StoreID   int64           `json:"store_id"`
	Type      string          `json:"type"`
	Payload   json.RawMessage `json:"payload"`
	ReadAt    *time.Time      `json:"read_at"`
	IsRead    int64      	  `json:"is_read"`
	CreatedAt time.Time       `json:"created_at"`
}

func (h NotificationsHandler) List(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)

	limit := 100
	if s := r.URL.Query().Get("limit"); s != "" {
		if n, err := strconv.Atoi(s); err == nil && n > 0 && n <= 300 {
			limit = n
		}
	}
	onlyUnread := r.URL.Query().Get("unread") == "1"

	q := `
		SELECT id, store_id, type, COALESCE(payload, JSON_OBJECT()), read_at, is_read, created_at
		FROM notifications
		WHERE store_id = ?
	`
	args := []any{storeID}
	if onlyUnread {
		q += ` AND read_at IS NULL`
	}
	q += ` ORDER BY id DESC LIMIT ?`
	args = append(args, limit)

	rows, err := h.DB.QueryContext(r.Context(), q, args...)
	if err != nil {
		http.Error(w, "query failed", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	out := make([]NotiRow, 0)
	for rows.Next() {
		var rr NotiRow
		var readAt sql.NullTime
		if err := rows.Scan(&rr.ID, &rr.StoreID, &rr.Type, &rr.Payload, &readAt, &rr.IsRead, &rr.CreatedAt); err != nil {
			http.Error(w, "scan failed", http.StatusInternalServerError)
			return
		}
		if readAt.Valid {
			t := readAt.Time
			rr.ReadAt = &t
		}
		out = append(out, rr)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(out)
}

func (h NotificationsHandler) MarkRead(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)

	idStr := r.URL.Query().Get("id")
	id, _ := strconv.ParseInt(idStr, 10, 64)
	if id <= 0 {
		http.Error(w, "id required", http.StatusBadRequest)
		return
	}

	res, err := h.DB.ExecContext(r.Context(), `
		UPDATE notifications SET read_at = COALESCE(read_at, NOW())
		WHERE store_id=? AND id=?`, storeID, id)
	if err != nil {
		http.Error(w, "update failed", http.StatusInternalServerError)
		return
	}
	aff, _ := res.RowsAffected()
	if aff == 0 {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (h NotificationsHandler) MarkReadAll(w http.ResponseWriter, r *http.Request) {
  storeID := storeIDFromRequest(r)

  _, err := h.DB.ExecContext(r.Context(), `
    UPDATE notifications
    SET read_at = COALESCE(read_at, NOW())
    WHERE store_id=? AND read_at IS NULL
  `, storeID)
  if err != nil {
    http.Error(w, "update failed", http.StatusInternalServerError)
    return
  }

  w.WriteHeader(http.StatusOK)
}

func (h NotificationsHandler) DeleteNotification(w http.ResponseWriter, r *http.Request) {
  storeID := storeIDFromRequest(r)

  idStr := r.URL.Query().Get("id")
  id, _ := strconv.ParseInt(idStr, 10, 64)
  if id <= 0 {
    http.Error(w, "id required", http.StatusBadRequest)
    return
  }

  res, err := h.DB.ExecContext(r.Context(), `
    DELETE FROM notifications
    WHERE store_id=? AND id=?
  `, storeID, id)
  if err != nil {
    http.Error(w, "delete failed", http.StatusInternalServerError)
    return
  }

  aff, _ := res.RowsAffected()
  if aff == 0 {
    http.Error(w, "not found", http.StatusNotFound)
    return
  }

  w.WriteHeader(http.StatusOK)
}


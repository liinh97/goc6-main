package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"crypto/rand"
	"encoding/hex"
	"os"
	"strconv"
	"strings"
	"time"
)

func writeJSON(w http.ResponseWriter, v any) {
	writeJSONStatus(w, http.StatusOK, v)
}

func writeJSONStatus(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func insertNotificationTx(ctx context.Context, tx *sql.Tx, storeID int64, typ string, payload any) error {
	var payloadJSON []byte
	if payload != nil {
		b, err := json.Marshal(payload)
		if err != nil {
			return err
		}
		payloadJSON = b
	}

	_, err := tx.ExecContext(ctx, `
		INSERT INTO notifications (store_id, type, payload)
		VALUES (?, ?, ?)
	`, storeID, typ, payloadJSON)
	return err
}

func qInt(r *http.Request, key string, def int) int {
	v := strings.TrimSpace(r.URL.Query().Get(key))
	if v == "" {
		return def
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return def
	}
	return n
}

func qStr(r *http.Request, key string) string {
	return strings.TrimSpace(r.URL.Query().Get(key))
}

func qTimeRFC3339OrDate(r *http.Request, key string) (time.Time, bool) {
	s := strings.TrimSpace(r.URL.Query().Get(key))
	if s == "" {
		return time.Time{}, false
	}

	// RFC3339
	if t, err := time.Parse(time.RFC3339, s); err == nil {
		return t, true
	}

	// YYYY-MM-DD
	if t, err := time.Parse("2006-01-02", s); err == nil {
		return t, true
	}

	return time.Time{}, false
}

func splitCSVUpper(s string) []string {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	parts := strings.Split(s, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		out = append(out, strings.ToUpper(p))
	}
	return out
}

func placeholders(n int) string {
	if n <= 0 {
		return ""
	}
	var sb strings.Builder
	for i := 0; i < n; i++ {
		if i > 0 {
			sb.WriteString(",")
		}
		sb.WriteString("?")
	}
	return sb.String()
}

// -------- Debug helpers (RID + debug mode) --------

// requestID: gắn X-Request-Id vào response để FE/Client thấy rid mà tra log
func requestID(w http.ResponseWriter, r *http.Request) string {
	rid := r.Header.Get("X-Request-Id")
	if rid == "" {
		b := make([]byte, 8)
		_, _ = rand.Read(b)
		rid = hex.EncodeToString(b)
	}
	w.Header().Set("X-Request-Id", rid)
	return rid
}

// isDebug: bật bằng env DEBUG=1
func isDebug() bool {
	return os.Getenv("DEBUG") == "1"
}

package handlers

import (
	"net/http"
	"strconv"
	"strings"
)

// Ưu tiên store_id từ auth token (owner/staff).
// Nếu không có -> fallback query store_id (public/customer).
func storeIDFromRequest(r *http.Request) int64 {
	// 1) from auth ctx (OWNER/STAFF)
	if u, ok := GetAuthUser(r); ok && u.StoreID > 0 {
		return u.StoreID
	}

	// 2) from query
	v := strings.TrimSpace(r.URL.Query().Get("store_id"))
	if v != "" {
		if n, err := strconv.ParseInt(v, 10, 64); err == nil && n > 0 {
			return n
		}
	}

	// default
	return 1
}

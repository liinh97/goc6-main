package handlers

import (
	"net/http"
	"strings"
)

func orderTokenFromRequest(r *http.Request) string {
	// 1) query ?t=
	if v := strings.TrimSpace(r.URL.Query().Get("t")); v != "" {
		return v
	}
	// 2) header X-Order-Token
	if v := strings.TrimSpace(r.Header.Get("X-Order-Token")); v != "" {
		return v
	}
	return ""
}


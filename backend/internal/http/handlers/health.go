package handlers

import (
	"database/sql"
	"net/http"

	"github.com/redis/go-redis/v9"
)

type HealthHandler struct {
	DB  *sql.DB
	RDB *redis.Client
}

func (h HealthHandler) Live(w http.ResponseWriter, r *http.Request) {
	w.WriteHeader(http.StatusOK)
	w.Write([]byte("OK"))
}

func (h HealthHandler) Ready(w http.ResponseWriter, r *http.Request) {
	if err := h.DB.Ping(); err != nil {
		http.Error(w, "db not ready", http.StatusServiceUnavailable)
		return
	}
	if err := h.RDB.Ping(r.Context()).Err(); err != nil {
		http.Error(w, "redis not ready", http.StatusServiceUnavailable)
		return
	}
	w.WriteHeader(http.StatusOK)
	w.Write([]byte("READY"))
}


package handlers

import (
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"
)

type SSEHub struct {
	mu      sync.RWMutex
	clients map[int64]map[chan []byte]struct{} // store_id -> set(ch)
}

func NewSSEHub() *SSEHub {
	return &SSEHub{
		clients: make(map[int64]map[chan []byte]struct{}),
	}
}

func (h *SSEHub) add(storeID int64, ch chan []byte) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.clients[storeID] == nil {
		h.clients[storeID] = make(map[chan []byte]struct{})
	}
	h.clients[storeID][ch] = struct{}{}
}

func (h *SSEHub) remove(storeID int64, ch chan []byte) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.clients[storeID] != nil {
		delete(h.clients[storeID], ch)
		if len(h.clients[storeID]) == 0 {
			delete(h.clients, storeID)
		}
	}
}

func (h *SSEHub) Broadcast(msg any) {
	b, _ := json.Marshal(msg)

	m := map[string]any{}
	_ = json.Unmarshal(b, &m)
	sidAny := m["store_id"]

	var storeID int64 = 1
	if v, ok := sidAny.(float64); ok {
		storeID = int64(v)
	}

	h.mu.RLock()
	set := h.clients[storeID]
	h.mu.RUnlock()

	for ch := range set {
		select {
		case ch <- b:
		default:
		}
	}
}

// ✅ token-based stream (EventSource friendly):
// GET /owner/stream?store_id=1&t=<token>
func (h *SSEHub) Stream() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		// 1) lấy token từ query/header (tokenFromRequest của bạn đã support ?t=...)
		tok := tokenFromRequest(r)
		u, ok := parseToken(tok)
		if !ok {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}

		role := strings.ToUpper(strings.TrimSpace(u.Role))
		if role != "OWNER" && role != "STAFF" {
			http.Error(w, "forbidden", http.StatusForbidden)
			return
		}

		storeID, err := getStoreID(r)
		if err != nil {
			http.Error(w, "bad store_id", http.StatusBadRequest)
			return
		}

		flusher, ok := w.(http.Flusher)
		if !ok {
			http.Error(w, "streaming unsupported", http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")

		ch := make(chan []byte, 32)
		h.add(storeID, ch)
		defer h.remove(storeID, ch)

		ticker := time.NewTicker(15 * time.Second)
		defer ticker.Stop()

		for {
			select {
			case <-r.Context().Done():
				return
			case <-ticker.C:
				_, _ = w.Write([]byte("event: ping\ndata: {}\n\n"))
				flusher.Flush()
			case data := <-ch:
				_, _ = w.Write([]byte("data: "))
				_, _ = w.Write(data)
				_, _ = w.Write([]byte("\n\n"))
				flusher.Flush()
			}
		}
	}
}

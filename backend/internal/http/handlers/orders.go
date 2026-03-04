package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
	"io"
	"os"
	"bytes"

	"github.com/go-chi/chi/v5"
	"github.com/redis/go-redis/v9"
)

type OrdersHandler struct {
  DB  *sql.DB
  RDB *redis.Client
  SSE *SSEHub
}

type CreateItemInput struct {
	SKU   string `json:"sku"`
	Name  string `json:"name"`
	Qty   int    `json:"qty"`
	Price int    `json:"price"`
}

type CreateOnsiteReq struct {
	StoreID   int64             `json:"store_id"`
	DailyCode string            `json:"daily_code"`
	DeviceID  string            `json:"device_id"`
	Note      string            `json:"note"`
	Items     []CreateItemInput `json:"items"`
}

type CreateRemoteReq struct {
	StoreID   int64             `json:"store_id"`
	DailyCode string            `json:"daily_code"`
	DeviceID  string            `json:"device_id"`
	Note      string            `json:"note"`
	Items     []CreateItemInput `json:"items"`
}

type PayQRReq struct {
	StoreID   int64             `json:"store_id"`
	DailyCode string            `json:"daily_code"`
	DeviceID  string            `json:"device_id"`
	Note      string            `json:"note"`
	Items     []CreateItemInput `json:"items"`
}

type UpdateOrderReq struct {
	Note  string            `json:"note"`
	Items []CreateItemInput `json:"items"`
}

const vietQREndpoint = "https://api.vietqr.io/v2/generate"

type vietQRReq struct {
	AccountNo   int64  `json:"accountNo"`
	AccountName string `json:"accountName"`
	AcqId       int64  `json:"acqId"`
	Amount      int    `json:"amount"`
	AddInfo     string `json:"addInfo"`
	Format      string `json:"format"`
	Template    string `json:"template"`
}

type vietQRResp struct {
	Code string `json:"code"`
	Desc string `json:"desc"`
	Data struct {
		QRDataURL string `json:"qrDataURL"`
		QRCode    string `json:"qrCode"`
	} `json:"data"`
}

type NotiItem struct {
	Name string `json:"name"`
	Qty  int    `json:"qty"`
}

func (h OrdersHandler) CreateOnsite(w http.ResponseWriter, r *http.Request) {
  req := CreateOnsiteReq{}
  if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
    http.Error(w, "bad json", http.StatusBadRequest)
    return
  }

  // ✅ storeID ưu tiên từ token
  storeID := storeIDFromRequest(r)

  // ✅ user_id từ token (0 nếu guest)
  userID := UserIDFromRequest(r)

  // ✅ device id: vẫn bắt buộc để tracking guest + chống spam
  req.DeviceID = strings.TrimSpace(req.DeviceID)
  hdr := strings.TrimSpace(r.Header.Get("X-Device-Id"))
  if hdr != "" {
    req.DeviceID = hdr
  }
  if req.DeviceID == "" {
    http.Error(w, "device_id required", http.StatusBadRequest)
    return
  }
  if len(req.Items) == 0 {
    http.Error(w, "items required", http.StatusBadRequest)
    return
  }

  // Validate daily_code (ONSITE)
  var dailyCode string
  if err := h.DB.QueryRowContext(r.Context(),
    `SELECT daily_code FROM store_settings WHERE store_id=?`, storeID,
  ).Scan(&dailyCode); err != nil {
    http.Error(w, "store settings missing", http.StatusBadRequest)
    return
  }
  if strings.TrimSpace(req.DailyCode) != dailyCode {
    http.Error(w, "invalid daily code", http.StatusForbidden)
    return
  }

  // Rate limit: ưu tiên theo user_id nếu có, fallback device
  now := bangkokNow()
  bucket30 := fmt.Sprintf("%sT%02d", now.Format("20060102"), (now.Hour()*60+now.Minute())/30)

  rlKey := ""
  if userID > 0 {
    rlKey = fmt.Sprintf("rl:create:%d:u:%d:%s", storeID, userID, bucket30)
  } else {
    rlKey = fmt.Sprintf("rl:create:%d:d:%s:%s", storeID, sha256hex(req.DeviceID), bucket30)
  }

  n, _ := h.RDB.Incr(r.Context(), rlKey).Result()
  if n == 1 {
    h.RDB.Expire(r.Context(), rlKey, 35*time.Minute)
  }
  if n > 2 {
    http.Error(w, "rate limited", http.StatusTooManyRequests)
    return
  }

  // Allocate STT using Redis INCR
  queueDate := now.Format("20060102")
  ctrKey := fmt.Sprintf("ctr:%d:%s", storeID, queueDate)

  stt, err := h.RDB.Incr(r.Context(), ctrKey).Result()
  if err != nil {
    http.Error(w, "counter error", http.StatusInternalServerError)
    return
  }
  if stt == 1 {
    h.RDB.Expire(r.Context(), ctrKey, 72*time.Hour)
  }
  orderCode := fmt.Sprintf("%s-%03d", queueDate, stt)

  rawToken, err := randTokenHex(24)
  if err != nil {
    http.Error(w, "token error", http.StatusInternalServerError)
    return
  }
  tokenHash := sha256hex(rawToken)
  deviceHash := sha256hex(req.DeviceID)

  tx, err := h.DB.BeginTx(r.Context(), &sql.TxOptions{})
  if err != nil {
    http.Error(w, "tx begin failed", http.StatusInternalServerError)
    return
  }
  defer tx.Rollback()

  res, err := tx.ExecContext(r.Context(), `
    INSERT INTO orders
    (store_id, user_id, order_type, order_code, queue_date, queue_position, device_id_hash, order_token_hash,
     order_status, fulfillment_status, payment_status, note, created_at, updated_at)
    VALUES (?, ?, 'ONSITE', ?, ?, ?, ?, ?, 'ACTIVE', 'QUEUED', 'UNPAID', ?, NOW(), NOW())
  `, storeID, sql.NullInt64{Int64: userID, Valid: userID > 0}, orderCode, queueDate, int(stt), deviceHash, tokenHash, req.Note)
  if err != nil {
    http.Error(w, "insert order failed", http.StatusInternalServerError)
    return
  }
  orderID, _ := res.LastInsertId()

  for _, it := range req.Items {
    if it.Qty <= 0 {
      continue
    }
    _, err := tx.ExecContext(r.Context(), `
      INSERT INTO order_items(store_id, order_id, sku, name, qty, price)
      VALUES (?, ?, ?, ?, ?, ?)
    `, storeID, orderID, it.SKU, it.Name, it.Qty, it.Price)
    if err != nil {
      http.Error(w, "insert items failed", http.StatusInternalServerError)
      return
    }
  }

  if err := tx.Commit(); err != nil {
    http.Error(w, "tx commit failed", http.StatusInternalServerError)
    return
  }

  // noti payload giữ nguyên, nhưng dùng storeID chuẩn
  items := make([]NotiItem, 0, len(req.Items))
  for _, it := range req.Items {
    if it.Qty <= 0 {
      continue
    }
    name := strings.TrimSpace(it.Name)
    if name == "" {
      name = strings.TrimSpace(it.SKU)
    }
    items = append(items, NotiItem{Name: name, Qty: it.Qty})
  }
  note := strings.TrimSpace(req.Note)

  h.createNotification(r.Context(), storeID, "ORDER_CREATED", map[string]any{
    "order_id":   orderID,
    "order_code": orderCode,
    "user_id":    userID, // ✅ thêm để owner thấy nếu cần
    "note":       note,
    "items":      items,
  })

  w.Header().Set("Content-Type", "application/json")
  json.NewEncoder(w).Encode(map[string]any{
    "order_id":    orderID,
    "order_code":  orderCode,
    "order_token": rawToken,
  })
}

func (h OrdersHandler) PayQR(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	storeID := storeIDFromRequest(r)

	// Router của bạn đang khai báo /orders/{order_code}/pay_qr
	code := chi.URLParam(r, "order_code")
	if code == "" {
		// fallback nếu router dùng {orderCode}
		code = chi.URLParam(r, "orderCode")
	}

	token := orderTokenFromRequest(r)

	if code == "" {
		http.Error(w, "order_code required", http.StatusBadRequest)
		return
	}
	if token == "" {
		http.Error(w, "order token required", http.StatusBadRequest)
		return
	}

	var orderID uint64
	var payStatus, ordType, ordStatus string

	err := h.DB.QueryRowContext(ctx, `
		SELECT id, payment_status, order_type, order_status
		FROM orders
		WHERE store_id=? AND order_code=? AND order_token_hash=SHA2(?, 256)
		LIMIT 1
	`, storeID, code, token).Scan(&orderID, &payStatus, &ordType, &ordStatus)
	if err != nil {
		http.Error(w, "order not found", http.StatusNotFound)
		return
	}
	if ordStatus != "ACTIVE" {
		http.Error(w, "order not active", http.StatusBadRequest)
		return
	}

	// total
	total := 0
	rows, err := h.DB.QueryContext(ctx, `SELECT qty, price FROM order_items WHERE order_id=?`, orderID)
	if err != nil {
		http.Error(w, "calc failed: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	for rows.Next() {
		var q, p int
		if err := rows.Scan(&q, &p); err != nil {
			http.Error(w, "scan items failed: "+err.Error(), http.StatusInternalServerError)
			return
		}
		if q > 0 && p >= 0 {
			total += q * p
		}
	}

	// paid already
	if payStatus == "PAID" {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"order_code": code,
			"amount":     total,
			"status":     "PAID",
		})
		return
	}

	// ---- VietQR config (ENV) ----
	clientID := strings.TrimSpace(os.Getenv("VIETQR_CLIENT_ID"))
	apiKey := strings.TrimSpace(os.Getenv("VIETQR_API_KEY"))
	accountName := strings.TrimSpace(os.Getenv("VIETQR_ACCOUNT_NAME"))

	accountNo64, _ := strconv.ParseInt(strings.TrimSpace(os.Getenv("VIETQR_ACCOUNT_NO")), 10, 64)
	acqID64, _ := strconv.ParseInt(strings.TrimSpace(os.Getenv("VIETQR_ACQ_ID")), 10, 64)

	if clientID == "" || apiKey == "" || accountName == "" || accountNo64 == 0 || acqID64 == 0 {
		http.Error(w, "vietqr not configured", http.StatusInternalServerError)
		return
	}

	addInfo := strings.ReplaceAll(code, "-", " ")
	addInfo = "G6 " + addInfo

	// ---- Call VietQR ----
	vreq := vietQRReq{
		AccountNo:   accountNo64,
		AccountName: accountName,
		AcqId:       acqID64,
		Amount:      total,
		AddInfo:     addInfo,
		Format:      "text",
		Template:    "compact",
	}

	b, _ := json.Marshal(vreq)
	httpReq, _ := http.NewRequestWithContext(ctx, "POST", vietQREndpoint, bytes.NewReader(b))
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("x-client-id", clientID)
	httpReq.Header.Set("x-api-key", apiKey)

	cl := &http.Client{Timeout: 10 * time.Second}
	resp, err := cl.Do(httpReq)
	if err != nil {
		http.Error(w, "vietqr request failed: "+err.Error(), http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		raw, _ := io.ReadAll(resp.Body)
		http.Error(w, fmt.Sprintf("vietqr api error: %d %s", resp.StatusCode, string(raw)), http.StatusBadGateway)
		return
	}

	vout := vietQRResp{}
	if err := json.NewDecoder(resp.Body).Decode(&vout); err != nil {
		http.Error(w, "vietqr bad json: "+err.Error(), http.StatusBadGateway)
		return
	}

	qrDataURL := vout.Data.QRDataURL
	qrCodeText := vout.Data.QRCode

	// notify owner: customer opened pay qr (giữ flow như bạn đang dùng)
	_, _ = h.DB.ExecContext(ctx, `
		INSERT INTO notifications(store_id, type, payload)
		VALUES(?, 'PAY_QR_OPENED', JSON_OBJECT('order_code', ?, 'amount', ?, 'order_type', ?))
	`, storeID, code, total, ordType)

	if h.SSE != nil {
		h.SSE.Broadcast(map[string]any{
			"store_id": storeID,
			"type":     "PAY_QR_OPENED",
			"payload":  map[string]any{"order_code": code, "amount": total, "order_type": ordType},
		})
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"order_code":  code,
		"amount":      total,
		"status":      "UNPAID",
		"qrDataURL":   qrDataURL,  // base64 image
		"qrCodeText":  qrCodeText, // text payload fallback
		"bank_hint":   "VietQR",
	})
}

func (h OrdersHandler) PayCash(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	storeID := storeIDFromRequest(r)
	code := chi.URLParam(r, "orderCode")
	token := orderTokenFromRequest(r)
	if code == "" || token == "" {
		http.Error(w, "order_code and order token required", http.StatusBadRequest)
		return
	}

	var orderID uint64
	var payStatus, ordType, ordStatus string
	err := h.DB.QueryRowContext(ctx, `
		SELECT id, payment_status, order_type, order_status
		FROM orders
		WHERE store_id=? AND order_code=? AND order_token_hash=SHA2(?, 256)
		LIMIT 1
	`, storeID, code, token).Scan(&orderID, &payStatus, &ordType, &ordStatus)
	if err != nil {
		http.Error(w, "order not found", http.StatusNotFound)
		return
	}
	if ordStatus != "ACTIVE" {
		http.Error(w, "order not active", http.StatusBadRequest)
		return
	}
	if payStatus == "PAID" {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"order_code": code,
			"status":     "PAID",
		})
		return
	}

	// calc total
	total := 0
	rows, err := h.DB.QueryContext(ctx, `SELECT qty, price FROM order_items WHERE order_id=?`, orderID)
	if err != nil {
		http.Error(w, "calc failed: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()
	for rows.Next() {
		var q, p int
		if err := rows.Scan(&q, &p); err != nil {
			http.Error(w, "scan items failed: "+err.Error(), http.StatusInternalServerError)
			return
		}
		if q > 0 && p >= 0 {
			total += q * p
		}
	}

	// (tuỳ chọn) lưu notifications — bạn đang làm kiểu này ở PayQR
	_, _ = h.DB.ExecContext(ctx, `
		INSERT INTO notifications(store_id, type, payload)
		VALUES(?, 'PAY_CASH_REQUESTED', JSON_OBJECT('order_code', ?, 'amount', ?, 'order_type', ?))
	`, storeID, code, total, ordType)

	// realtime
	if h.SSE != nil {
		h.SSE.Broadcast(map[string]any{
			"store_id": storeID,
			"type":     "PAY_CASH_REQUESTED",
			"payload":  map[string]any{"order_code": code, "amount": total, "order_type": ordType},
		})
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"order_code": code,
		"amount":     total,
		"status":     "UNPAID",
		"method":     "CASH",
		"ok":         true,
	})
}

func (h OrdersHandler) ListOwner(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)
	qp := r.URL.Query()

	// ===== filters =====
	orderStatus := strings.TrimSpace(qp.Get("order_status"))

	fulfillmentStatus := strings.TrimSpace(qp.Get("fulfillment_status"))
	if fulfillmentStatus == "" {
		fulfillmentStatus = strings.TrimSpace(qp.Get("fullfillment_status")) // support typo
	}

	paymentStatus := strings.TrimSpace(qp.Get("payment_status"))
	orderType := strings.TrimSpace(qp.Get("order_type"))
	orderCode := strings.TrimSpace(qp.Get("order_code"))
	queueDateRaw := strings.TrimSpace(qp.Get("queue_date")) // "YYYYMMDD_YYYYMMDD"

	// ===== sort =====
	sortBy := strings.ToLower(strings.TrimSpace(qp.Get("sort_by")))
	sortDir := strings.ToLower(strings.TrimSpace(qp.Get("sort_dir")))

	orderBy := "id DESC"
	if sortBy == "queue_position" {
		if sortDir != "asc" && sortDir != "desc" {
			sortDir = "asc"
		}
		orderBy = "queue_position " + strings.ToUpper(sortDir) + ", id DESC"
	}

	// ===== pagination (optional) =====
	// Nếu page không có -> legacy mode (LIMIT 100, trả array)
	pageStr := strings.TrimSpace(qp.Get("page"))
	pageSizeStr := strings.TrimSpace(qp.Get("page_size"))

	pagedMode := pageStr != ""
	page := 1
	pageSize := 20

	if pagedMode {
		if v, err := strconv.Atoi(pageStr); err == nil && v > 0 {
			page = v
		}
		if v, err := strconv.Atoi(pageSizeStr); err == nil && v > 0 {
			pageSize = v
		}
		// clamp để khỏi phá DB
		if pageSize > 200 {
			pageSize = 200
		}
	}

	// ===== build WHERE =====
	where := " WHERE store_id = ?"
	argsWhere := []any{storeID}

	if orderStatus != "" {
		where += " AND order_status = ?"
		argsWhere = append(argsWhere, orderStatus)
	}
	if fulfillmentStatus != "" {
		where += " AND fulfillment_status = ?"
		argsWhere = append(argsWhere, fulfillmentStatus)
	}
	if paymentStatus != "" {
		where += " AND payment_status = ?"
		argsWhere = append(argsWhere, paymentStatus)
	}
	if orderType != "" {
		where += " AND order_type = ?"
		argsWhere = append(argsWhere, orderType)
	}
	if orderCode != "" {
		where += " AND order_code LIKE ?"
		argsWhere = append(argsWhere, "%"+orderCode+"%")
	}

	// queue_date range -> queue_date (YYYYMMDD as int)
	if queueDateRaw != "" {
	    sep := "_"
	    if strings.Contains(queueDateRaw, "-") {
	        sep = "-"
	    }

	    parts := strings.Split(queueDateRaw, sep)
	    if len(parts) != 2 {
	        http.Error(w, "invalid queue_date, expected YYYYMMDD_YYYYMMDD", http.StatusBadRequest)
	        return
	    }

	    startRaw := strings.TrimSpace(parts[0])
	    endRaw := strings.TrimSpace(parts[1])

	    if len(startRaw) != 8 || len(endRaw) != 8 {
	        http.Error(w, "invalid queue_date, expected YYYYMMDD_YYYYMMDD", http.StatusBadRequest)
	        return
	    }

	    startInt, err := strconv.Atoi(startRaw)
	    if err != nil {
	        http.Error(w, "invalid queue_date start", http.StatusBadRequest)
	        return
	    }
	    endInt, err := strconv.Atoi(endRaw)
	    if err != nil {
	        http.Error(w, "invalid queue_date end", http.StatusBadRequest)
	        return
	    }

	    if endInt < startInt {
	        startInt, endInt = endInt, startInt
	    }

	    // NOTE: queue_date là dạng YYYYMMDD (int/string). Nếu DB là VARCHAR thì vẫn ok.
	    where += " AND queue_date >= ? AND queue_date <= ?"
	    argsWhere = append(argsWhere, startInt, endInt)
	}

	// ===== total count (only in paged mode) =====
	var total int64 = 0
	if pagedMode {
		countSQL := "SELECT COUNT(1) FROM orders" + where
		if err := h.DB.QueryRowContext(r.Context(), countSQL, argsWhere...).Scan(&total); err != nil {
			http.Error(w, "count failed", http.StatusInternalServerError)
			return
		}
	}

	// ===== orders query =====
	type Item struct {
		Name string `json:"name"`
		Qty  int    `json:"qty"`
	}
	type Row struct {
		ID                int64     `json:"id"`
		OrderCode         string    `json:"order_code"`
		STT               int       `json:"stt"`
		OrderStatus       string    `json:"order_status"`
		FulfillmentStatus string    `json:"fulfillment_status"`
		PaymentStatus     string    `json:"payment_status"`
		Note              string    `json:"note"`
		CreatedAt         time.Time `json:"created_at"`
		Items             []Item    `json:"items"`
	}

	out := make([]Row, 0)
	orderIDs := make([]int64, 0, pageSize)
	idxByID := make(map[int64]int, pageSize)

	selectSQL := `
		SELECT id, order_code, queue_position, order_status, fulfillment_status, payment_status, note, created_at
		FROM orders
	` + where + " ORDER BY " + orderBy

	var rows *sql.Rows
	var err error

	if pagedMode {
		offset := (page - 1) * pageSize
		selectSQL += " LIMIT ? OFFSET ?"
		args := append(append([]any{}, argsWhere...), pageSize, offset)
		rows, err = h.DB.QueryContext(r.Context(), selectSQL, args...)
	} else {
		// legacy
		selectSQL += " LIMIT 100"
		rows, err = h.DB.QueryContext(r.Context(), selectSQL, argsWhere...)
	}
	if err != nil {
		http.Error(w, "query failed", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	for rows.Next() {
		var rr Row
		if err := rows.Scan(
			&rr.ID, &rr.OrderCode, &rr.STT, &rr.OrderStatus,
			&rr.FulfillmentStatus, &rr.PaymentStatus, &rr.Note, &rr.CreatedAt,
		); err != nil {
			http.Error(w, "scan failed", http.StatusInternalServerError)
			return
		}
		rr.Items = make([]Item, 0)
		idxByID[rr.ID] = len(out)
		out = append(out, rr)
		orderIDs = append(orderIDs, rr.ID)
	}
	if err := rows.Err(); err != nil {
		http.Error(w, "rows failed", http.StatusInternalServerError)
		return
	}

	// ===== items =====
	if len(orderIDs) > 0 {
		placeholders := make([]string, len(orderIDs))
		args := make([]any, 0, len(orderIDs))
		for i, id := range orderIDs {
			placeholders[i] = "?"
			args = append(args, id)
		}

		q := `
			SELECT order_id, name, qty
			FROM order_items
			WHERE order_id IN (` + strings.Join(placeholders, ",") + `)
			ORDER BY order_id DESC, id ASC
		`

		itemRows, err := h.DB.QueryContext(r.Context(), q, args...)
		if err != nil {
			http.Error(w, "items query failed", http.StatusInternalServerError)
			return
		}
		defer itemRows.Close()

		for itemRows.Next() {
			var orderID int64
			var name string
			var qty int
			if err := itemRows.Scan(&orderID, &name, &qty); err != nil {
				http.Error(w, "items scan failed", http.StatusInternalServerError)
				return
			}
			if idx, ok := idxByID[orderID]; ok {
				out[idx].Items = append(out[idx].Items, Item{Name: name, Qty: qty})
			}
		}
		if err := itemRows.Err(); err != nil {
			http.Error(w, "items rows failed", http.StatusInternalServerError)
			return
		}
	}

	w.Header().Set("Content-Type", "application/json")

	// ✅ response
	if pagedMode {
		resp := struct {
			Items    []Row `json:"items"`
			Page     int   `json:"page"`
			PageSize int   `json:"page_size"`
			Total    int64 `json:"total"`
		}{
			Items: out, Page: page, PageSize: pageSize, Total: total,
		}
		_ = json.NewEncoder(w).Encode(resp)
		return
	}

	_ = json.NewEncoder(w).Encode(out)
}

func (h OrdersHandler) SetReady(w http.ResponseWriter, r *http.Request) {
	idStr := r.URL.Query().Get("id")
	id, _ := strconv.ParseInt(idStr, 10, 64)
	if id <= 0 {
		http.Error(w, "id required", http.StatusBadRequest)
		return
	}

	_, err := h.DB.ExecContext(r.Context(), `
		UPDATE orders
		SET fulfillment_status='READY'
		WHERE id=? AND order_status='ACTIVE'
	`, id)
	if err != nil {
		http.Error(w, "update failed", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
}

func (h OrdersHandler) SetPaid(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	storeID := storeIDFromRequest(r)

	idStr := r.URL.Query().Get("id")
	if idStr == "" {
		http.Error(w, "id required", http.StatusBadRequest)
		return
	}
	orderID64, err := strconv.ParseUint(idStr, 10, 64)
	if err != nil {
		http.Error(w, "bad id", http.StatusBadRequest)
		return
	}
	orderID := uint64(orderID64)

	method := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("method")))
	if method == "" {
		method = "CASH"
	}
	if method != "CASH" && method != "QR" && method != "MB" {
		http.Error(w, "method must be CASH|QR|MB", http.StatusBadRequest)
		return
	}

	tx, err := h.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		http.Error(w, "tx begin failed", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	// lock order
	var payStatus, ordStatus, deviceHashFromDB string
	err = tx.QueryRowContext(ctx, `
		SELECT payment_status, order_status, device_id_hash
		FROM orders
		WHERE id=? AND store_id=?
		FOR UPDATE
	`, orderID, storeID).Scan(&payStatus, &ordStatus, &deviceHashFromDB)
	if err != nil {
		http.Error(w, "order not found", http.StatusNotFound)
		return
	}

	if strings.ToUpper(ordStatus) == "CANCELED" {
		http.Error(w, "order canceled", http.StatusBadRequest)
		return
	}

	// idempotent: already paid
	if strings.ToUpper(payStatus) == "PAID" {
		_ = tx.Commit()
		w.WriteHeader(http.StatusOK)
		return
	}

	amount, err := orderTotalVND(ctx, tx, orderID)
	if err != nil {
		http.Error(w, "calc total failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	// insert payment
	_, err = tx.ExecContext(ctx, `
		INSERT INTO payments(store_id, order_id, method, amount)
		VALUES(?, ?, ?, ?)
	`, storeID, orderID, method, amount)
	if err != nil {
		http.Error(w, "insert payment failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	// update order payment_status
	// NOTE: Nếu bạn muốn paid là kết thúc đơn, hãy set thêm order_status='COMPLETED'
	// hoặc fulfillment_status='DONE' tuỳ flow.
	_, err = tx.ExecContext(ctx, `
		UPDATE orders
		SET payment_status='PAID'
		WHERE id=? AND store_id=?
	`, orderID, storeID)
	if err != nil {
		http.Error(w, "update order failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	// notification paid (trong tx)
	if err := insertNotificationTx(ctx, tx, storeID, "ORDER_PAID", map[string]any{
		"order_id": orderID,
		"method":   method,
		"amount":   amount,
	}); err != nil {
		http.Error(w, "insert notification failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "commit failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	// PAID rồi thì remove khỏi rate-limit unpaid
	rateLimitRemoveOrder(ctx, h.RDB, storeID, deviceHashFromDB, int64(orderID))

	w.WriteHeader(http.StatusOK)
}

func (h OrdersHandler) _ctxTimeout(ctx context.Context) (context.Context, context.CancelFunc) {
	return context.WithTimeout(ctx, 3*time.Second)
}

func bangkokNow() time.Time {
	loc, err := time.LoadLocation("Asia/Bangkok")
	if err != nil {
		loc = time.FixedZone("UTC+07", 7*3600)
	}
	return time.Now().In(loc)
}

func (h OrdersHandler) createNotification(ctx context.Context, storeID int64, typ string, payload any) {
	// best-effort: fail cũng kệ, foodcart không phải banking
	var p []byte
	if payload != nil {
		p, _ = json.Marshal(payload)
	}

	_, _ = h.DB.ExecContext(ctx,
		`INSERT INTO notifications(store_id, type, payload) VALUES(?, ?, ?)`,
		storeID, typ, p,
	)

	// ✅ SSE optional
	if h.SSE != nil {
		h.SSE.Broadcast(map[string]any{
			"type":     typ,
			"store_id": storeID,
			"payload":  payload,
		})
	}
}

func (h OrdersHandler) GetByToken(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)
	userID := UserIDFromRequest(r)

	orderCode := chi.URLParam(r, "orderCode")
	t := strings.TrimSpace(r.URL.Query().Get("t")) // raw order_token
	if orderCode == "" {
		http.Error(w, "order_code required", http.StatusBadRequest)
		return
	}

	// ===== auth condition =====
	// - guest: require t
	// - login: allow without t, but must match user_id AND ACTIVE+QUEUED
	where := `
		WHERE store_id=? AND order_code=? 
	`
	args := []any{storeID, orderCode}

	if t != "" {
		// guest path: token-based
		where += ` AND order_token_hash = SHA2(?, 256) `
		args = append(args, t)
	} else {
		// login path: user-based
		if userID <= 0 {
			http.Error(w, "order token required", http.StatusBadRequest)
			return
		}
		where += ` AND user_id=? AND order_status='ACTIVE' AND fulfillment_status='QUEUED' `
		args = append(args, userID)
	}

	var (
		id                int64
		queueDate         string
		queuePos          int
		orderStatus       string
		fulfillmentStatus string
		paymentStatus     string
		note              sql.NullString
		createdAt         time.Time
	)

	err := h.DB.QueryRowContext(r.Context(), `
		SELECT id, queue_date, queue_position, order_status, fulfillment_status, payment_status, note, created_at
		FROM orders
	`+where+`
		LIMIT 1
	`, args...).Scan(
		&id, &queueDate, &queuePos, &orderStatus, &fulfillmentStatus, &paymentStatus, &note, &createdAt,
	)
	if err == sql.ErrNoRows {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, "query failed", http.StatusInternalServerError)
		return
	}

	// load items
	rows, err := h.DB.QueryContext(r.Context(), `
		SELECT sku, name, qty, price
		FROM order_items
		WHERE store_id=? AND order_id=?
		ORDER BY id ASC
	`, storeID, id)
	if err != nil {
		http.Error(w, "items query failed", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	items := make([]map[string]any, 0)
	for rows.Next() {
		var sku, name string
		var qty, price int
		if err := rows.Scan(&sku, &name, &qty, &price); err != nil {
			http.Error(w, "items scan failed", http.StatusInternalServerError)
			return
		}
		items = append(items, map[string]any{
			"sku": sku, "name": name, "qty": qty, "price": price,
		})
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"order_id":           id,
		"order_code":         orderCode,
		"queue_date":         queueDate,
		"queue_position":     queuePos,
		"order_status":       orderStatus,
		"fulfillment_status": fulfillmentStatus,
		"payment_status":     paymentStatus,
		"note":               note.String,
		"items":              items,
		"created_at":          createdAt,
	})
}

// ---- GetOrders ----
// Filters (query params) supported now & future-proof:
// - device_id=...                 -> lịch sử đơn theo thiết bị (customer)
// - order_code=...                -> exact
// - order_status=ACTIVE|...       -> exact
// - fulfillment_status=QUEUED|...
// - payment_status=UNPAID|...
// - statuses=ACTIVE,CANCELED      -> IN list (optional, future)
// - from=2026-01-01 / RFC3339     -> created_at >=
// - to=2026-01-12 / RFC3339       -> created_at <=
// - q=keyword                     -> search order_code or note (optional)
// - limit, offset                 -> paging (limit capped)
// - with_items=1                  -> include items list (default 1 vì UI bạn cần)
// - sort=created_desc|created_asc -> ordering
func (h OrdersHandler) GetOrders(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)
	userID := UserIDFromRequest(r)

	// device: chỉ dùng cho guest, hoặc staff filter
	didHeader := strings.TrimSpace(r.Header.Get("X-Device-Id"))
	didQuery := qStr(r, "device_id") // chỉ staff mới được dùng
	deviceID := didHeader

	// Nếu staff => cho filter theo query; nếu không staff => ignore device_id query
	if isStaffReq(r) && didQuery != "" {
		deviceID = didQuery
	}

	orderCode := qStr(r, "order_code")
	orderStatus := strings.ToUpper(qStr(r, "order_status"))
	fulfillmentStatus := strings.ToUpper(qStr(r, "fulfillment_status"))
	paymentStatus := strings.ToUpper(qStr(r, "payment_status"))

	statuses := splitCSVUpper(qStr(r, "statuses")) // optional IN list
	fromT, hasFrom := qTimeRFC3339OrDate(r, "from")
	toT, hasTo := qTimeRFC3339OrDate(r, "to")

	kw := qStr(r, "q") // optional
	withItems := qInt(r, "with_items", 1) != 0

	limit := qInt(r, "limit", 30)
	if limit <= 0 {
		limit = 30
	}
	if limit > 100 {
		limit = 100
	}
	offset := qInt(r, "offset", 0)
	if offset < 0 {
		offset = 0
	}

	sort := strings.ToLower(qStr(r, "sort"))
	orderBy := "created_at DESC"
	if sort == "created_asc" {
		orderBy = "created_at ASC"
	}

	// ---- build WHERE ----
	where := make([]string, 0, 10)
	args := make([]any, 0, 10)

	where = append(where, "store_id=?")
	args = append(args, storeID)

	if !isStaffReq(r) {
		// customer thường: tự lock theo user_id nếu có, else device
		if userID > 0 {
			where = append(where, "user_id=?")
			args = append(args, userID)
		} else {
			if deviceID == "" {
				http.Error(w, "X-Device-Id required", http.StatusBadRequest)
				return
			}
			where = append(where, "device_id_hash=?")
			args = append(args, sha256hex(deviceID))
		}
	} else {
		// staff: tuỳ bạn, có thể không lock; hoặc lock theo store_id là đủ
		// Nếu staff muốn lọc theo user_id/device_id thì bạn thêm query param sau.
	}

	if orderCode != "" {
		where = append(where, "order_code=?")
		args = append(args, orderCode)
	}

	if orderStatus != "" {
		where = append(where, "order_status=?")
		args = append(args, orderStatus)
	}

	if fulfillmentStatus != "" {
		where = append(where, "fulfillment_status=?")
		args = append(args, fulfillmentStatus)
	}

	if paymentStatus != "" {
		where = append(where, "payment_status=?")
		args = append(args, paymentStatus)
	}

	if len(statuses) > 0 {
		where = append(where, "order_status IN ("+placeholders(len(statuses))+")")
		for _, s := range statuses {
			args = append(args, s)
		}
	}

	if hasFrom {
		where = append(where, "created_at >= ?")
		args = append(args, fromT)
	}
	if hasTo {
		// to is exclusive bound to avoid double count between pages/days
		where = append(where, "created_at <= ?")
		args = append(args, toT)
	}

	if kw != "" {
		// simple keyword search (optional)
		// order_code LIKE or note LIKE
		where = append(where, "(order_code LIKE ? OR note LIKE ?)")
		pat := "%" + kw + "%"
		args = append(args, pat, pat)
	}

	whereSQL := strings.Join(where, " AND ")

	sqlStr := `
		SELECT id, order_code, order_status, fulfillment_status, payment_status, note, created_at
		FROM orders
		WHERE ` + whereSQL + `
		ORDER BY ` + orderBy + `
		LIMIT ? OFFSET ?
	`

	rows, err := h.DB.QueryContext(r.Context(), sqlStr, append(args, limit, offset)...)
	if err != nil {
		Fail(
			w, r,
			http.StatusInternalServerError,
			"query failed",
			err,
			"GetOrders sql="+sqlStr+" args="+fmt.Sprintf("%v", args), // cần fmt
		)
		return
	}
	defer rows.Close()

	type orderRow struct {
		ID               int64
		OrderCode         string
		OrderStatus       string
		FulfillmentStatus string
		PaymentStatus     string
		Note              sql.NullString
		CreatedAt         time.Time
	}

	orders := make([]orderRow, 0, limit)
	orderIDs := make([]int64, 0, limit)

	for rows.Next() {
		var o orderRow
		if err := rows.Scan(
			&o.ID, &o.OrderCode,
			&o.OrderStatus, &o.FulfillmentStatus, &o.PaymentStatus,
			&o.Note, &o.CreatedAt,
		); err != nil {
			http.Error(w, "scan failed", http.StatusInternalServerError)
			return
		}
		orders = append(orders, o)
		orderIDs = append(orderIDs, o.ID)
	}
	if err := rows.Err(); err != nil {
		http.Error(w, "rows failed", http.StatusInternalServerError)
		return
	}

	// ---- optionally load items in batch ----
	itemsByOrder := map[int64][]map[string]any{}
	if withItems && len(orderIDs) > 0 {
		itemsByOrder, err = h.loadOrderItemsByIDs(r.Context(), storeID, orderIDs)
		if err != nil {
			http.Error(w, "items query failed", http.StatusInternalServerError)
			return
		}
	}

	// ---- build response ----
	respOrders := make([]map[string]any, 0, len(orders))
	for _, o := range orders {
		items := itemsByOrder[o.ID]
		total := 0
		for _, it := range items {
			qty, _ := it["qty"].(int)
			price, _ := it["price"].(int)
			total += qty * price
		}

		respOrders = append(respOrders, map[string]any{
			"order_id":           o.ID,
			"order_code":         o.OrderCode,
			"order_status":       o.OrderStatus,
			"fulfillment_status": o.FulfillmentStatus,
			"payment_status":     o.PaymentStatus,
			"note":               o.Note.String,
			"created_at":         o.CreatedAt,
			"items":              items,  // UI bạn cần items
			"total_amount":       total,  // compute for UI
		})
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{
		"orders": respOrders,
		"paging": map[string]any{
			"limit":  limit,
			"offset": offset,
			"count":  len(respOrders),
		},
	})
}

// load items for many orders in one query
func (h OrdersHandler) loadOrderItemsByIDs(ctx context.Context, storeID int64, orderIDs []int64) (map[int64][]map[string]any, error) {
	out := make(map[int64][]map[string]any, len(orderIDs))

	ph := placeholders(len(orderIDs))
	args := make([]any, 0, 1+len(orderIDs))
	args = append(args, storeID)
	for _, id := range orderIDs {
		args = append(args, id)
	}

	rows, err := h.DB.QueryContext(ctx, `
		SELECT order_id, sku, name, qty, price
		FROM order_items
		WHERE store_id=? AND order_id IN (`+ph+`)
		ORDER BY order_id ASC, id ASC
	`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var orderID int64
		var sku, name string
		var qty, price int
		if err := rows.Scan(&orderID, &sku, &name, &qty, &price); err != nil {
			return nil, err
		}
		out[orderID] = append(out[orderID], map[string]any{
			"sku": sku, "name": name, "qty": qty, "price": price,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

func (h OrdersHandler) UpdateByToken(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)
	userID := UserIDFromRequest(r)

	orderCode := chi.URLParam(r, "orderCode")
	t := strings.TrimSpace(r.URL.Query().Get("t")) // raw order token (NOT hashed)
	if orderCode == "" {
		http.Error(w, "order_code required", http.StatusBadRequest)
		return
	}

	// device id: guest bắt buộc, authed optional
	did := strings.TrimSpace(r.Header.Get("X-Device-Id"))
	didHash := ""
	if did != "" {
		didHash = sha256hex(did)
	}
	if userID == 0 && didHash == "" {
		http.Error(w, "X-Device-Id required", http.StatusBadRequest)
		return
	}

	// Nếu không có t thì chỉ user login mới được update
	if t == "" && userID == 0 {
		http.Error(w, "order token required", http.StatusBadRequest)
		return
	}

	req := UpdateOrderReq{}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad json", http.StatusBadRequest)
		return
	}
	if len(req.Items) == 0 {
		http.Error(w, "items required", http.StatusBadRequest)
		return
	}

	type NotiItem struct {
		Name string `json:"name"`
		Qty  int    `json:"qty"`
	}

	// new snapshot
	noteNew := strings.TrimSpace(req.Note)
	itemsNew := make([]NotiItem, 0, len(req.Items))
	for _, it := range req.Items {
		if it.Qty <= 0 {
			continue
		}
		name := strings.TrimSpace(it.Name)
		if name == "" {
			name = strings.TrimSpace(it.SKU)
		}
		itemsNew = append(itemsNew, NotiItem{Name: name, Qty: it.Qty})
	}
	if len(itemsNew) == 0 {
		http.Error(w, "items invalid", http.StatusBadRequest)
		return
	}

	tx, err := h.DB.BeginTx(r.Context(), &sql.TxOptions{})
	if err != nil {
		http.Error(w, "tx begin failed", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	// ---- lock row + auth condition ----
	// rule:
	// - userID>0: require user_id match; t optional (if provided, must match)
	// - userID==0: require device match + t required
	baseSQL := `
		SELECT id
		FROM orders
		WHERE store_id=?
		  AND order_code=?
		  AND order_status='ACTIVE'
		  AND fulfillment_status='QUEUED'
		  AND created_at >= (NOW() - INTERVAL 5 HOUR)
	`
	args := []any{storeID, orderCode}

	// token condition (if provided)
	if t != "" {
		baseSQL += " AND order_token_hash = SHA2(?, 256)"
		args = append(args, t) // raw token
	}

	// ownership condition
	if userID > 0 {
		baseSQL += " AND user_id=?"
		args = append(args, userID)
	} else {
		baseSQL += " AND device_id_hash=?"
		args = append(args, didHash)
	}

	baseSQL += " FOR UPDATE"

	var orderID int64
	err = tx.QueryRowContext(r.Context(), baseSQL, args...).Scan(&orderID)
	if err == sql.ErrNoRows {
		http.Error(w, "not allowed", http.StatusForbidden)
		return
	}
	if err != nil {
		http.Error(w, "query failed", http.StatusInternalServerError)
		return
	}

	// ---- old snapshot ----
	var noteOld sql.NullString
	if err := tx.QueryRowContext(r.Context(), `SELECT note FROM orders WHERE id=?`, orderID).Scan(&noteOld); err != nil {
		http.Error(w, "query failed", http.StatusInternalServerError)
		return
	}

	rows, err := tx.QueryContext(r.Context(), `
		SELECT name, qty
		FROM order_items
		WHERE store_id=? AND order_id=?
		ORDER BY id ASC
	`, storeID, orderID)
	if err != nil {
		http.Error(w, "query failed", http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	itemsOld := make([]NotiItem, 0)
	for rows.Next() {
		var name string
		var qty int
		if err := rows.Scan(&name, &qty); err != nil {
			http.Error(w, "scan failed", http.StatusInternalServerError)
			return
		}
		name = strings.TrimSpace(name)
		if qty > 0 && name != "" {
			itemsOld = append(itemsOld, NotiItem{Name: name, Qty: qty})
		}
	}
	if err := rows.Err(); err != nil {
		http.Error(w, "scan failed", http.StatusInternalServerError)
		return
	}

	// ---- update note ----
	_, err = tx.ExecContext(r.Context(), `UPDATE orders SET note=? WHERE id=?`, noteNew, orderID)
	if err != nil {
		http.Error(w, "update failed", http.StatusInternalServerError)
		return
	}

	// ---- replace items (MVP) ----
	_, err = tx.ExecContext(r.Context(), `DELETE FROM order_items WHERE store_id=? AND order_id=?`, storeID, orderID)
	if err != nil {
		http.Error(w, "delete items failed", http.StatusInternalServerError)
		return
	}

	for _, it := range req.Items {
		if it.Qty <= 0 {
			continue
		}
		_, err := tx.ExecContext(r.Context(), `
			INSERT INTO order_items(store_id, order_id, sku, name, qty, price)
			VALUES (?, ?, ?, ?, ?, ?)
		`, storeID, orderID, it.SKU, it.Name, it.Qty, it.Price)
		if err != nil {
			http.Error(w, "insert items failed", http.StatusInternalServerError)
			return
		}
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "commit failed", http.StatusInternalServerError)
		return
	}

	// ---- diff summary ----
	toMap := func(list []NotiItem) map[string]int {
		m := map[string]int{}
		for _, it := range list {
			if it.Name == "" || it.Qty <= 0 {
				continue
			}
			m[it.Name] += it.Qty
		}
		return m
	}

	oldM := toMap(itemsOld)
	newM := toMap(itemsNew)

	added := make([]NotiItem, 0)
	removed := make([]NotiItem, 0)
	changed := make([]map[string]any, 0)

	for name, oldQty := range oldM {
		newQty, ok := newM[name]
		if !ok {
			removed = append(removed, NotiItem{Name: name, Qty: oldQty})
			continue
		}
		if newQty != oldQty {
			changed = append(changed, map[string]any{"name": name, "from": oldQty, "to": newQty})
		}
	}
	for name, newQty := range newM {
		if _, ok := oldM[name]; !ok {
			added = append(added, NotiItem{Name: name, Qty: newQty})
		}
	}

	noteOldStr := ""
	if noteOld.Valid {
		noteOldStr = strings.TrimSpace(noteOld.String)
	}

	h.createNotification(r.Context(), storeID, "ORDER_UPDATED", map[string]any{
		"order_id":   orderID,
		"order_code": orderCode,
		"user_id":    userID,

		"note_old": noteOldStr,
		"note_new": noteNew,

		"items_old": itemsOld,
		"items_new": itemsNew,

		"added":   added,
		"removed": removed,
		"changed": changed,
	})

	w.WriteHeader(http.StatusOK)
}

func (h OrdersHandler) CancelByToken(w http.ResponseWriter, r *http.Request) {
	storeID := storeIDFromRequest(r)
	userID := UserIDFromRequest(r)

	orderCode := chi.URLParam(r, "orderCode")
	t := strings.TrimSpace(r.URL.Query().Get("t")) // raw order token

	if orderCode == "" {
		http.Error(w, "order_code required", http.StatusBadRequest)
		return
	}

	did := strings.TrimSpace(r.Header.Get("X-Device-Id"))
	didHash := ""
	if did != "" {
		didHash = sha256hex(did)
	}
	if userID == 0 && didHash == "" {
		http.Error(w, "X-Device-Id required", http.StatusBadRequest)
		return
	}
	if t == "" && userID == 0 {
		http.Error(w, "order token required", http.StatusBadRequest)
		return
	}

	// build SQL
	sqlStr := `
		UPDATE orders
		SET order_status='CANCELED',
		    reclaim_until = (NOW() + INTERVAL 10 MINUTE)
		WHERE store_id=?
		  AND order_code=?
		  AND order_status='ACTIVE'
		  AND fulfillment_status='QUEUED'
		  AND created_at >= (NOW() - INTERVAL 5 HOUR)
	`
	args := []any{storeID, orderCode}

	if t != "" {
		sqlStr += " AND order_token_hash = SHA2(?, 256)"
		args = append(args, t)
	}

	if userID > 0 {
		sqlStr += " AND user_id=?"
		args = append(args, userID)
	} else {
		sqlStr += " AND device_id_hash=?"
		args = append(args, didHash)
	}

	res, err := h.DB.ExecContext(r.Context(), sqlStr, args...)
	if err != nil {
		http.Error(w, "update failed", http.StatusInternalServerError)
		return
	}
	aff, _ := res.RowsAffected()
	if aff == 0 {
		http.Error(w, "not allowed", http.StatusForbidden)
		return
	}

	h.createNotification(r.Context(), storeID, "ORDER_CANCELED", map[string]any{
		"order_code": orderCode,
		"user_id":    userID,
	})

	w.WriteHeader(http.StatusOK)
}

func orderTotalVND(ctx context.Context, tx *sql.Tx, orderID uint64) (int, error) {
  rows, err := tx.QueryContext(ctx, `SELECT qty, price FROM order_items WHERE order_id=?`, orderID)
  if err != nil { return 0, err }
  defer rows.Close()

  total := 0
  for rows.Next() {
    var qty, price int
    if err := rows.Scan(&qty, &price); err != nil { return 0, err }
    if qty > 0 && price > 0 {
      total += qty * price
    }
  }
  return total, nil
}

func (h OrdersHandler) CreateRemote(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	storeID := storeIDFromRequest(r)
	userID := UserIDFromRequest(r)

	// remote enabled
	var remoteEnabled int
	err := h.DB.QueryRowContext(ctx, `SELECT remote_enabled FROM store_settings WHERE store_id=?`, storeID).Scan(&remoteEnabled)
	if err != nil {
		http.Error(w, "store not found", http.StatusBadRequest)
		return
	}
	if remoteEnabled != 1 {
		http.Error(w, "remote disabled", http.StatusForbidden)
		return
	}

	req := CreateRemoteReq{}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad json: "+err.Error(), http.StatusBadRequest)
		return
	}

	// device id: ưu tiên header X-Device-Id
	req.DeviceID = strings.TrimSpace(req.DeviceID)
	hdr := strings.TrimSpace(r.Header.Get("X-Device-Id"))
	if hdr != "" {
		req.DeviceID = hdr
	}
	if req.DeviceID == "" {
		http.Error(w, "device_id required", http.StatusBadRequest)
		return
	}

	if len(req.Items) == 0 {
		http.Error(w, "items required", http.StatusBadRequest)
		return
	}

	// sanitize items
	items := make([]CreateItemInput, 0, len(req.Items))
	for _, it := range req.Items {
		it.SKU = strings.TrimSpace(it.SKU)
		it.Name = strings.TrimSpace(it.Name)
		if it.SKU == "" || it.Name == "" || it.Qty <= 0 || it.Price < 0 {
			continue
		}
		items = append(items, it)
	}
	if len(items) == 0 {
		http.Error(w, "items invalid", http.StatusBadRequest)
		return
	}

	// rate limit: ưu tiên user_id nếu có, fallback device
	now := bangkokNow()
	bucket30 := fmt.Sprintf("%sT%02d", now.Format("20060102"), (now.Hour()*60+now.Minute())/30)

	rlKey := ""
	if userID > 0 {
		rlKey = fmt.Sprintf("rl:create:%d:u:%d:%s", storeID, userID, bucket30)
	} else {
		rlKey = fmt.Sprintf("rl:create:%d:d:%s:%s", storeID, sha256hex(req.DeviceID), bucket30)
	}

	n, _ := h.RDB.Incr(ctx, rlKey).Result()
	if n == 1 {
		h.RDB.Expire(ctx, rlKey, 35*time.Minute)
	}
	if n > 2 {
		http.Error(w, "rate limited", http.StatusTooManyRequests)
		return
	}

	// queue counter (dùng Redis như CreateOnsite để thống nhất)
	queueDate := now.Format("20060102")
	ctrKey := fmt.Sprintf("ctr:%d:%s", storeID, queueDate)

	stt, err := h.RDB.Incr(ctx, ctrKey).Result()
	if err != nil {
		http.Error(w, "counter error", http.StatusInternalServerError)
		return
	}
	if stt == 1 {
		h.RDB.Expire(ctx, ctrKey, 72*time.Hour)
	}
	orderCode := fmt.Sprintf("%s-%03d", queueDate, stt)

	rawToken, err := randTokenHex(24) // giống onsite
	if err != nil {
		http.Error(w, "token error", http.StatusInternalServerError)
		return
	}
	tokenHash := sha256hex(rawToken)
	deviceHash := sha256hex(req.DeviceID)

	tx, err := h.DB.BeginTx(ctx, &sql.TxOptions{})
	if err != nil {
		http.Error(w, "tx begin failed", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	res, err := tx.ExecContext(ctx, `
		INSERT INTO orders
		(store_id, user_id, order_type, order_code, queue_date, queue_position, device_id_hash, order_token_hash,
		 order_status, fulfillment_status, payment_status, note, created_at, updated_at)
		VALUES (?, ?, 'REMOTE', ?, ?, ?, ?, ?, 'ACTIVE', 'QUEUED', 'UNPAID', ?, NOW(), NOW())
	`,
		storeID,
		sql.NullInt64{Int64: userID, Valid: userID > 0},
		orderCode, queueDate, int(stt),
		deviceHash, tokenHash,
		strings.TrimSpace(req.Note),
	)
	if err != nil {
		http.Error(w, "insert order failed: "+err.Error(), http.StatusInternalServerError)
		return
	}
	oid, _ := res.LastInsertId()

	for _, it := range items {
		_, err := tx.ExecContext(ctx, `
			INSERT INTO order_items(store_id, order_id, sku, name, qty, price)
			VALUES (?, ?, ?, ?, ?, ?)
		`, storeID, oid, it.SKU, it.Name, it.Qty, it.Price)
		if err != nil {
			http.Error(w, "insert items failed: "+err.Error(), http.StatusInternalServerError)
			return
		}
	}

	if err := insertNotificationTx(ctx, tx, storeID, "ORDER_CREATED_REMOTE", map[string]any{
		"order_id":   oid,
		"order_code": orderCode,
		"user_id":    userID,
		"stt":        int(stt),
	}); err != nil {
		http.Error(w, "insert notification failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "commit failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if h.SSE != nil {
		h.SSE.Broadcast(map[string]any{
			"store_id": storeID,
			"type":     "ORDER_CREATED_REMOTE",
			"payload":  map[string]any{"order_id": oid, "order_code": orderCode, "user_id": userID, "stt": int(stt)},
		})
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"order_id":    oid,
		"order_code":  orderCode,
		"order_token": rawToken,
		"stt":         int(stt),
	})
}

func (h OrdersHandler) GetPayQRByToken(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	storeID, err := getStoreID(r)
	if err != nil {
		http.Error(w, "bad store_id", http.StatusBadRequest)
		return
	}
	orderCode := chi.URLParam(r, "orderCode")
	token := r.URL.Query().Get("t")
	if orderCode == "" || token == "" {
		http.Error(w, "missing orderCode/token", http.StatusBadRequest)
		return
	}

	// verify token_hash
	tokenHash := sha256hex(token)

	var orderID int64
	var payStatus, ordStatus string
	err = h.DB.QueryRowContext(ctx, `
		SELECT id, payment_status, order_status
		FROM orders
		WHERE store_id=? AND order_code=? AND order_token_hash=SHA2(?, 256)
		LIMIT 1
	`, storeID, orderCode, tokenHash).Scan(&orderID, &payStatus, &ordStatus)
	if err != nil {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	if ordStatus != "ACTIVE" || payStatus == "PAID" {
		http.Error(w, "invalid status", http.StatusBadRequest)
		return
	}

	var amount int64
	_ = h.DB.QueryRowContext(ctx, `
		SELECT COALESCE(SUM(qty*price),0)
		FROM order_items
		WHERE order_id=?
	`, orderID).Scan(&amount)

	// MVP: trả text/payload để FE show, sau này thay bằng VietQR/MB
	out := map[string]any{
		"store_id":   storeID,
		"order_code": orderCode,
		"order_id":   orderID,
		"amount":     amount,
		"qr_text":    "MB_VIETQR_PLACEHOLDER|" + orderCode, // bạn thay sau
	}

	// notify owner: khách đã mở màn thanh toán
	if h.SSE != nil {
		h.SSE.Broadcast(map[string]any{
			"store_id": storeID,
			"type":     "PAY_QR_OPENED",
			"payload":  map[string]any{"order_code": orderCode, "amount": amount},
		})
	}

	writeJSON(w, out)
}

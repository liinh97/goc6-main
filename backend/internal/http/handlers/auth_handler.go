package handlers

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
)

type AuthHandler struct {
	DB *sql.DB
}

type loginReq struct {
	Phone    string `json:"phone"`
	Password string `json:"password"`
	StoreID  int64  `json:"store_id,omitempty"`
}
type registerReq struct {
	Phone    string `json:"phone"`
	Password string `json:"password"`
	StoreID  int64  `json:"store_id,omitempty"`
}
type repassReq struct {
	Phone       string `json:"phone"`
	NewPassword string `json:"new_password"`
	StoreID     int64  `json:"store_id,omitempty"`
}

func sqlNullInt64(v int64) any {
	if v == 0 {
		return nil
	}
	return v
}

func (h AuthHandler) RegisterCustomer(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSONStatus(w, http.StatusMethodNotAllowed, map[string]any{"error": "method_not_allowed"})
		return
	}
	if h.DB == nil {
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "db_not_ready"})
		return
	}

	var req registerReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "bad_json"})
		return
	}

	req.Phone = normPhone(req.Phone)
	if !isPhoneOK(req.Phone) {
		writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "invalid_phone"})
		return
	}
	if !isPassOK(req.Password) {
		writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "password_too_short"})
		return
	}

	// ✅ check exists
	var tmp int
	if err := h.DB.QueryRowContext(r.Context(),
		`SELECT 1 FROM users WHERE phone=? LIMIT 1`, req.Phone,
	).Scan(&tmp); err == nil {
		writeJSONStatus(w, http.StatusConflict, map[string]any{"error": "phone_exists"})
		return
	} else if !errors.Is(err, sql.ErrNoRows) {
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "db_error"})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "hash_failed"})
		return
	}

	now := time.Now()
	role := "CUSTOMER"
	storeID := req.StoreID
	if storeID == 0 {
		storeID = 1
	}

	res, err := h.DB.ExecContext(r.Context(), `
		INSERT INTO users (store_id, role, phone, password_hash, status, created_at, updated_at)
		VALUES (?, ?, ?, ?, 1, ?, ?)
	`, sqlNullInt64(storeID), role, req.Phone, string(hash), now, now)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "duplicate") {
			writeJSONStatus(w, http.StatusConflict, map[string]any{"error": "phone_exists"})
			return
		}
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "db_error"})
		return
	}

	id, _ := res.LastInsertId()

	tok, err := makeToken(id, req.Phone, role, storeID)
	if err != nil {
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "token_failed"})
		return
	}

	writeJSONStatus(w, http.StatusOK, map[string]any{
		"ok":    true,
		"token": tok,
		"user":  map[string]any{"id": id, "phone": req.Phone, "role": role, "store_id": storeID},
	})
}

func (h AuthHandler) LoginCustomer(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSONStatus(w, http.StatusMethodNotAllowed, map[string]any{"error": "method_not_allowed"})
		return
	}
	if h.DB == nil {
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "db_not_ready"})
		return
	}

	var req loginReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "bad_json"})
		return
	}

	req.Phone = normPhone(req.Phone)
	if !isPhoneOK(req.Phone) {
		writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "invalid_phone"})
		return
	}
	if !isPassOK(req.Password) {
		writeJSONStatus(w, http.StatusUnauthorized, map[string]any{"error": "invalid_credentials"})
		return
	}

	var (
		id      int64
		storeID sql.NullInt64
		role    string
		phoneDB string
		hash    string
		status  int
	)

	err := h.DB.QueryRowContext(r.Context(), `
		SELECT id, store_id, role, phone, password_hash, status
		FROM users
		WHERE phone=?
		LIMIT 1
	`, req.Phone).Scan(&id, &storeID, &role, &phoneDB, &hash, &status)

	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			writeJSONStatus(w, http.StatusUnauthorized, map[string]any{"error": "invalid_credentials"})
			return
		}
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "db_error"})
		return
	}

	if role != "CUSTOMER" {
		writeJSONStatus(w, http.StatusForbidden, map[string]any{"error": "role_not_allowed"})
		return
	}
	if status != 1 {
		writeJSONStatus(w, http.StatusForbidden, map[string]any{"error": "account_disabled"})
		return
	}
	if bcrypt.CompareHashAndPassword([]byte(hash), []byte(req.Password)) != nil {
		writeJSONStatus(w, http.StatusUnauthorized, map[string]any{"error": "invalid_credentials"})
		return
	}

	now := time.Now()
	_, _ = h.DB.ExecContext(r.Context(), `UPDATE users SET last_login_at=?, updated_at=? WHERE id=?`, now, now, id)

	sid := int64(1)
	if storeID.Valid && storeID.Int64 > 0 {
		sid = storeID.Int64
	}

	tok, err := makeToken(id, phoneDB, role, sid)
	if err != nil {
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "token_failed"})
		return
	}

	writeJSONStatus(w, http.StatusOK, map[string]any{
		"ok":    true,
		"token": tok,
		"user":  map[string]any{"id": id, "phone": phoneDB, "role": role, "store_id": sid},
	})
}

func (h AuthHandler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSONStatus(w, http.StatusMethodNotAllowed, map[string]any{"error": "method_not_allowed"})
		return
	}
	if h.DB == nil {
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "db_not_ready"})
		return
	}

	var req repassReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "bad_json"})
		return
	}

	req.Phone = normPhone(req.Phone)
	if !isPhoneOK(req.Phone) {
		writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "invalid_phone"})
		return
	}
	if !isPassOK(req.NewPassword) {
		writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "password_too_short"})
		return
	}

	var id int64
	var role string
	err := h.DB.QueryRowContext(r.Context(), `SELECT id, role FROM users WHERE phone=? LIMIT 1`, req.Phone).Scan(&id, &role)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			writeJSONStatus(w, http.StatusNotFound, map[string]any{"error": "not_found"})
			return
		}
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "db_error"})
		return
	}
	if role != "CUSTOMER" {
		writeJSONStatus(w, http.StatusForbidden, map[string]any{"error": "role_not_allowed"})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.NewPassword), bcrypt.DefaultCost)
	if err != nil {
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "hash_failed"})
		return
	}

	_, err = h.DB.ExecContext(r.Context(),
		`UPDATE users SET password_hash=?, updated_at=? WHERE id=? LIMIT 1`,
		string(hash), time.Now(), id,
	)
	if err != nil {
		writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "db_error"})
		return
	}

	writeJSONStatus(w, http.StatusOK, map[string]any{"ok": true})
}

func (h AuthHandler) LoginOwner(w http.ResponseWriter, r *http.Request) {
  if r.Method != http.MethodPost {
    writeJSONStatus(w, http.StatusMethodNotAllowed, map[string]any{"error": "method_not_allowed"})
    return
  }
  if h.DB == nil {
    writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "db_not_ready"})
    return
  }

  var req loginReq
  if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
    writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "bad_json"})
    return
  }

  req.Phone = normPhone(req.Phone)
  if !isPhoneOK(req.Phone) {
    writeJSONStatus(w, http.StatusBadRequest, map[string]any{"error": "invalid_phone"})
    return
  }
  if !isPassOK(req.Password) {
    writeJSONStatus(w, http.StatusUnauthorized, map[string]any{"error": "invalid_credentials"})
    return
  }

  var (
    id      int64
    storeID sql.NullInt64
    role    string
    phoneDB string
    hash    string
    status  int
  )

  err := h.DB.QueryRowContext(r.Context(), `
    SELECT id, store_id, role, phone, password_hash, status
    FROM users
    WHERE phone=?
    LIMIT 1
  `, req.Phone).Scan(&id, &storeID, &role, &phoneDB, &hash, &status)

  if err != nil {
    if errors.Is(err, sql.ErrNoRows) {
      writeJSONStatus(w, http.StatusUnauthorized, map[string]any{"error": "invalid_credentials"})
      return
    }
    writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "db_error"})
    return
  }

  ru := strings.ToUpper(strings.TrimSpace(role))
	if ru != "OWNER" && ru != "STAFF" {
	  writeJSONStatus(w, http.StatusForbidden, map[string]any{"error":"role_not_allowed"})
	  return
	}
  if status != 1 {
    writeJSONStatus(w, http.StatusForbidden, map[string]any{"error": "account_disabled"})
    return
  }
  if bcrypt.CompareHashAndPassword([]byte(hash), []byte(req.Password)) != nil {
    writeJSONStatus(w, http.StatusUnauthorized, map[string]any{"error": "invalid_credentials"})
    return
  }

  now := time.Now()
  _, _ = h.DB.ExecContext(r.Context(), `UPDATE users SET last_login_at=?, updated_at=? WHERE id=?`, now, now, id)

  sid := int64(1)
  if storeID.Valid && storeID.Int64 > 0 {
    sid = storeID.Int64
  }

  tok, err := makeToken(id, phoneDB, role, sid)
  if err != nil {
    writeJSONStatus(w, http.StatusInternalServerError, map[string]any{"error": "token_failed"})
    return
  }

  writeJSONStatus(w, http.StatusOK, map[string]any{
    "ok":    true,
    "token": tok,
    "user":  map[string]any{"id": id, "phone": phoneDB, "role": role, "store_id": sid},
  })
}

package handlers

import (
  "context"
  "crypto/hmac"
  "crypto/sha256"
  "encoding/base64"
  "encoding/json"
  "net/http"
  "os"
  "strconv"
  "strings"
)

type ctxKey string

const ctxAuthUser ctxKey = "auth_user"

type AuthUser struct {
  ID      int64  `json:"id"`
  Phone   string `json:"phone"`
  Role    string `json:"role"`
  StoreID int64  `json:"store_id"`
}

func tokenSecret() []byte {
  s := strings.TrimSpace(os.Getenv("TOKEN_SECRET"))
  return []byte(s)
}

func b64urlEncode(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }
func b64urlDecode(s string) ([]byte, error) { return base64.RawURLEncoding.DecodeString(s) }

func signPayload(payload []byte) []byte {
  mac := hmac.New(sha256.New, tokenSecret())
  mac.Write(payload)
  return mac.Sum(nil)
}

func makeToken(userID int64, phone string, role string, storeID int64) (string, error) {
  payload := []byte(
    `{"id":` + strconv.FormatInt(userID, 10) +
      `,"phone":"` + phone + `"` +
      `,"role":"` + role + `"` +
      `,"store_id":` + strconv.FormatInt(storeID, 10) + `}`,
  )
  sig := signPayload(payload)
  return b64urlEncode(payload) + "." + b64urlEncode(sig), nil
}

func parseToken(tok string) (*AuthUser, bool) {
  tok = strings.TrimSpace(tok)
  if tok == "" {
    return nil, false
  }
  parts := strings.Split(tok, ".")
  if len(parts) != 2 {
    return nil, false
  }
  payload, err := b64urlDecode(parts[0])
  if err != nil {
    return nil, false
  }
  sig, err := b64urlDecode(parts[1])
  if err != nil {
    return nil, false
  }
  expect := signPayload(payload)
  if !hmac.Equal(sig, expect) {
    return nil, false
  }
  var u AuthUser
  if err := json.Unmarshal(payload, &u); err != nil {
    return nil, false
  }
  if u.ID <= 0 || strings.TrimSpace(u.Role) == "" {
    return nil, false
  }
  if u.StoreID <= 0 {
    u.StoreID = 1
  }
  u.Role = strings.ToUpper(strings.TrimSpace(u.Role))
  return &u, true
}

func tokenFromRequest(r *http.Request) string {
  // Authorization: Bearer xxx
  if v := strings.TrimSpace(r.Header.Get("Authorization")); v != "" {
    vl := strings.ToLower(v)
    if strings.HasPrefix(vl, "bearer ") {
      return strings.TrimSpace(v[7:])
    }
    return v
  }
  for _, k := range []string{"X-Auth-Token", "X-Owner-Token", "X-Customer-Token"} {
    if v := strings.TrimSpace(r.Header.Get(k)); v != "" {
      return v
    }
  }
  // SSE: query auth=...
  if v := strings.TrimSpace(r.URL.Query().Get("auth")); v != "" {
    return v
  }
  return ""
}

func (h AuthHandler) Middleware(next http.Handler) http.Handler {
  return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
    tok := tokenFromRequest(r)
    if tok == "" {
      next.ServeHTTP(w, r)
      return
    }
    u, ok := parseToken(tok)
    if !ok {
      w.Header().Set("Content-Type", "application/json")
      w.WriteHeader(http.StatusUnauthorized)
      _ = json.NewEncoder(w).Encode(map[string]any{"error": "invalid_token"})
      return
    }
    ctx := context.WithValue(r.Context(), ctxAuthUser, *u)
    next.ServeHTTP(w, r.WithContext(ctx))
  })
}

func GetAuthUser(r *http.Request) (AuthUser, bool) {
  v := r.Context().Value(ctxAuthUser)
  u, ok := v.(AuthUser)
  return u, ok
}

func (h AuthHandler) RequireAnyRole(roles ...string) func(http.Handler) http.Handler {
  allow := map[string]struct{}{}
  for _, rr := range roles {
    rr = strings.ToUpper(strings.TrimSpace(rr))
    if rr != "" {
      allow[rr] = struct{}{}
    }
  }
  return func(next http.Handler) http.Handler {
    return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
      u, ok := GetAuthUser(r)
      if !ok {
        w.Header().Set("Content-Type", "application/json")
        w.WriteHeader(http.StatusUnauthorized)
        _ = json.NewEncoder(w).Encode(map[string]any{"error": "missing_token"})
        return
      }
      if _, yes := allow[u.Role]; !yes {
        w.Header().Set("Content-Type", "application/json")
        w.WriteHeader(http.StatusForbidden)
        _ = json.NewEncoder(w).Encode(map[string]any{"error": "role_not_allowed"})
        return
      }
      next.ServeHTTP(w, r)
    })
  }
}

func (h AuthHandler) RequireRole(role string) func(http.Handler) http.Handler {
  role = strings.ToUpper(strings.TrimSpace(role))
  return h.RequireAnyRole(role)
}

// Prefer token store_id; fallback query store_id; fallback 1
func StoreIDFromRequest(r *http.Request) int64 {
  if u, ok := GetAuthUser(r); ok && u.StoreID > 0 {
    return u.StoreID
  }
  if v := strings.TrimSpace(r.URL.Query().Get("store_id")); v != "" {
    if n, err := strconv.ParseInt(v, 10, 64); err == nil && n > 0 {
      return n
    }
  }
  return 1
}

// Return user_id if authed, else 0
func UserIDFromRequest(r *http.Request) int64 {
  if u, ok := GetAuthUser(r); ok && u.ID > 0 {
    return u.ID
  }
  return 0
}

// Convenience: require token (regardless of role)
func RequireAuth(next http.Handler) http.Handler {
  return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
    if _, ok := GetAuthUser(r); !ok {
      w.Header().Set("Content-Type", "application/json")
      w.WriteHeader(http.StatusUnauthorized)
      _ = json.NewEncoder(w).Encode(map[string]any{"error": "missing_token"})
      return
    }
    next.ServeHTTP(w, r)
  })
}

func isStaffReq(r *http.Request) bool {
  u, ok := GetAuthUser(r)
  if !ok { return false }
  return u.Role == "OWNER" || u.Role == "STAFF"
}

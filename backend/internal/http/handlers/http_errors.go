package handlers

import (
	"log"
	"net/http"
)

// Fail: log nội bộ đầy đủ + trả message gọn cho client kèm rid.
// Nếu DEBUG=1 thì trả luôn err/detail để dev khỏi grep log.
func Fail(w http.ResponseWriter, r *http.Request, status int, publicMsg string, err error, detail string) {
	rid := requestID(w, r)

	// log nội bộ
	if err != nil {
		log.Printf("[rid=%s] %s: %v | %s", rid, publicMsg, err, detail)
	} else {
		log.Printf("[rid=%s] %s | %s", rid, publicMsg, detail)
	}

	// trả cho client
	if isDebug() {
		if err != nil {
			http.Error(w, publicMsg+" (rid="+rid+"): "+err.Error(), status)
			return
		}
		http.Error(w, publicMsg+" (rid="+rid+")", status)
		return
	}

	http.Error(w, publicMsg+" (rid="+rid+")", status)
}

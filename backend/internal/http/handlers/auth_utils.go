package handlers

import "strings"

func normPhone(s string) string { return strings.TrimSpace(s) }

func isPhoneOK(p string) bool {
	if p == "" { return false }
	for _, ch := range p {
		if ch < '0' || ch > '9' { return false }
	}
	return len(p) >= 9 && len(p) <= 11
}

func isPassOK(pw string) bool {
	return len(strings.TrimSpace(pw)) >= 4
}


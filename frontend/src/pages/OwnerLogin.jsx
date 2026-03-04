// frontend/src/pages/OwnerLogin.jsx
import React, { useMemo, useState } from "react";
import { getCache, setCache } from "../lib/cache.js";
import { apiFetch } from "../lib/api.js";
import { navigate } from "../lib/route.js";

export default function OwnerLogin() {
  const cache = getCache();
  const storeId = Number(cache.store_id || 1);

  const [phone, setPhone] = useState(cache.owner_phone || "");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);

  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const isPhoneValid = useMemo(() => {
    const p = String(phone || "").trim();
    return /^\d{9,11}$/.test(p);
  }, [phone]);

  const canSubmit = isPhoneValid && String(password || "").trim().length >= 4 && !loading;

  function clearSavedAuth() {
    setCache({ owner_token: "", owner_phone: "" });
  }

  async function onSubmit(e) {
    e?.preventDefault?.();
    const p = String(phone || "").trim();
    const pass = String(password || "");

    setErr("");

    if (!/^\d{9,11}$/.test(p)) return setErr("Số điện thoại không hợp lệ.");
    if (pass.trim().length < 4) return setErr("Mật khẩu tối thiểu 4 ký tự.");

    setLoading(true);
    try {
      const res = await apiFetch(`/owner/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: p, password: pass, store_id: storeId }),
      });

      if (!res.ok) {
        // cố đọc message cho rõ
        const t = await res.text().catch(() => "");
        throw new Error(t || `HTTP ${res.status}`);
      }

      const data = await res.json().catch(() => null);
      if (!data?.ok || !data?.token) throw new Error("Đăng nhập thất bại.");

      setCache({ owner_token: data.token, owner_phone: p });
      window.location.assign("/owner");
    } catch (e2) {
      // nếu apiFetch wrapper của bạn có ném status thì bắt ở đây
      const msg = e2?.message || "Không đăng nhập được (lỗi mạng/server).";
      setErr(msg);
      clearSavedAuth();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page">
      <div className="card" style={{ maxWidth: 460, margin: "80px auto" }}>
        <div className="h2">Owner Login</div>
        <div className="muted" style={{ marginTop: 6 }}>
          Admin cấp tài khoản. Không có đăng ký.
        </div>

        <form onSubmit={onSubmit} style={{ marginTop: 16 }}>
          <div>
            <div className="label">Số điện thoại</div>
            <input
              className="input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="VD: 0987654321"
              inputMode="numeric"
              autoComplete="tel"
              disabled={loading}
            />
          </div>

          <div style={{ marginTop: 12 }}>
            <div className="label">Mật khẩu</div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                className="input"
                style={{ flex: 1 }}
                type={showPass ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••"
                autoComplete="current-password"
                disabled={loading}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSubmit(e);
                }}
              />

              <button
                type="button"
                className="btn"
                onClick={() => setShowPass((s) => !s)}
                disabled={loading}
                title={showPass ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                style={{ minWidth: 52 }}
              >
                {showPass ? "🙈" : "👁"}
              </button>
            </div>
          </div>

          {err ? (
            <div style={{ marginTop: 10, color: "crimson", fontSize: 13 }}>
              {err}
            </div>
          ) : null}

          <div className="row" style={{ justifyContent: "flex-end", marginTop: 14 }}>
            <button className="btn" type="button" onClick={() => navigate("/")} disabled={loading}>
              Back
            </button>

            <button className="btn primary" type="submit" disabled={!canSubmit}>
              {loading ? "Checking..." : "Enter"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

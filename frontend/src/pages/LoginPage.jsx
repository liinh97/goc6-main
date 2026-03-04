import React, { useMemo, useState } from "react";
import { apiFetch } from "../lib/api.js";
import { setCache } from "../lib/cache.js";

export default function LoginPage({ storeId }) {
  const [tab, setTab] = useState("login"); // "login" | "register"
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [showPass, setShowPass] = useState(false);

  const isPhoneValid = useMemo(() => {
    const p = String(phone || "").trim();
    return /^\d{9,11}$/.test(p);
  }, [phone]);

  const canSubmit = isPhoneValid && String(password || "").trim().length >= 4 && !busy;

  async function submitAuth(endpoint, failMsg, p, pass) {
    const r = await apiFetch(endpoint, {
      method: "POST",
      body: { phone: p, password: pass, store_id: storeId },
    });

    const res = await r.json().catch(() => null);

    if (!r.ok || !res?.ok || !res?.token) throw new Error(failMsg);

    setCache({ customer_token: res.token, customer_phone: p });
    window.location.href = "/menu";
  }

  async function onSubmit(e) {
    e.preventDefault();
    setErr("");

    const p = String(phone || "").trim();
    const pass = String(password || "");

    if (!isPhoneValid) return setErr("Số điện thoại không hợp lệ.");
    if (pass.trim().length < 4) return setErr("Mật khẩu tối thiểu 4 ký tự.");

    setBusy(true);
    try {
      if (tab === "login") {
        await submitAuth("/login", "Đăng nhập thất bại.", p, pass);
      } else {
        await submitAuth("/register", "Đăng ký thất bại.", p, pass);
      }
    } catch (e2) {
      setErr(e2?.message || "Có lỗi xảy ra.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="loginWrap">
      <div className="card loginCard">
        <div className="loginTitle">{tab === "login" ? "Đăng nhập" : "Đăng ký"}</div>
        <div className="muted loginSub">Chỉ cần số điện thoại và mật khẩu.</div>

        <form onSubmit={onSubmit} className="loginForm">
          <div>
            <div className="muted loginFieldLabel">Số điện thoại</div>
            <input
              className="input"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="VD: 0987654321"
              inputMode="numeric"
              autoComplete="tel"
            />
          </div>

          <div>
            <div className="muted loginFieldLabel">Mật khẩu</div>

            <div className="passWrap">
              <input
                className="input passInput"
                type={showPass ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••"
                autoComplete={tab === "login" ? "current-password" : "new-password"}
              />

              <button
                type="button"
                className="passToggle"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                title={showPass ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              >
                {showPass ? "🙈" : "👁️"}
              </button>
            </div>
          </div>

          {err && <div style={{ color: "crimson", fontSize: 13 }}>{err}</div>}

          <div className="loginActions">
            <button className="btn loginPrimaryBtn" type="submit" disabled={!canSubmit}>
              {busy ? "Đang xử lý..." : tab === "login" ? "Đăng nhập" : "Đăng ký"}
            </button>

            {tab === "login" ? (
              <div className="muted loginHint">
                Chưa có tài khoản?{" "}
                <a
                  onClick={() => {
                    setErr("");
                    setTab("register");
                  }}
                >
                  Đăng ký
                </a>
              </div>
            ) : (
              <div className="muted loginHint">
                Đã có tài khoản?{" "}
                <a
                  onClick={() => {
                    setErr("");
                    setTab("login");
                  }}
                >
                  Đăng nhập
                </a>
              </div>
            )}

            <div className="muted loginHint" style={{ marginTop: 2 }}>
              <a href="/menu">← Quay lại menu</a>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

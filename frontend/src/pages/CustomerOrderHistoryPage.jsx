import React, { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../lib/api.js";
import CustomerTopbar from "../components/customer/CustomerTopbar.jsx";

function todayYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysYMD(ymd, days) {
  if (!ymd) return "";
  const d = new Date(ymd + "T00:00:00");
  if (Number.isNaN(d.getTime())) return ymd;
  d.setDate(d.getDate() + Number(days || 0));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function pad2(n) {
  return String(n ?? "").padStart(2, "0");
}

function formatDateTimeHMS_YMD(v) {
  if (!v) return "-";
  if (typeof v === "number") {
    const ms = v > 2_000_000_000 ? v : v * 1000;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return String(v);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} ${d.getFullYear()}-${pad2(
      d.getMonth() + 1
    )}-${pad2(d.getDate())}`;
  }
  const s = String(v);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) {
    const isoTry = new Date(s.replace(" ", "T"));
    if (Number.isNaN(isoTry.getTime())) return s;
    return `${pad2(isoTry.getHours())}:${pad2(isoTry.getMinutes())}:${pad2(isoTry.getSeconds())} ${isoTry.getFullYear()}-${pad2(
      isoTry.getMonth() + 1
    )}-${pad2(isoTry.getDate())}`;
  }
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} ${d.getFullYear()}-${pad2(
    d.getMonth() + 1
  )}-${pad2(d.getDate())}`;
}

function formatVND(n) {
  try {
    return Number(n || 0).toLocaleString("vi-VN") + "đ";
  } catch {
    return `${n || 0}đ`;
  }
}

function viOrderStatus(s) {
  const v = String(s || "").toUpperCase();
  if (v === "ACTIVE") return "Đang hoạt động";
  if (v === "CANCELED") return "Đã huỷ";
  if (v === "COMPLETED") return "Hoàn tất";
  return s ? `Trạng thái: ${s}` : "Trạng thái: -";
}
function viFulfillmentStatus(s) {
  const v = String(s || "").toUpperCase();
  if (v === "QUEUED") return "Đang chờ";
  if (v === "READY") return "Đã xong";
  if (v === "DELIVERING") return "Đang giao";
  if (v === "DONE") return "Đã nhận";
  return s ? `Tiến trình: ${s}` : "Tiến trình: -";
}
function viPaymentStatus(s) {
  const v = String(s || "").toUpperCase();
  if (v === "UNPAID") return "Chưa thanh toán";
  if (v === "PAID") return "Đã thanh toán";
  if (v === "REFUNDED") return "Đã hoàn tiền";
  return s ? `Thanh toán: ${s}` : "Thanh toán: -";
}

function computeTotal(order) {
  if (typeof order?.total_amount === "number") return order.total_amount;
  const items = Array.isArray(order?.items) ? order.items : [];
  return items.reduce((s, it) => s + Number(it.qty || 0) * Number(it.price || 0), 0);
}

export default function CustomerOrderHistoryPage({ storeId, did }) {
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [orders, setOrders] = useState([]);

  // ✅ pagination
  const [page, setPage] = useState(1);     // 1-based
  const [limit] = useState(5);            // default 5
  const [hasNext, setHasNext] = useState(false);

  // ✅ filters (YYYY-MM-DD)
  const [startDate, setStartDate] = useState(() => todayYMD());
  const [endDate, setEndDate] = useState(() => todayYMD());

  async function loadHistory({ p = page, sd = startDate, ed = endDate } = {}) {
    setErr("");
    setLoading(true);

    const offset = (Math.max(1, Number(p) || 1) - 1) * limit;

    try {
      const qs = new URLSearchParams();
      qs.set("store_id", String(storeId));
      qs.set("device_id", String(did));
      qs.set("with_items", "1");
      qs.set("sort", "created_desc");

      const reqLimit = limit + 1; // ✅ look-ahead
      qs.set("limit", String(reqLimit));
      
      qs.set("offset", String(offset));

      // BE expects from/to (RFC3339 or YYYY-MM-DD)
      if (sd) qs.set("from", sd);
      if (ed) qs.set("to", addDaysYMD(ed, 1));

      const res = await apiFetch(`/orders?${qs.toString()}`, {
        headers: { "X-Device-Id": did },
      });

      if (!res.ok) {
        setErr(`Load lịch sử lỗi: ${res.status} ${await res.text()}`);
        setOrders([]);
        setHasNext(false);
        return;
      }

      const data = await res.json();
      const raw = Array.isArray(data?.orders) ? data.orders : Array.isArray(data) ? data : [];
      setHasNext(raw.length > limit);
      setOrders(raw.slice(0, limit));
    } catch (e) {
      setErr(`Load lịch sử lỗi: ${String(e?.message || e)}`);
      setOrders([]);
      setHasNext(false);
    } finally {
      setLoading(false);
    }
  }

  // load on mount + when page changes
  useEffect(() => {
    loadHistory({ p: page });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId, did, page]);

  const view = useMemo(() => (Array.isArray(orders) ? orders : []), [orders]);

  function applyFilters() {
    setPage(1);
    loadHistory({ p: 1 });
  }

  function resetFilters() {
    const t = todayYMD();
    setStartDate(t);
    setEndDate(t);
    setPage(1);
    loadHistory({ p: 1, sd: t, ed: t });
  }

  return (
    <div className="page">
      <CustomerTopbar
        title="Góc 6"
        queueText="Lịch sử đơn hàng"
        mode={null}
        onModeChange={() => {}}
        dailyCode=""
        onDailyCodeChange={() => {}}
        showControls={false}
      />

      <div className="row" style={{ marginTop: 12, flexWrap: "wrap" }}>
        <a className="btn" href="/orders">← Quay lại đơn hiện tại</a>
        <a className="btn" href="/menu">← Quay lại đặt món</a>
        <button className="btn" onClick={() => loadHistory({ p: page })} disabled={loading}>
          Tải lại
        </button>
      </div>

      {/* ✅ Filters */}
      <div className="card" style={{ marginTop: 12, padding: 12 }}>
        <div style={{ fontWeight: 950 }}>Bộ lọc</div>

        <div className="row" style={{ marginTop: 10, gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ display: "grid", gap: 6 }}>
            <div className="muted" style={{ fontSize: 12 }}>Start date</div>
            <input
              type="date"
              value={startDate}
              onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
              style={{ height: 36 }}
            />
          </div>

          <div style={{ display: "grid", gap: 6 }}>
            <div className="muted" style={{ fontSize: 12 }}>End date</div>
            <input
              type="date"
              value={endDate}
              onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
              style={{ height: 36 }}
            />
          </div>

          <button className="btn primary" onClick={applyFilters} disabled={loading}>
            Áp dụng
          </button>
        </div>
      </div>

      {/* ✅ Pagination controls */}
      <div className="row" style={{ marginTop: 12, justifyContent: "space-between", alignItems: "center" }}>
        <div className="row" style={{ gap: 8 }}>
          <button
            className="btn"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={loading || page <= 1}
          >
            ← Trước
          </button>
          <button
            className="btn"
            onClick={() => setPage((p) => p + 1)}
            disabled={loading || !hasNext}
            title={!hasNext ? "Hết trang" : ""}
          >
            Sau →
          </button>
        </div>
      </div>

      {loading && (
        <div className="card" style={{ marginTop: 12 }}>
          Đang tải lịch sử...
        </div>
      )}

      {!loading && err && (
        <div className="card" style={{ marginTop: 12 }}>
          <div style={{ fontWeight: 900 }}>Có lỗi</div>
          <div className="muted" style={{ marginTop: 6 }}>{err}</div>
        </div>
      )}

      {!loading && !err && view.length === 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <div style={{ fontWeight: 900 }}>Chưa có đơn nào</div>
          <div className="muted" style={{ marginTop: 6 }}>
            Lịch sử sẽ hiện ở đây sau khi bạn tạo đơn.
          </div>
        </div>
      )}

      {!loading && !err && view.length > 0 && (
        <div style={{ marginTop: 12, display: "grid", gap: 10 }}>
          {view.map((o, idx) => {
            const code = o.order_code || o.code || `(no-code-${idx})`;
            const createdAt = o.created_at || o.created_time || o.createdAt || "";
            const items = Array.isArray(o.items) ? o.items : [];
            const total = computeTotal(o);

            const statusLine = `${viOrderStatus(o.order_status)} • ${viFulfillmentStatus(
              o.fulfillment_status
            )} • ${viPaymentStatus(o.payment_status)}`;

            return (
              <div className="card" key={code} style={{ padding: 12 }}>
                <div className="row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
                  <div style={{ fontWeight: 950, letterSpacing: 0.2 }}>{code}</div>
                  <div style={{ fontWeight: 950 }}>{formatVND(total)}</div>
                </div>

                <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                  {statusLine}
                </div>

                <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                  Tạo lúc: {formatDateTimeHMS_YMD(createdAt)}
                </div>

                <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
                  {items.length === 0 ? (
                    <div className="muted" style={{ fontSize: 13 }}>(Không có items)</div>
                  ) : (
                    items.slice(0, 6).map((it, i) => {
                      const name = it.name || it.sku || `Item ${i + 1}`;
                      const qty = Number(it.qty || 0);
                      return (
                        <div key={`${name}-${i}`} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                          <div>{name}</div>
                          <div className="muted">x{qty}</div>
                        </div>
                      );
                    })
                  )}

                  {items.length > 6 && (
                    <div className="muted" style={{ fontSize: 13 }}>
                      +{items.length - 6} món nữa...
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

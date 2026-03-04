import React from "react";

function fmtTime(v) {
  if (!v) return "";
  try {
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return String(v);
    return d.toLocaleString("vi-VN");
  } catch {
    return String(v);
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

function pickLines(o) {
  const lines =
    o?.items ||
    o?.order_items ||
    o?.lines ||
    o?.details ||
    o?.order_lines ||
    [];

  if (!Array.isArray(lines)) return [];

  return lines
    .map((x) => {
      const name = x?.name || x?.title || x?.item_name || x?.product_name || x?.sku_name;
      const qty = x?.qty ?? x?.quantity ?? x?.count ?? x?.amount;
      if (!name) return null;
      return { name: String(name), qty: Number(qty || 0) || 0 };
    })
    .filter(Boolean);
}

export default function OrdersPanel({ orders, onReady, onPaid }) {
  const list = Array.isArray(orders) ? orders : [];

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="h3" style={{ margin: 0 }}>Orders</div>
        <div className="muted" style={{ fontSize: 12 }}>{list.length} đơn</div>
      </div>

      {list.length === 0 ? (
        <div className="muted" style={{ marginTop: 10 }}>Chưa có đơn.</div>
      ) : (
        <div className="orders-grid" style={{ marginTop: 12 }}>
          {list.map((o) => {
            const created = fmtTime(o.created_at || o.createdAt || o.time_created || o.time);
            const lines = pickLines(o);

            return (
              <div key={o.id || o.order_code} className="card orders-card">
                {/* header */}
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 900,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {o.order_code || "(no code)"}{" "}
                    {o.stt != null ? <span className="muted">(STT {o.stt})</span> : null}
                  </div>

                  {/* ✅ created ABOVE status */}
                  {created ? (
                    <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                      Tạo lúc: {created}
                    </div>
                  ) : (
                    <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                      Tạo lúc: -
                    </div>
                  )}

                  {/* ✅ status in Vietnamese */}
                  <div className="muted" style={{ fontSize: 12, marginTop: 6, display: "grid", gap: 4 }}>
                    <div>{viOrderStatus(o.order_status)}</div>
                    <div>{viFulfillmentStatus(o.fulfillment_status)}</div>
                    <div>{viPaymentStatus(o.payment_status)}</div>
                  </div>
                </div>

                {/* items */}
                <div style={{ marginTop: 10 }}>
                  <div className="label">Món</div>
                  {lines.length > 0 ? (
                    <div style={{ display: "grid", gap: 6 }} className="order-items">
                      {lines.map((x, idx) => (
                        <div key={idx} className="row order-item-row" style={{ justifyContent: "space-between" }}>
                          <div className="order-item-name">
                            {x.name}
                          </div>
                          <div className="pill order-item-qty">× {x.qty}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="muted" style={{ fontSize: 13 }}>Chưa có danh sách món.</div>
                  )}
                </div>

                {/* note */}
                {o.note ? (
                  <div style={{ marginTop: 10 }}>
                    <div className="label">Ghi chú</div>
                    <div style={{ fontSize: 13 }}>{o.note}</div>
                  </div>
                ) : null}

                {/* ✅ actions pinned to bottom */}
                <div className="row orders-actions">
                  <button className="btn" onClick={() => onReady?.(o.id)}>READY</button>
                  <button className="btn primary" onClick={() => onPaid?.(o.id)}>PAID</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

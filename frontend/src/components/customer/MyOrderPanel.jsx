import React, { useMemo, useState } from "react";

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

function isActiveOrder(order) {
  if (!order) return false;

  const os = String(order.order_status || "").toUpperCase();
  const fs = String(order.fulfillment_status || "").toUpperCase();

  // kết thúc thật -> ẩn
  if (os === "COMPLETED" || os === "CANCELED") return false;

  // đã nhận/xong hẳn -> ẩn
  if (fs === "DONE") return false;

  return true;
}

function pad2(n) {
  return String(n ?? "").padStart(2, "0");
}

function formatDateTimeHMS_YMD(v) {
  if (!v) return "-";

  const fmtLocal = (d) =>
    `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())} ${pad2(d.getDate())}-${pad2(
      d.getMonth() + 1
    )}-${d.getFullYear()}`;

  const fmtUTC = (d) =>
    `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} ${pad2(d.getUTCDate())}-${pad2(
      d.getUTCMonth() + 1
    )}-${d.getUTCFullYear()}`;

  // number: assume epoch (sec or ms) -> show LOCAL (thường đúng UX)
  if (typeof v === "number") {
    const ms = v > 2_000_000_000 ? v : v * 1000;
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return String(v);
    return fmtLocal(d);
  }

  const s = String(v).trim();

  // Detect timezone in string: 'Z' or +07:00 / -0500 etc.
  const hasTZ = /([zZ]|[+-]\d{2}:?\d{2})$/.test(s);

  // Try parse ISO directly
  let d = new Date(s);
  if (Number.isNaN(d.getTime())) {
    // Try convert "YYYY-MM-DD HH:mm:ss" -> "YYYY-MM-DDTHH:mm:ss"
    d = new Date(s.replace(" ", "T"));
    if (Number.isNaN(d.getTime())) return s;
  }

  // If input carries timezone, format in UTC to keep "original time" not shifted to local
  return hasTZ ? fmtUTC(d) : fmtLocal(d);
}

export default function MyOrderPanel({
  order,
  orderCode,
  note,
  onNoteChange, // bạn đang truyền nhưng hiện bạn chỉ hiển thị note (không textarea)
  canEdit,
  canPayQR,
  onCancel,
  onOpenPayQR,
  onRequestCashPay,
  onEditGoMenu,
}) {
  // ✅ hooks luôn chạy đủ, không đặt sau return
  const [payOpen, setPayOpen] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cashHint, setCashHint] = useState("");

  // ✅ hooks luôn chạy đủ
  const items = useMemo(() => (Array.isArray(order?.items) ? order.items : []), [order]);

  const computedTotal = useMemo(() => {
    if (typeof order?.total_amount === "number") return order.total_amount;
    return items.reduce((s, it) => s + Number(it.qty || 0) * Number(it.price || 0), 0);
  }, [order, items]);

  const statusVi = useMemo(() => {
    if (!order) return "Chưa tải được đơn";
    return `${viOrderStatus(order.order_status)} • ${viFulfillmentStatus(order.fulfillment_status)} • ${viPaymentStatus(
      order.payment_status
    )}`;
  }, [order]);

  // ✅ sau khi hooks xong mới quyết định render
  const active = isActiveOrder(order);
  if (!active) {
    return (
      <div className="card" style={{ marginTop: 12 }}>
        <div style={{ fontWeight: 900 }}>Không có đơn nào hoạt động</div>
        <div className="muted" style={{ marginTop: 6, fontSize: 13 }}>
          Bạn có thể quay lại đặt món để tạo đơn mới.
        </div>
      </div>
    );
  }

  // created time (tùy backend trả field nào)
  const createdAt = order?.created_at || order?.created_time || order?.createdAt || "";

  // ✅ nút Sửa vs Thêm món
  const os = String(order?.order_status || "").toUpperCase();
  const fs = String(order?.fulfillment_status || "").toUpperCase();
  const ps = String(order?.payment_status || "").toUpperCase();

  // queued+active: sửa đơn (quay về menu)
  const allowEdit = os === "ACTIVE" && fs === "QUEUED" && ps === "UNPAID";

  const canEditBtn = allowEdit ? !!canEdit : false;

  const onEdit = () => {
    if (allowEdit) return onEditGoMenu?.(order);
  };

  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
        <div className="h3" style={{ margin: 0, letterSpacing: 0.2 }}>
          {orderCode || "(chưa có mã đơn)"}
        </div>
      </div>

      <div style={{ marginTop: 10 }}>
        <div className="muted" style={{ fontSize: 12 }}>{statusVi}</div>

        <div style={{ marginTop: 8, display: "grid", gap: 4 }}>
          <div>
            <b>Thời gian tạo:</b> {formatDateTimeHMS_YMD(createdAt)}
          </div>
          <div>
            <b>Dự kiến:</b> {order ? `${order.eta_minutes} phút` : "-"}
          </div>
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <div className="label">Các món</div>

        {items.length === 0 ? (
          <div className="muted" style={{ marginTop: 6 }}>Chưa có món nào trong đơn.</div>
        ) : (
          <div style={{ marginTop: 8, display: "grid", gap: 8 }}>
            {items.map((it, idx) => {
              const name = it.name || it.sku || `Item ${idx + 1}`;
              const qty = Number(it.qty || 0);
              const price = Number(it.price || 0);
              const line = qty * price;

              return (
                <div
                  key={`${it.sku || name}-${idx}`}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr auto",
                    gap: 10,
                    alignItems: "baseline",
                    padding: "8px 0",
                    borderBottom: "1px solid var(--border)",
                  }}
                >
                  <div>{name}: <span>{formatVND(price)} × {qty}</span></div>
                  <div>{formatVND(line)}</div>
                </div>
              );
            })}

            <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 10, marginTop: 4 }}>
              <div style={{ fontWeight: 900 }}>Tổng cộng</div>
              <div style={{ fontWeight: 950 }}>{formatVND(computedTotal)}</div>
            </div>
          </div>
        )}
      </div>

      <div style={{ marginTop: 12 }}>
        <div className="label"><strong>Ghi chú</strong>: {note || "(không có)"}</div>
      </div>

      <div className="row" style={{ marginTop: 12, flexWrap: "wrap" }}>
        <button className="btn" disabled={!canEditBtn} onClick={onEdit}>
          Sửa đơn
        </button>

        <button
          className="btn danger"
          disabled={!canEdit}
          onClick={() => setConfirmCancelOpen(true)}
        >
          Huỷ
        </button>

        <button
          className="btn"
          disabled={!canPayQR}
          onClick={() => {
            setCashHint("");
            setPayOpen(true);
          }}
        >
          Thanh toán
        </button>
      </div>

      {cashHint && (
        <div className="muted" style={{ marginTop: 10, fontSize: 13 }}>
          {cashHint}
        </div>
      )}

      {payOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 12,
            zIndex: 60,
          }}
          onClick={() => setPayOpen(false)}
        >
          <div className="card" style={{ width: 420, maxWidth: "100%", padding: 14 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontWeight: 950, fontSize: 16 }}>Chọn hình thức thanh toán</div>
            <div className="muted" style={{ marginTop: 6, fontSize: 13 }}>- Tiền mặt sẽ báo quán thanh toán.</div>
            <div className="muted" style={{ marginTop: 3, fontSize: 13 }}>- Chuyển khoản sẽ hiện QR để bạn quét.</div>

            <div className="row" style={{ marginTop: 12, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button
                className="btn"
                onClick={async () => {
                  setPayOpen(false);
                  try {
                    await onRequestCashPay?.();
                    setCashHint("Đã báo quán: bạn sẽ thanh toán tiền mặt.");
                  } catch (e) {
                    setCashHint(`Báo quán thất bại: ${String(e?.message || e)}`);
                  }
                }}
              >
                Tiền mặt
              </button>

              <button
                className="btn"
                onClick={async () => {
                  setPayOpen(false);
                  await onOpenPayQR?.();
                }}
              >
                Chuyển khoản
              </button>

              <button className="btn" onClick={() => setPayOpen(false)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmCancelOpen && (
      <div
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.35)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 12,
          zIndex: 70, // cao hơn pay modal
        }}
        onClick={() => setConfirmCancelOpen(false)}
      >
        <div
          className="card"
          style={{ width: 420, maxWidth: "100%", padding: 14 }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ fontWeight: 950, fontSize: 16 }}>Xác nhận huỷ đơn</div>

          <div className="muted" style={{ marginTop: 6, fontSize: 13, lineHeight: 1.4 }}>
            Bạn chắc chắn muốn huỷ đơn <b>{orderCode}</b>?
            <br />
            Thao tác này sẽ báo quán ngay. (Bạn chỉ nên huỷ nếu đặt nhầm.)
          </div>

          <div className="row" style={{ marginTop: 12, justifyContent: "flex-end", flexWrap: "wrap", gap: 8 }}>
            <button className="btn" onClick={() => setConfirmCancelOpen(false)}>
              Không
            </button>

            <button
              className="btn danger"
              onClick={async () => {
                setConfirmCancelOpen(false);
                try {
                  await onCancel?.();
                } catch (e) {
                  // nếu onCancel throw
                  setCashHint(`Huỷ thất bại: ${String(e?.message || e)}`);
                }
              }}
            >
              Huỷ đơn
            </button>
          </div>
        </div>
      </div>
    )}

    </div>
  );
}

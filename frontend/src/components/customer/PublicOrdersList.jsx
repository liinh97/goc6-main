import React, { useMemo, useState } from "react";

export default function PublicOrdersList({
  orders,
  myOrderCodes,     // optional: ["20260113-001", ...]
  myOrderCodeSet,   // optional: new Set([...]) để lookup nhanh
  pageSize = 10,    // default 20 giống kiểu pagination
}) {
  const list = Array.isArray(orders) ? orders : [];
  const [page, setPage] = useState(1); // 1-based

  // reset page nếu list thay đổi quá nhiều (tránh đang page 5 mà list chỉ còn 1 page)
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  if (page > totalPages) {
    // safe set (render-time): chỉ khi list nhỏ đi
    // eslint-disable-next-line react-hooks/rules-of-hooks
    setTimeout(() => setPage(1), 0);
  }

  const slice = useMemo(() => {
    const start = (Math.max(1, page) - 1) * pageSize;
    return list.slice(start, start + pageSize);
  }, [list, page, pageSize]);

  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  const isMineOrder = (o) => {
    if (!o) return false;
    if (o.is_mine === true) return true; // nếu BE trả sẵn flag này
    const code = o.order_code;
    if (!code) return false;
    if (myOrderCodeSet instanceof Set) return myOrderCodeSet.has(code);
    if (Array.isArray(myOrderCodes)) return myOrderCodes.includes(code);
    return false;
  };

  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div className="h3" style={{ margin: 0 }}>Danh sách đơn (hôm nay)</div>

        {/* Pagination controls */}
        <div className="row" style={{ gap: 8 }}>
          <button className="btn" disabled={!hasPrev} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            ← Trước
          </button>
          <div className="muted" style={{ fontSize: 12, alignSelf: "center" }}>
            Trang {page}/{totalPages}
          </div>
          <button className="btn" disabled={!hasNext} onClick={() => setPage((p) => p + 1)}>
            Sau →
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
        {slice.map((o) => {
          const mine = isMineOrder(o);
          return (
            <div
              key={o.order_code}
              className={`card order-card ${mine ? "mine" : ""}`}
              style={{ padding: 10 }}
            >
              <div className="row" style={{ justifyContent: "space-between" }}>
                <b>{o.order_code}</b>
                <span className="muted">STT {o.stt ?? o.queue_position ?? "-"}</span>
              </div>

              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                {o.order_status} | {o.fulfillment_status} | {o.payment_status}
                {" • "}
                ETA ~ {o.eta_minutes ?? 0} phút
                {mine ? " • (Đơn của bạn)" : ""}
              </div>
            </div>
          );
        })}

        {list.length === 0 && <div className="muted">Chưa có đơn.</div>}
      </div>
    </div>
  );
}

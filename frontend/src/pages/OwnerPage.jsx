import React from "react";
import useOwnerData from "../hooks/useOwnerData.js";

import OwnerTopbar from "../components/owner/OwnerTopbar.jsx";
import OwnerControls from "../components/owner/OwnerControls.jsx";
import OrdersPanel from "../components/owner/OrdersPanel.jsx";
import NotificationsPanel from "../components/owner/NotificationsPanel.jsx";
import OwnerNav from "../components/owner/OwnerNav.jsx";

export default function OwnerPage({ storeId }) {
  const d = useOwnerData({
    storeId,
    features: { menu: false, best: false, orders: false, queue: true, orderCalculate: true, pollMs: 5000 },
  });

  // ⚠️ queue summary bạn đang lấy từ d.calculator (tên lởm nhưng tạm giữ)
  const q = d.calculator;
  const queueText = q
    ? `Đang chờ: ${q.active_queued_count} đơn • ~${Math.round((q.avg_seconds_per_order || 0) / 60)} phút/đơn\n`
    : "Đang tải hàng chờ...";

  const totalPages = Math.max(1, Math.ceil((Number(d.queueTotal) || 0) / (Number(d.queuePageSize) || 1)));

  return (
    <div className="page">
      <OwnerTopbar queueText={queueText} />
      <OwnerNav active="dashboard" />

      <div className="grid2" style={{ marginTop: 16 }}>
        <div>
          <OrdersPanel
            orders={d.queue}
            onReady={d.setReady}
            onPaid={d.setPaid}
          />

          {/* ✅ Pagination for queue */}
          <div className="card soft" style={{ marginTop: 12 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div className="muted" style={{ fontSize: 12 }}>
                Tổng: <b style={{ color: "var(--text)" }}>{d.queueTotal}</b> • Trang {d.queuePage}/{totalPages}
              </div>

              <div className="row">
                <button
                  className="btn"
                  disabled={d.queuePage <= 1}
                  onClick={() => {
                    const p = d.queuePage - 1;
                    d.setQueuePage(p);
                    d.loadQueue({ page: p, pageSize: d.queuePageSize });
                  }}
                >
                  Prev
                </button>

                <button
                  className="btn"
                  disabled={d.queuePage >= totalPages}
                  onClick={() => {
                    const p = d.queuePage + 1;
                    d.setQueuePage(p);
                    d.loadQueue({ page: p, pageSize: d.queuePageSize });
                  }}
                >
                  Next
                </button>

                <select
                  className="select"
                  style={{ width: 120 }}
                  value={d.queuePageSize}
                  onChange={(e) => {
                    const ps = Number(e.target.value);
                    d.setQueuePageSize(ps);
                    d.setQueuePage(1);
                    d.loadQueue({ page: 1, pageSize: ps });
                  }}
                >
                  {[5, 10, 20, 30].map((n) => (
                    <option key={n} value={n}>{n}/trang</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        <div>
          <NotificationsPanel
            notis={d.notis}
            compact
            limit={6}
            onLoadUnread={() => d.loadNotis(true)}
            onLoadAll={() => d.loadNotis(false)}
            onReadAll={d.readAll}
            onMarkRead={d.markRead}
            showGoToAll
          />
        </div>
      </div>
    </div>
  );
}

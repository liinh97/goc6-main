import React from "react";
import useCustomerData from "../hooks/useCustomerData.js";

import CustomerTopbar from "../components/customer/CustomerTopbar.jsx";
import PublicOrdersList from "../components/customer/PublicOrdersList.jsx";

export default function CustomerQueuePage({ storeId, did }) {
  const d = useCustomerData({
    storeId,
    features: {
      menu: false,
      best: false,
      queue: true,
      myOrder: false,
      publicOrders: true,
      pollMs: 5000,
    },
  });

  const q = d.queue;
  const queueText = q
    ? `Đang chờ: ${q.active_queued_count} đơn • ~${Math.round((q.avg_seconds_per_order || 0) / 60)} phút/đơn
`
    : "Đang tải hàng chờ...";

  return (
    <div className="page">
      <CustomerTopbar title="Góc 6" queueText={queueText} />

      <div className="row" style={{ marginTop: 12 }}>
        <a className="btn" href="/menu">← Quay lại đặt món</a>
        <a className="btn" href="/orders">Đơn của tôi</a>
        <button className="btn" onClick={() => { d.loadQueue(); d.loadPublicOrders(); }}>
          Reload
        </button>
      </div>

      <div style={{ marginTop: 12 }}>
        <PublicOrdersList orders={d.publicOrders} myOrderCodes={[d.orderCode]} />
      </div>
    </div>
  );
}

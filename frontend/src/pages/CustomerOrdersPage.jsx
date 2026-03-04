import React from "react";
import useCustomerData from "../hooks/useCustomerData.js";

import CustomerTopbar from "../components/customer/CustomerTopbar.jsx";
import PublicOrdersList from "../components/customer/PublicOrdersList.jsx";
import MyOrderPanel from "../components/customer/MyOrderPanel.jsx";
import PayQRModal from "../components/customer/PayQRModal.jsx";

export default function CustomerOrdersPage({ storeId, did }) {
  const d = useCustomerData({
    storeId,
    features: {
      menu: false,
      best: false,
      queue: true,
      myOrder: true,
      publicOrders: false,   // <- nếu page này focus “đơn của tôi”, tắt public
      history: true,         // <- thêm: lịch sử đơn của khách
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
      <CustomerTopbar
        title="Góc 6"
        queueText={queueText}
        mode={d.mode}
        onModeChange={d.setMode}
        dailyCode={d.dailyCode}
        onDailyCodeChange={d.setDailyCode}
      />

      <div className="row" style={{ marginTop: 12 }}>
        <a className="btn" href="/menu">← Quay lại đặt món</a>
        <a className="btn" href="/orders/history">Lịch sử đơn hàng</a>
      </div>

      <>
        {d.order ? (
          <MyOrderPanel
            order={d.order}
            orderCode={d.orderCode}
            note={d.note}
            onNoteChange={d.setNote}
            canEdit={d.canEdit}
            canPayQR={d.canPayQR}
            onUpdate={d.updateMyOrder}
            onCancel={d.cancelMyOrder}
            onOpenPayQR={d.openPayQR}
            onRequestCashPay={d.requestCashPay}
            onEditGoMenu={d.beginEditOrderFromLoadedOrder}
          />
        ) : (
          <div className="card" style={{ marginTop: 12 }}>
            <div style={{ fontWeight: 900 }}>Chưa có đơn hiện tại</div>
          </div>
        )}

        <PayQRModal payQR={d.payQR} onClose={d.closePayQR} />
      </>
    </div>
  );
}

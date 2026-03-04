import React from "react";
import useCustomerData from "../hooks/useCustomerData.js";

import CustomerTopbar from "../components/customer/CustomerTopbar.jsx";
import BestSellerGrid from "../components/customer/BestSellerGrid.jsx";
import MenuList from "../components/customer/MenuList.jsx";
import FooterSummary from "../components/customer/FooterSummary.jsx";
import Toast from "../components/common/Toast.jsx";

export default function CustomerPage({ storeId, did }) {
  const d = useCustomerData({
    storeId,
    features: {
      menu: true,
      best: true,
      queue: true,
      myOrder: false,
      publicOrders: false,
      pollMs: 5000,
    },
  });

  const q = d.queue;
  const queueText = q
    ? `Đang chờ: ${q.active_queued_count} đơn • ~${Math.round((q.avg_seconds_per_order || 0) / 60)} phút/đơn
`
    : "Đang tải hàng chờ...";

  const hasOrderIdentity = !!(d.orderCode && d.orderToken);
  const hasOrderLoaded = !!d.order;
  const shouldPickMode = !hasOrderIdentity || !hasOrderLoaded;

  return (
    <div className="page">
      <CustomerTopbar
        title="Góc 6"
        queueText={queueText}
        mode={d.mode}
        onModeChange={d.setMode}
        dailyCode={d.dailyCode}
        onDailyCodeChange={d.setDailyCode}
        showControls={true}
        isAuthed={d.isAuthed}
        onLogout={d.logout}
      />

      <div className="row" style={{ marginTop: 12 }}>
        <a className="btn" href="/orders">Đơn của tôi</a>
        <a className="btn" href="/queue">Hàng chờ</a>
      </div>

      <div style={{ marginTop: 12 }}>
        <BestSellerGrid best={d.best} />
      </div>

      <div style={{ marginTop: 12 }}>
        <MenuList menu={d.menu} loading={d.loadingMenu} onInc={d.incQty} onDec={d.decQty} />
      </div>

      {/*{shouldPickMode && (
        
      )}*/}

      <FooterSummary
        menu={d.menu}
        onReset={d.resetCart ? d.resetCart : () => {}}
        onCreateOrder={({ items, note }) => d.createOrder({ items, note })}
        isEditing={!!d.isEditingOrder}
        initialNote={d.note || ""}
      />

      <Toast
        message={d.statusMsg}
        onClose={() => d.setStatusMsg("")}
        ms={2200}
      />
    </div>
  );
}

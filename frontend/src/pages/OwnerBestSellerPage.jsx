import React from "react";
import useOwnerData from "../hooks/useOwnerData.js";

import OwnerTopbar from "../components/owner/OwnerTopbar.jsx";
import OwnerNav from "../components/owner/OwnerNav.jsx";
import BestSellerPanel from "../components/owner/BestSellerPanel.jsx";

export default function OwnerBestSellerPage({ storeId }) {
  const d = useOwnerData({
    storeId,
    // cần menu để select SKU
    features: { menu: true, best: true, queue: true, pollMs: 5000 },
  });

  const q = d.queue;
  const queueText = q
    ? `Đang chờ: ${q.active_queued_count} đơn • ~${Math.round(
        (q.avg_seconds_per_order || 0) / 60
      )} phút/đơn\n`
    : "Đang tải hàng chờ...";

  return (
    <div className="page">
      <OwnerTopbar queueText={queueText} />
      <OwnerNav active="best" />

      <div style={{ marginTop: 16 }}>
        <BestSellerPanel
          ownerMenu={d.ownerMenu}
          bsInfo={d.bsInfo}
          bsInput={d.bsInput}
          onBsInputChange={d.setBsInput}
          onSaveManual={d.saveBestSellersManual}
          onSetMode={d.setBestSellerMode}
        />
      </div>
    </div>
  );
}

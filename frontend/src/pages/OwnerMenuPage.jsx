import React from "react";
import useOwnerData from "../hooks/useOwnerData.js";

import OwnerTopbar from "../components/owner/OwnerTopbar.jsx";
import OwnerNav from "../components/owner/OwnerNav.jsx";
import MenuEditor from "../components/owner/MenuEditor.jsx";

export default function OwnerMenuPage({ storeId }) {
  const d = useOwnerData({
    storeId,
    features: { menu: true, best: false, queue: true, pollMs: 5000 },
  });

  const q = d.queue;
  const queueText = q
    ? `Đang chờ: ${q.active_queued_count} đơn • ~${Math.round((q.avg_seconds_per_order || 0) / 60)} phút/đơn\n`
    : "Đang tải hàng chờ...";

  return (
    <div className="page">
      <OwnerTopbar queueText={queueText} />
      <OwnerNav active="menu" />

      <div style={{ marginTop: 16 }}>
        <MenuEditor
          ownerMenu={d.ownerMenu}
          onOwnerMenuChange={d.setOwnerMenu}
          onAddRow={d.addMenuRow}
          onSave={d.saveMenuBulk}
          onToggleActive={d.toggleMenuItem}
          onDeleteItem={d.deleteMenuItem}
          onAddAndSave={d.addMenuItemNow}
        />
      </div>
    </div>
  );
}


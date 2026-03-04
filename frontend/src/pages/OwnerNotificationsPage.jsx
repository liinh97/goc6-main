import React, { useEffect, useState } from "react";
import useOwnerData from "../hooks/useOwnerData.js";

import OwnerTopbar from "../components/owner/OwnerTopbar.jsx";
import OwnerNav from "../components/owner/OwnerNav.jsx";
import NotificationsPanel from "../components/owner/NotificationsPanel.jsx";

export default function OwnerNotificationsPage({ storeId }) {
  const d = useOwnerData({
    storeId,
    features: { menu: false, best: false, queue: true, pollMs: 5000 },
  });

  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  useEffect(() => {
    setPage(1);
    d.loadNotis(unreadOnly);
  }, [unreadOnly]); // eslint-disable-line

  const q = d.queue;
  const queueText = q
    ? `Đang chờ: ${q.active_queued_count} đơn • ~${Math.round((q.avg_seconds_per_order || 0) / 60)} phút/đơn\n`
    : "Đang tải hàng chờ...";

  return (
    <div className="page">
      <OwnerTopbar queueText={queueText} />
      <OwnerNav active="notis" />

      <div style={{ marginTop: 16 }}>
        <NotificationsPanel
          notis={d.notis}
          onLoadUnread={() => setUnreadOnly(true)}
          onLoadAll={() => setUnreadOnly(false)}
          onReadAll={d.readAll}
          onMarkRead={d.markRead}
          onDeleteNoti={d.deleteNotification}
          paginate
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(n) => { setPageSize(n); setPage(1); }}
        />
      </div>
    </div>
  );
}


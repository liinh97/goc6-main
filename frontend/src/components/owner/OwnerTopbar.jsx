import React from "react";

export default function OwnerTopbar({ queueText }) {
  return (
    <div className="topbar">
      <div>
        <div className="brand">Góc 6</div>
        <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
          {queueText || "Đang tải hàng chờ..."}
        </div>
      </div>
    </div>
  );
}

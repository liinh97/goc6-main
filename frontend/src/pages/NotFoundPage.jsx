import React from "react";

export default function NotFoundPage() {
  return (
    <div className="page">
      <div className="topbar">
        <div>
          <div className="brand">Góc 6</div>
          <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
            Không tìm thấy trang
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div style={{ fontWeight: 950, fontSize: 18 }}>404 - Not Found</div>
        <div className="muted" style={{ marginTop: 6 }}>
          Đường dẫn không hợp lệ. Quay lại trang chủ để đặt món.
        </div>

        <div className="row" style={{ marginTop: 12 }}>
          <a className="btn" href="/">
            Về trang chủ
          </a>
        </div>
      </div>
    </div>
  );
}


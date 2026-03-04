import React from "react";

export default function CustomerTopbar({
  title,
  queueText,
  mode,
  onModeChange,
  dailyCode,
  onDailyCodeChange,
  showControls = true,

  // NEW
  isAuthed,
  onLogout,
}) {
  return (
    <div className="topbar">
      <div>
        <div className="brand">{title}</div>
        <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
          {queueText || "Đang tải hàng chờ..."}
        </div>
      </div>

      <div className="topbarRight">
        {showControls && (
          <>
            <div className="modeBox">
              <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Chế độ</div>
              <select
                className="select"
                value={mode}
                onChange={(e) => onModeChange(e.target.value)}
                style={{ minWidth: 170 }}
              >
                <option value="ONSITE">Trực tiếp</option>
                <option value="REMOTE">Remote</option>
              </select>
            </div>

            {mode === "ONSITE" && (
              <div className="codeBox">
                <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>Mã ngày</div>
                <input
                  className="input"
                  value={dailyCode}
                  onChange={(e) => onDailyCodeChange(e.target.value)}
                  placeholder="VD: 1234"
                  style={{ width: 120 }}
                />
              </div>
            )}
          </>
        )}

        {!isAuthed ? (
          <a className="btn" href="/login">Đăng nhập</a>
        ) : (
          <button className="btn" onClick={onLogout}>Đăng xuất</button>
        )}
      </div>
    </div>
  );
}

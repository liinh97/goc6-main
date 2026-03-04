import React, { useMemo } from "react";
import { navigate } from "../../lib/route.js";

export default function NotificationsPanel({
  notis = [],
  compact = false,
  limit = 0,
  paginate = false,
  page = 1,
  pageSize = 20,
  onPageChange,
  onPageSizeChange,
  showGoToAll = false,

  onLoadUnread,
  onLoadAll,
  onReadAll,
  onMarkRead,
  onDeleteNoti,
}) {
  const items = Array.isArray(notis) ? notis : [];

  const effectiveSize = limit > 0 ? limit : pageSize;

  const totalPages = useMemo(() => {
    if (!paginate) return 1;
    return Math.max(1, Math.ceil(items.length / effectiveSize));
  }, [paginate, items.length, effectiveSize]);

  const curPage = paginate ? Math.min(Math.max(1, page), totalPages) : 1;
  const start = (curPage - 1) * effectiveSize;
  const view = paginate ? items.slice(start, start + effectiveSize) : items.slice(0, effectiveSize);

  const parsePayload = (x) => {
    let p = x?.payload;
    if (typeof p === "string") {
      try {
        p = JSON.parse(p);
      } catch {
        p = null;
      }
    }
    return p && typeof p === "object" ? p : {};
  };

  const typeLabel = (type) => {
    if (type === "ORDER_CREATED") return "Đơn mới";
    if (type === "ORDER_UPDATED") return "Đơn cập nhật";
    if (type === "ORDER_CANCELED") return "Đơn huỷ";
    return type || "Thông báo";
  };

  const fmtTime = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);

    const parts = new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).formatToParts(d);

    const get = (k) => parts.find((p) => p.type === k)?.value || "00";
    return `${get("hour")}:${get("minute")}:${get("second")} ${get("day")}-${get("month")}-${get("year")}`;
  };

  const renderItems = (list) =>
    Array.isArray(list) && list.length > 0 ? (
      <div style={{ marginTop: 6 }}>
        {list.map((it, idx) => (
          <div key={idx}>• {it?.name} × {it?.qty}</div>
        ))}
      </div>
    ) : (
      <div className="muted" style={{ marginTop: 6 }}>
        Không có món.
      </div>
    );

  const renderNotiBody = (x) => {
    const p = parsePayload(x);

    if (x.type === "ORDER_CREATED") {
      const note = typeof p.note === "string" ? p.note.trim() : "";
      const list = Array.isArray(p.items) ? p.items : [];
      return (
        <div>
          {note ? (
            <div>
              <b>Note:</b> {note}
            </div>
          ) : null}
          {renderItems(list)}
        </div>
      );
    }

    if (x.type === "ORDER_UPDATED") {
      const noteOld = typeof p.note_old === "string" ? p.note_old.trim() : "";
      const noteNew = typeof p.note_new === "string" ? p.note_new.trim() : "";
      const oldList = Array.isArray(p.items_old) ? p.items_old : [];
      const newList = Array.isArray(p.items_new) ? p.items_new : [];

      return (
        <div>
          <div style={{ marginTop: 2 }}>
            <b>Trước:</b>
            {noteOld ? (
              <div className="muted" style={{ marginTop: 4 }}>
                <b>Note:</b> {noteOld}
              </div>
            ) : null}
            {renderItems(oldList)}
          </div>

          <div style={{ marginTop: 10 }}>
            <b>Sau:</b>
            {noteNew ? (
              <div className="muted" style={{ marginTop: 4 }}>
                <b>Note:</b> {noteNew}
              </div>
            ) : null}
            {renderItems(newList)}
          </div>
        </div>
      );
    }

    // fallback
    const note =
      (typeof p.note === "string" && p.note.trim()) || (typeof p.note_new === "string" && p.note_new.trim()) || "";
    const list = (Array.isArray(p.items) && p.items) || (Array.isArray(p.items_new) && p.items_new) || [];

    if (!note && list.length === 0) {
      const code = p.order_code;
      if (code && x.type) return `${typeLabel(x.type)} • ${code}`;
      return x.message || x.content || x.text || "";
    }

    return (
      <div>
        {note ? (
          <div>
            <b>Note:</b> {note}
          </div>
        ) : null}
        {renderItems(list)}
      </div>
    );
  };

  return (
    <div className={`card ${compact ? "soft" : ""}`}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="h3">Thông báo</div>

        <div className="row">
          {onLoadUnread && (
            <button className="btn" onClick={onLoadUnread}>
              Chưa đọc
            </button>
          )}
          {onLoadAll && (
            <button className="btn" onClick={onLoadAll}>
              Tất cả
            </button>
          )}
          {onReadAll && (
            <button className="btn danger" onClick={onReadAll}>
              Đọc hết
            </button>
          )}
          {showGoToAll && (
            <button className="btn primary" onClick={() => navigate("/owner/notifications")}>
              Xem tất cả
            </button>
          )}
        </div>
      </div>

      {paginate && (
        <div className="row" style={{ marginTop: 10, justifyContent: "space-between" }}>
          <div className="muted" style={{ fontSize: 12 }}>
            Trang {curPage}/{totalPages} • {items.length} thông báo
          </div>

          <div className="row">
            <button className="btn" disabled={curPage <= 1} onClick={() => onPageChange?.(curPage - 1)}>
              Prev
            </button>
            <button className="btn" disabled={curPage >= totalPages} onClick={() => onPageChange?.(curPage + 1)}>
              Next
            </button>

            <select
              className="select"
              style={{ width: 110 }}
              value={effectiveSize}
              onChange={(e) => onPageSizeChange?.(Number(e.target.value))}
            >
              {[10, 20, 30, 50].map((n) => (
                <option key={n} value={n}>
                  {n}/trang
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        {view.length === 0 ? (
          <div className="muted">Không có thông báo.</div>
        ) : (
          view.map((x) => {
            const p = parsePayload(x);
            const code = p?.order_code;

            return (
              <div
                key={x.id || x.noti_id || x.created_at || Math.random()}
                className="card soft"
                style={{ marginBottom: 10, padding: 10 }}
              >
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <div style={{ fontWeight: 800 }}>
                    {typeLabel(x.type)}
                    {code ? ` • ${code}` : ""}
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {fmtTime(x.created_at)}
                  </div>
                </div>

                <div className="muted" style={{ marginTop: 6, fontSize: 13 }}>
                  {renderNotiBody(x)}
                </div>

                {(onMarkRead || onDeleteNoti) && (
                  <div className="row" style={{ justifyContent: "flex-end", marginTop: 8, gap: 8 }}>
                    {onMarkRead && !Number(x.is_read) && (
                      <button className="btn" onClick={() => onMarkRead(x.id || x.noti_id)}>
                        Mark read
                      </button>
                    )}

                    {onDeleteNoti && (
                      <button
                        className="btn danger"
                        onClick={() => {
                          const id = x.id || x.noti_id;
                          if (!id) return;
                          if (window.confirm("Xoá thông báo này?")) onDeleteNoti(id);
                        }}
                      >
                        Xoá
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

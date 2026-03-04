import React, { useEffect, useMemo, useState } from "react";

function formatVND(n) {
  return Number(n || 0).toLocaleString("vi-VN");
}

export default function FooterSummary({ menu, onReset, onCreateOrder, isEditing = false, initialNote = "" }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");

  // ✅ khi mở popup: nếu đang sửa đơn thì đổ note cũ vào
  useEffect(() => {
    if (!open) return;
    if (isEditing) setNote(String(initialNote || ""));
    else setNote("");
  }, [open, isEditing, initialNote]);

  const { selectedCount, total, selectedItems } = useMemo(() => {
    const items = Array.isArray(menu) ? menu : [];
    let sc = 0;
    let sum = 0;

    const selected = [];
    for (const m of items) {
      const q = Number(m.qty || 0);
      const p = Number(m.price || 0);
      if (q > 0) {
        sc += 1;
        sum += q * p;
        selected.push({
          id: m.id ?? m.sku ?? m.code ?? m.name,
          sku: m.sku,
          name: m.name,
          qty: q,
          price: p,
          lineTotal: q * p,
        });
      }
    }
    return { selectedCount: sc, total: sum, selectedItems: selected };
  }, [menu]);

  function openPopup() {
    if (selectedItems.length === 0) return;
    setOpen(true);
  }

  function closePopup() {
    setOpen(false);
    // ✅ đóng popup thì reset note hợp lý
    if (isEditing) setNote(String(initialNote || ""));
    else setNote("");
  }

  async function handleConfirm() {
    if (selectedItems.length === 0) return;

    await onCreateOrder({
      items: selectedItems.map((x) => ({
        sku: x.sku,
        name: x.name,
        qty: x.qty,
        price: x.price,
      })),
      note: String(note || "").trim(),
    });

    closePopup();
  }

  const topBtnText = isEditing ? "Sửa hoá đơn" : "Tạo hoá đơn";
  const modalTitle = isEditing ? "Xác nhận sửa hoá đơn" : "Xác nhận hoá đơn";
  const confirmText = isEditing ? "Lưu thay đổi" : "Chốt đơn";

  return (
    <>
      <div className="footerBar sticky">
        <div className="footerTop">
          <div className="footerLeft">
            <div className="muted" style={{ fontSize: 13 }}>
              Món đã chọn: <b>{selectedCount}</b>
            </div>
          </div>

          <div className="footerActions">
            <button className="btn" onClick={onReset}>Reset</button>
            <button className="btn" onClick={openPopup} disabled={selectedItems.length === 0}>
              {topBtnText}
            </button>
          </div>
        </div>

        <div className="footerBottom">
          <div />
          <div className="footerTotal">
            Tổng: <span>{formatVND(total)} đ</span>
          </div>
        </div>
      </div>

      {open && (
        <div className="modalOverlay" onMouseDown={closePopup}>
          <div className="modalCard" onMouseDown={(e) => e.stopPropagation()}>
            <div className="modalHeader">
              <div style={{ fontSize: 16, fontWeight: 700 }}>{modalTitle}</div>
              <button className="iconBtn" onClick={closePopup} aria-label="Đóng">✕</button>
            </div>

            <div className="modalBody">
              <div className="itemsList">
                {selectedItems.map((it) => (
                  <div className="itemRow" key={it.id}>
                    <div className="itemName">{it.name}</div>
                    <div className="itemMeta">
                      <span>x{it.qty}</span>
                      <span>{formatVND(it.price)}đ</span>
                      <b>{formatVND(it.lineTotal)}đ</b>
                    </div>
                  </div>
                ))}
              </div>

              <div className="noteBox">
                <div className="muted" style={{ fontSize: 13, marginBottom: 6 }}>
                  Ghi chú cho quán
                </div>
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ví dụ: ít cay, nhiều đá, không hành..."
                  rows={3}
                  className="noteInput"
                />
              </div>

              <div className="totalRow">
                <span>Tổng tiền</span>
                <b>{formatVND(total)} đ</b>
              </div>
            </div>

            <div className="modalFooter">
              <button className="btn ghost" onClick={closePopup}>Huỷ</button>
              <button className="btn" onClick={handleConfirm}>
                {confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

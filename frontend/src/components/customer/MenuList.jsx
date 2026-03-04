import React, { useMemo, useState } from "react";

function formatVND(n) {
  const x = Number(n || 0);
  return x.toLocaleString("vi-VN");
}

export default function MenuList({ menu, loading, onInc, onDec }) {

  const rows = useMemo(() => Array.isArray(menu) ? menu : [], [menu]);

  function addN(idx, n) {
    for (let i = 0; i < n; i++) onInc(idx);
  }

  return (
    <div className="menu-wrap">
      <div className="menu-head">
        <div className="h3" style={{ margin: 0 }}>Menu</div>
        {loading && <div className="muted">Đang tải...</div>}
      </div>

      <div className="menu-grid">
        {rows.map((m, idx) => {
          const qty = Number(m.qty || 0);
          const price = Number(m.price || 0);
          const total = qty * price;

          return (
            <div key={m.sku} className="menu-item">
              <div className="menu-img">{m.image_url ? "IMG" : "Ảnh"}</div>

              <div className="menu-body">
                <div className="menu-top">
                  <div style={{ minWidth: 0 }}>
                    <div className="menu-name">{m.name}</div>
                    <div className="menu-meta">
                      <span>Giá</span>
                      <span className="menu-price">{formatVND(price)}</span>
                    </div>
                  </div>

                  <div className="menu-total">{formatVND(total)} đ</div>
                </div>

                <div className="menu-bottom">
                  <div className="qtybar">
                    <button className="qbtn" onClick={() => onDec(idx)}>-</button>
                    <input className="qval" value={qty} readOnly />
                    <button className="qbtn" onClick={() => onInc(idx)}>+</button>

                    <button className="qquick" onClick={() => addN(idx, 2)}>2</button>
                    <button className="qquick" onClick={() => addN(idx, 5)}>5</button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

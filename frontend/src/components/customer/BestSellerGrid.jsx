import React from "react";

export default function BestSellerGrid({ best }) {
  return (
    <div>
      <div className="h3" style={{ margin: "8px 0" }}>BEST SELLER</div>
      <div className="bestGrid">
        {(best ?? []).map((x) => (
          <div key={x.sku} className="bestItem">
            <div className="bestName">{x.name}</div>
            <div className="bestMeta">{Number(x.price || 0).toLocaleString("vi-VN")}đ</div>
          </div>
        ))}
        {(!best || best.length === 0) && <div className="muted">Chưa set best seller.</div>}
      </div>
    </div>
  );
}

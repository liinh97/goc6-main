import React from "react";
import { navigate } from "../../lib/route.js";

export default function OwnerNav({ active = "dashboard" }) {
  const Btn = ({ id, to, children }) => (
    <button
      className={`btn ${active === id ? "primary" : ""}`}
      onClick={() => navigate(to)}
    >
      {children}
    </button>
  );

  return (
    <div className="row" style={{ marginTop: 12 }}>
      <Btn id="dashboard" to="/owner">Hàng chờ</Btn>
      <Btn id="orders" to="/owner/orders">Đơn hàng</Btn>
      <Btn id="menu" to="/owner/menu">Menu</Btn>
      <Btn id="best" to="/owner/best">Best sellers</Btn>
    </div>
  );
}


import React, { useEffect, useMemo, useState } from "react";
import { getCache } from "../lib/cache.js";
import useOwnerData from "../hooks/useOwnerData.js";
import * as orderApi from "../services/orderApi.js";

import OwnerTopbar from "../components/owner/OwnerTopbar.jsx";
import OwnerNav from "../components/owner/OwnerNav.jsx";
import OrdersPanel from "../components/owner/OrdersPanel.jsx";

function toYYYYMMDD(v /* YYYY-MM-DD */) {
  return v ? String(v).replaceAll("-", "") : "";
}

function todayInputYMD() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function OwnerOrdersListPage({ storeId }) {
  const cache = getCache();
  const adminKey = String(cache.admin_key || "").trim();

  // ✅ chỉ dùng hook này để hiển thị queue ở topbar + dùng setReady/setPaid
  const owner = useOwnerData({
    storeId,
    features: { queue: true, pollMs: 5000, menu: false, best: false, orders: false },
  });

  // ===== UI state =====
  const [startDate, setStartDate] = useState(todayInputYMD());
  const [endDate, setEndDate] = useState(todayInputYMD());

  const [orderStatus, setOrderStatus] = useState("");
  const [fulfillmentStatus, setFulfillmentStatus] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [orderType, setOrderType] = useState("");
  const [orderCode, setOrderCode] = useState("");

  // pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);

  const [loading, setLoading] = useState(false);
  const [orders, setOrders] = useState([]);

  const queueText = useMemo(() => {
    const q = owner.queue;
    return q
      ? `Đang chờ: ${q.active_queued_count} đơn • ~${Math.round((q.avg_seconds_per_order || 0) / 60)} phút/đơn\n`
      : "Đang tải hàng chờ...";
  }, [owner.queue]);

  const totalPages = Math.max(1, Math.ceil((Number(total) || 0) / (Number(pageSize) || 1)));

  async function load(next = {}) {
    const p = next.page ?? page;
    const ps = next.pageSize ?? pageSize;

    const s = toYYYYMMDD(startDate);
    const e = toYYYYMMDD(endDate || startDate);
    const range = s ? `${s}_${(e || s)}` : undefined;

    setLoading(true);
    try {
      const r = await orderApi.ownerGetOrders({
        storeId,
        adminKey,
        filter: {
          queueDate: range,
          orderStatus: orderStatus || undefined,
          fulfillmentStatus: fulfillmentStatus || undefined,
          paymentStatus: paymentStatus || undefined,
          orderType: orderType || undefined,
          orderCode: orderCode.trim() || undefined,
        },
        sort: { by: "queue_position", dir: "asc" },
        page: p,
        pageSize: ps,
      });

      if (!r.ok) {
        console.error("load orders failed", r.status, r.data);
        setOrders([]);
        setTotal(0);
        return;
      }

      const data = r.data || {};
      const items = Array.isArray(data.items) ? data.items : [];
      setOrders(items);
      setTotal(Number(data.total || 0) || 0);
      setPage(Number(data.page || p) || p);
      setPageSize(Number(data.page_size || ps) || ps);
    } finally {
      setLoading(false);
    }
  }

  function onApply() {
    setPage(1);
    load({ page: 1 });
  }

  function onReset() {
    const t = todayInputYMD();
    setStartDate(t);
    setEndDate(t);

    setOrderStatus("");
    setFulfillmentStatus("");
    setPaymentStatus("");
    setOrderType("");
    setOrderCode("");

    setPage(1);
    setPageSize(20);
    setTotal(0);

    setTimeout(() => load({ page: 1, pageSize: 20 }), 0);
  }

  useEffect(() => {
    load({ page: 1, pageSize: 20 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="page">
      <OwnerTopbar queueText={queueText} />
      <OwnerNav active="orders" />

      {/* Filters */}
      <div className="card" style={{ marginTop: 16 }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div className="h3" style={{ margin: 0 }}>Danh sách đơn hàng</div>
            <div className="muted" style={{ marginTop: 6, fontSize: 12 }}>
              Lọc theo ngày (range), trạng thái, mã đơn. Có phân trang.
            </div>
          </div>

          <div className="row">
            <button className="btn" disabled={loading} onClick={onReset}>Reset</button>
            <button className="btn primary" disabled={loading} onClick={onApply}>
              {loading ? "Đang tải..." : "Lọc"}
            </button>
          </div>
        </div>

        <div className="filters-grid" style={{ marginTop: 14 }}>
          <div>
            <div className="label">Từ ngày</div>
            <input className="input" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} disabled={loading} />
          </div>
          <div>
            <div className="label">Đến ngày</div>
            <input className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} disabled={loading} />
          </div>

          <div>
            <div className="label">Order status</div>
            <select className="select" value={orderStatus} onChange={(e) => setOrderStatus(e.target.value)} disabled={loading}>
              <option value="">Tất cả</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="CANCELED">CANCELED</option>
            </select>
          </div>

          <div>
            <div className="label">Fulfillment</div>
            <select className="select" value={fulfillmentStatus} onChange={(e) => setFulfillmentStatus(e.target.value)} disabled={loading}>
              <option value="">Tất cả</option>
              <option value="QUEUED">QUEUED</option>
              <option value="READY">READY</option>
              <option value="DELIVERING">DELIVERING</option>
              <option value="DONE">DONE</option>
            </select>
          </div>

          <div>
            <div className="label">Payment</div>
            <select className="select" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)} disabled={loading}>
              <option value="">Tất cả</option>
              <option value="UNPAID">UNPAID</option>
              <option value="PAID">PAID</option>
              <option value="REFUNDED">REFUNDED</option>
            </select>
          </div>

          <div>
            <div className="label">Order type</div>
            <select className="select" value={orderType} onChange={(e) => setOrderType(e.target.value)} disabled={loading}>
              <option value="">Tất cả</option>
              <option value="ONSITE">ONSITE</option>
              <option value="REMOTE">REMOTE</option>
            </select>
          </div>

          <div className="filters-wide">
            <div className="label">Order code</div>
            <input
              className="input"
              value={orderCode}
              onChange={(e) => setOrderCode(e.target.value)}
              placeholder="Nhập mã đơn (có thể nhập 1 phần)..."
              disabled={loading}
              onKeyDown={(e) => {
                if (e.key === "Enter") onApply();
              }}
            />
          </div>
        </div>
      </div>

      {/* Pagination bar */}
      <div className="card soft" style={{ marginTop: 12 }}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="muted" style={{ fontSize: 12 }}>
            Tổng: <b style={{ color: "var(--text)" }}>{total}</b> • Trang {page}/{totalPages}
          </div>

          <div className="row">
            <button className="btn" disabled={loading || page <= 1} onClick={() => load({ page: page - 1 })}>
              Prev
            </button>
            <button className="btn" disabled={loading || page >= totalPages} onClick={() => load({ page: page + 1 })}>
              Next
            </button>

            <select
              className="select"
              style={{ width: 120 }}
              disabled={loading}
              value={pageSize}
              onChange={(e) => {
                const ps = Number(e.target.value);
                setPageSize(ps);
                setPage(1);
                load({ page: 1, pageSize: ps });
              }}
            >
              {[10, 20, 30, 50, 100].map((n) => (
                <option key={n} value={n}>{n}/trang</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Orders list */}
      <div style={{ marginTop: 16 }}>
        <OrdersPanel orders={orders} onReady={owner.setReady} onPaid={owner.setPaid} />
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "../lib/api.js";
import { navigate } from "../lib/route.js";
import { getCache, setCache, setEditOrder, getEditOrder, clearEditOrder, getEffectiveCustomerId } from "../lib/cache.js";

/**
 * features:
 *  - menu: load menu
 *  - best: load best_sellers
 *  - queue: load queue summary
 *  - myOrder: load order detail (needs orderCode+token)
 *  - publicOrders: load public orders list
 *  - pollMs: polling interval (only polls enabled parts)
 */
export default function useCustomerData({ storeId, features }) {

  const config = useMemo(() => {
    const f = features || {};
    return {
      menu: f.menu !== false,           // default true
      best: f.best !== false,           // default true
      queue: f.queue !== false,         // default true
      myOrder: !!f.myOrder,             // default false (quan trọng!)
      publicOrders: !!f.publicOrders,   // default false
      pollMs: typeof f.pollMs === "number" ? f.pollMs : 5000,
    };
  }, [features]);

  const did = getEffectiveCustomerId();
  const cache0 = useMemo(() => getCache(), []);
  const edit0 = useMemo(() => getEditOrder(), []);
  const isEditingOrder = !!(edit0?.order_code && edit0?.order_token);

  // settings
  const [dailyCode, setDailyCodeState] = useState(cache0.daily_code || "");
  const isLoggedIn = !!cache0.auth_token;
  const initialMode = cache0.order_mode || (isLoggedIn ? "ONSITE" : "ONSITE");
  const [mode, setModeState] = useState(initialMode);

  // order identity
  const [orderCode, setOrderCode] = useState(edit0?.order_code || cache0.order_code || "");
  const [orderToken, setOrderToken] = useState(edit0?.order_token || cache0.order_token || "");

  // data
  const [order, setOrder] = useState(null);
  const [note, setNote] = useState(edit0?.note || "");
  const [statusMsg, setStatusMsg] = useState("");

  const [menu, setMenu] = useState([]);
  const [best, setBest] = useState([]);
  const [loadingMenu, setLoadingMenu] = useState(false);

  const [queue, setQueue] = useState(null);
  const [publicOrders, setPublicOrders] = useState([]);
  const [payQR, setPayQR] = useState(null);

  // --- guards to avoid state update after unmount
  const aliveRef = useRef(true);
  const appliedEditRef = useRef(false);

  function setDailyCode(v) {
    setDailyCodeState(v);
    setCache({ daily_code: v });
  }

  function setMode(v) {
    setModeState(v);
    setCache({ order_mode: v });
  }

  function selectedItems() {
    return (menu ?? [])
      .filter((m) => Number(m.qty || 0) > 0)
      .map((m) => ({
        sku: m.sku,
        name: m.name,
        qty: Number(m.qty || 0),
        price: Number(m.price || 0),
      }));
  }

  // ---------- loaders ----------
  async function loadMenu() {
    if (!config.menu) return;
    const m = await apiFetch(`/public/menu`);
    if (!aliveRef.current) return;

    if (m.ok) {
      const data = await m.json();
      let base = (Array.isArray(data) ? data : []).map((x) => ({ ...x, qty: 0 }));

      const ed = getEditOrder();

      // ✅ chỉ apply 1 lần để tránh giật qty khi reload menu
      if (ed?.items?.length && !appliedEditRef.current) {
        const map = new Map(ed.items.map((it) => [String(it.sku || ""), Number(it.qty || 0)]));
        base = base.map((row) => ({ ...row, qty: map.get(String(row.sku || "")) || 0 }));
        appliedEditRef.current = true;

        // nếu muốn note sync lại cho chắc:
        if (typeof ed.note === "string") setNote(ed.note);
      }

      // nếu không còn edit order nữa -> cho phép apply lại lần sau
      if (!ed) appliedEditRef.current = false;

      setMenu(base);
    } else {
      console.error("load menu failed", m.status, await m.text());
      setMenu([]);
    }
  }

  async function loadBest() {
    if (!config.best) return;
    const b = await apiFetch(`/public/best_sellers?store_id=${storeId}`);
    if (!aliveRef.current) return;

    if (b.ok) {
      const data = await b.json();
      setBest(Array.isArray(data) ? data : []);
    } else {
      console.error("load best_sellers failed", b.status, await b.text());
      setBest([]);
    }
  }

  async function loadMenuAndBest() {
    if (!config.menu && !config.best) return;
    setLoadingMenu(true);
    try {
      // load in parallel (nhanh hơn)
      await Promise.all([config.menu ? loadMenu() : Promise.resolve(), config.best ? loadBest() : Promise.resolve()]);
    } finally {
      if (aliveRef.current) setLoadingMenu(false);
    }
  }

  async function loadQueue() {
    if (!config.queue) return;
    const res = await apiFetch(`/public/queue?store_id=${storeId}`);
    if (!res.ok) {
      console.warn("loadQueue failed", res.status);
      return;
    }
    const data = await res.json();
    if (aliveRef.current) setQueue(data);
  }

  async function loadPublicOrders() {
    if (!config.publicOrders) return;
    const res = await apiFetch(`/public/orders?store_id=${storeId}`);
    if (!res.ok) {
      console.warn("loadPublicOrders failed", res.status);
      return;
    }
    const data = await res.json();
    if (aliveRef.current) setPublicOrders(Array.isArray(data) ? data : []);
  }

  async function loadMyOrder(code = orderCode, token = orderToken) {
    if (!config.myOrder) return;
    if (!code) return;

    const qs = new URLSearchParams({ store_id: String(storeId) });

    // guest mới cần t
    if (!isAuthed) {
      if (!token) return;
      qs.set("t", token);
    }

    const res = await apiFetch(`/orders/${encodeURIComponent(code)}?${qs.toString()}`, {
      headers: { "X-Device-Id": did },
    });

    if (!res.ok) {
      if (!aliveRef.current) return;
      setOrder(null);
      setStatusMsg(`Không lấy được đơn: ${res.status} ${await res.text()}`);
      return;
    }

    const data = await res.json();
    if (!aliveRef.current) return;

    setOrder(data);
    setNote(data.note || "");

    // ✅ AUTO CLEAR: nếu đơn đã kết thúc -> xoá cache để tạo đơn mới
    const ps = String(data?.payment_status || "").toUpperCase();

    if (ps === "PAID") {
      clearEditOrder();
      setCache({ order_code: "", order_token: "" });

      setOrderCode("");
      setOrderToken("");
      setOrder(null);
      setNote("");
      setStatusMsg("Đơn đã kết thúc. Bạn có thể tạo đơn mới.");
    }
  }

  // ---------- actions ----------
  async function createOrder(opts = {}) {
    setStatusMsg("");
    setPayQR(null);

    const items = Array.isArray(opts.items) ? opts.items : selectedItems();
    const noteToSend = typeof opts.note === "string" ? opts.note : note;

    if (items.length === 0) return setStatusMsg("Chọn ít nhất 1 món.");
    if (mode === "ONSITE" && !String(dailyCode || "").trim()) return setStatusMsg("Thiếu mã ngày.");

    // ---- nếu đang sửa đơn -> UPDATE (PUT) ----
    const ed = getEditOrder();
    if (ed?.order_code && ed?.order_token) {
      console.log('put')
      const res = await apiFetch(
        `/orders/${encodeURIComponent(ed.order_code)}?store_id=${storeId}&t=${encodeURIComponent(ed.order_token)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json", "X-Device-Id": did },
          body: JSON.stringify({ note: noteToSend, items }),
        }
      );

      if (!res.ok) return setStatusMsg(`Sửa đơn lỗi: ${res.status} ${await res.text()}`);

      clearEditOrder();
      appliedEditRef.current = false; // ✅
      setStatusMsg("Đã lưu thay đổi đơn.");

      await Promise.all([config.queue ? loadQueue() : null, config.publicOrders ? loadPublicOrders() : null].filter(Boolean));
      if (config.myOrder) await loadMyOrder(ed.order_code, ed.order_token);
      return;
    }

    // ---- bình thường: CREATE ----
    const body = {
      store_id: storeId,
      device_id: did,
      note: noteToSend,
      items,
      ...(mode === "ONSITE" ? { daily_code: dailyCode } : {}),
    };

    const path =
      mode === "REMOTE"
        ? `/orders/remote?store_id=${storeId}`
        : `/orders/onsite?store_id=${storeId}`;

    const res = await apiFetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Device-Id": did },
      body: JSON.stringify(body),
    });

    if (!res.ok) return setStatusMsg(`Tạo đơn lỗi: ${res.status} ${await res.text()}`);

    const data = await res.json();
    if (!aliveRef.current) return;

    setOrderCode(data.order_code);
    setOrderToken(data.order_token);

    setCache({
      store_id: storeId,
      daily_code: dailyCode,
      order_mode: mode,
      order_code: data.order_code,
      order_token: data.order_token,
    });

    setEditOrder({
      order_code: data.order_code,
      order_token: data.order_token,
      note: data.note,
      items: items.map(it => ({ sku: it.sku, name: it.name, qty: it.qty })),
    });

    setStatusMsg(`Đã tạo đơn: ${data.order_code}`);

    if (config.myOrder) await loadMyOrder(data.order_code, data.order_token);
    await Promise.all([config.queue ? loadQueue() : null, config.publicOrders ? loadPublicOrders() : null].filter(Boolean));
  }

  async function updateMyOrder() {
    if (!config.myOrder) return;
    if (!orderCode || !orderToken) return;

    const items = selectedItems();
    if (items.length === 0) return setStatusMsg("Không thể update đơn rỗng.");

    const res = await apiFetch(
      `/orders/${encodeURIComponent(orderCode)}?store_id=${storeId}&t=${encodeURIComponent(orderToken)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json", "X-Device-Id": did },
        body: JSON.stringify({ note, items }),
      }
    );

    if (!res.ok) return setStatusMsg(`Sửa đơn lỗi: ${res.status} ${await res.text()}`);

    setStatusMsg("Đã cập nhật đơn.");
    await loadMyOrder();
    await Promise.all([config.queue ? loadQueue() : null, config.publicOrders ? loadPublicOrders() : null].filter(Boolean));
  }

  async function cancelMyOrder() {
    if (!config.myOrder) return;
    if (!orderCode || !orderToken) return;

    const res = await apiFetch(
      `/orders/${encodeURIComponent(orderCode)}/cancel?store_id=${storeId}&t=${encodeURIComponent(orderToken)}`,
      { method: "POST", headers: { "X-Device-Id": did } }
    );

    if (!res.ok) return setStatusMsg(`Huỷ lỗi: ${res.status} ${await res.text()}`);

    // ✅ 1) xoá edit_order (localStorage)
    clearEditOrder();
    appliedEditRef.current = false;

    // ✅ 2) xoá cache order_code/order_token (localStorage)
    setCache({
      order_code: "",
      order_token: "",
      // tuỳ bạn: nếu muốn bỏ luôn store_id/daily_code thì xoá thêm
      // store_id: "",
      // daily_code: "",
    });

    // ✅ 3) xoá state trong hook để UI không hiện lại
    setOrder(null);
    setOrderCode("");
    setOrderToken("");
    setNote("");

    setStatusMsg("Đã huỷ đơn.");

    await Promise.all([config.queue ? loadQueue() : null, config.publicOrders ? loadPublicOrders() : null].filter(Boolean));
  }

  function pickOrderIdentity(curCode, curToken) {
    const ed = getEditOrder();
    const c = getCache();

    const code = curCode || ed?.order_code || c?.order_code || "";
    const token = curToken || ed?.order_token || c?.order_token || "";

    return { code, token };
  }

  async function openPayQR() {
    if (!config.myOrder) return;
    if (!orderCode || !orderToken) return;

    const url =
      `/orders/${encodeURIComponent(orderCode)}` +
      `/pay_qr?store_id=${storeId}&t=${encodeURIComponent(orderToken)}`;

    const res = await apiFetch(url, { headers: { "X-Device-Id": did } });

    if (!res.ok) return setStatusMsg(`PayQR lỗi: ${res.status} ${await res.text()}`);

    const data = await res.json();
    if (aliveRef.current) setPayQR(data);
  }

  function closePayQR() {
    setPayQR(null);
  }

  async function requestCashPay() {
    if (!config.myOrder) return;
    if (!orderCode || !orderToken) return;

    const res = await apiFetch(
      `/orders/${encodeURIComponent(orderCode)}/pay_cash?store_id=${storeId}&t=${encodeURIComponent(orderToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Device-Id": did },
        body: JSON.stringify({ method: "CASH" }),
      }
    );

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`${res.status} ${txt || "request cash failed"}`);
    }

    // optional: backend có thể trả {ok:true}
    setStatusMsg("Đã báo quán: thanh toán tiền mặt.");
    if (config.queue) loadQueue();
  }

  function reloadQueueAndPublicOrders() {
    if (config.queue) loadQueue();
    if (config.publicOrders) loadPublicOrders();
  }

  // derived flags
  const canEdit = order?.order_status === "ACTIVE" && order?.fulfillment_status === "QUEUED";
  const canPayQR = order?.order_status === "ACTIVE" && order?.payment_status === "UNPAID";

  // ---------- lifecycle ----------
  useEffect(() => {
    aliveRef.current = true;

    // initial load theo flags
    if (config.menu || config.best) loadMenuAndBest();
    if (config.queue) loadQueue();
    if (config.publicOrders) loadPublicOrders();
    if (config.myOrder && orderCode && orderToken) loadMyOrder(orderCode, orderToken);

    // polling chỉ poll cái cần
    const needPoll = config.queue || config.publicOrders;
    let t = null;
    if (needPoll && config.pollMs > 0) {
      t = setInterval(() => {
        if (config.queue) loadQueue();
        if (config.publicOrders) loadPublicOrders();
      }, config.pollMs);
    }

    return () => {
      aliveRef.current = false;
      if (t) clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function beginEditOrderFromLoadedOrder() {
    if (!order || !orderCode || !orderToken) return;

    const items = Array.isArray(order.items) ? order.items : [];
    setEditOrder({
      order_code: orderCode,
      order_token: orderToken,
      note: typeof note === "string" ? note : (order.note || ""),
      items: items.map((it) => ({
        sku: it.sku || "",
        name: it.name || "",
        qty: Number(it.qty || 0),
      })),
    });

    navigate("/menu");
  }

  function hasCustomerToken() {
    const c = getCache();
    return !!String(c.customer_token || "").trim();
  }

  const isAuthed = hasCustomerToken();

  function logout() {
    setCache({ customer_token: "", customer_phone: "" });
    navigate("/menu");
  }

  return {
    // state
    dailyCode,
    mode,
    orderCode,
    orderToken,
    order,
    note,
    statusMsg,
    menu,
    best,
    loadingMenu,
    queue,
    publicOrders,
    payQR,
    setStatusMsg,

    // setters
    setDailyCode,
    setMode,
    setNote,

    // menu qty actions
    incQty: (idx) => setMenu((cur) => cur.map((x, i) => (i === idx ? { ...x, qty: Number(x.qty || 0) + 1 } : x))),
    decQty: (idx) => setMenu((cur) => cur.map((x, i) => (i === idx ? { ...x, qty: Math.max(0, Number(x.qty || 0) - 1) } : x))),

    // actions
    createOrder,
    isEditingOrder,
    beginEditOrderFromLoadedOrder,
    loadMyOrder,
    updateMyOrder,
    cancelMyOrder,
    openPayQR,
    closePayQR,
    requestCashPay,
    logout,
    isAuthed,

    // text tiện UI:
    submitText: getEditOrder()?.order_code ? "Lưu thay đổi" : "Tạo đơn",

    // reloads
    loadMenuAndBest,
    loadQueue,
    loadPublicOrders,
    reloadQueueAndPublicOrders,

    // derived
    canEdit,
    canPayQR,

    resetCart: () => setMenu((cur) => cur.map((x) => ({ ...x, qty: 0 }))),
  };
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCache, setCache, getEffectiveOwnerToken, getQueuePage, getQueuePageSize } from "../lib/cache.js";
import { speak } from "../lib/speech.js";

import { useEventSource } from "./useEventSource.js";
import * as notiApi from "../services/notiApi.js";
import * as menuApi from "../services/menuApi.js";
import * as orderApi from "../services/orderApi.js";
import * as commonApi from "../services/commonApi.js";

function ymdToday() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`; // YYYYMMDD
}

export default function useOwnerData({ storeId, features }) {

  const config = useMemo(() => {
    const f = features || {};
    return {
      menu: f.menu !== true,
      best: f.best !== true,
      queue: f.queue !== true,
      orderCalculate: f.orderCalculate !== true,
      orders: !!f.orders,
      pollMs: typeof f.pollMs === "number" ? f.pollMs : 5000,
    };
  }, [features]);

  console.log(config)

  const cache0 = useMemo(() => getCache(), []);

  // ✅ token-based auth (owner/staff)
  const [ownerToken, setOwnerToken] = useState(getEffectiveOwnerToken());

  const [voiceOn, setVoiceOn] = useState(false);

  const [orderCalculate, setOrderCalculate] = useState(null);
  const [orders, setOrders] = useState([]);
  const [notis, setNotis] = useState([]);

  const [queue, setQueue] = useState([]);
  const [queueTotal, setQueueTotal] = useState(0);

  const [queuePage, _setQueuePage] = useState(getQueuePage("owner_queue_page"));
  const [queuePageSize, _setQueuePageSize] = useState(getQueuePageSize("owner_queue_page_size"));

  const aliveRef = useRef(true);

  const queuePageRef = useRef(queuePage);
  const queuePageSizeRef = useRef(queuePageSize);

  // ✅ keep latest token for SSE url / calls safety
  const ownerTokenRef = useRef(ownerToken);

  useEffect(() => { queuePageRef.current = queuePage; }, [queuePage]);
  useEffect(() => { queuePageSizeRef.current = queuePageSize; }, [queuePageSize]);

  useEffect(() => {
    ownerTokenRef.current = ownerToken;
    setCache({ owner_token: ownerToken });
  }, [ownerToken]);

  function setQueuePage(p) {
    _setQueuePage(p);
    setCache({ owner_queue_page: p });
  }

  function setQueuePageSize(ps) {
    _setQueuePageSize(ps);
    setCache({ owner_queue_page_size: ps });
  }

  const [ownerMenu, setOwnerMenu] = useState([]);
  const [bsInfo, setBsInfo] = useState(null);
  const [bsInput, setBsInput] = useState("nem-chua-ran,khoai-tay-chien,banh-ran");

  // ---------- loaders ----------
  async function loadQueue(next = {}) {
    if (!config.queue) return;

    const p = next.page ?? queuePageRef.current ?? 1;
    const ps = next.pageSize ?? queuePageSizeRef.current ?? 10;

    const s = ymdToday();
    const range = `${s}_${s}`;

    const r = await orderApi.ownerGetOrders({
      storeId,
      filter: { queueDate: range, fulfillmentStatus: "QUEUED", orderStatus: "ACTIVE" },
      sort: { by: "queue_position", dir: "asc" },
      page: p,
      pageSize: ps,
    });

    if (!r.ok) {
      console.error("loadQueue failed", r.status, r.data);
      if (aliveRef.current) {
        setQueue([]);
        setQueueTotal(0);
      }
      return;
    }

    const data = r.data || {};
    const items = Array.isArray(data.items) ? data.items : [];
    const total = Number(data.total || 0) || 0;
    const pageOut = Number(data.page || p) || p;

    if (!aliveRef.current) return;

    setQueue(items);
    setQueueTotal(total);

    if (pageOut !== queuePageRef.current) {
      queuePageRef.current = pageOut;
      _setQueuePage(pageOut);
      setCache({ owner_queue_page: pageOut });
    }

    if (next.pageSize != null && ps !== queuePageSizeRef.current) {
      queuePageSizeRef.current = ps;
      _setQueuePageSize(ps);
      setCache({ owner_queue_page_size: ps });
    }
  }

  async function loadOrders() {
    if (!config.orders) return;
    // TODO
  }

  async function loadorderCalculate() {
    if (!config.orderCalculate) return;
    const r = await orderApi.ownerGetQueue({ storeId });
    if (!r.ok) {
      console.warn("loadorderCalculate failed", r.status);
      return;
    }
    if (aliveRef.current) setOrderCalculate(r.data);
  }

  async function loadNotis(unreadOnly = false) {
    const r = await notiApi.ownerGetNotis({ storeId, unreadOnly });
    if (!r.ok) {
      console.error("loadNotis failed", r.status, r.data);
      if (aliveRef.current) setNotis([]);
      return;
    }
    if (aliveRef.current) setNotis(Array.isArray(r.data) ? r.data : []);
  }

  // ---------- actions ----------
  async function setReady(id) {
    await orderApi.ownerSetReady({ storeId, id });
    await Promise.all(
      [config.queue ? loadQueue({ page: queuePageRef.current, pageSize: queuePageSizeRef.current }) : null, loadorderCalculate(), loadNotis(true)].filter(Boolean)
    );
    if (config.orders) await loadOrders();
  }

  async function setPaid(id) {
    const method = (prompt("Payment method: CASH | QR | MB", "CASH") || "CASH").toUpperCase().trim();
    await orderApi.ownerSetPaid({ storeId, id, method });

    await Promise.all(
      [config.queue ? loadQueue({ page: queuePageRef.current, pageSize: queuePageSizeRef.current }) : null, loadorderCalculate(), loadNotis(true)].filter(Boolean)
    );
    if (config.orders) await loadOrders();
  }

  async function markRead(id) {
    await notiApi.ownerMarkRead({ storeId, id });
    await loadNotis(true);
  }

  async function readAll() {
    await notiApi.ownerReadAll({ storeId });
    await loadNotis(true);
  }

  async function deleteNotification(id) {
    await notiApi.ownerDeleteNotification({ storeId, id });
    await loadNotis(true);
  }

  async function loadOwnerMenu() {
    if (!config.menu) return;
    const r = await menuApi.ownerGetMenu({ storeId });
    if (!r.ok) {
      console.error("loadOwnerMenu failed", r.status, r.data);
      if (aliveRef.current) setOwnerMenu([]);
      return;
    }
    if (aliveRef.current) setOwnerMenu(Array.isArray(r.data) ? r.data : []);
  }

  async function toggleMenuItem(sku, active) {
    const r = await menuApi.ownerToggleMenuItem({ storeId, sku, active });
    if (!r.ok) {
      console.error("toggleMenuItem failed", r.status, r.data);
      return;
    }
    await loadOwnerMenu();
  }

  async function saveMenuBulk() {
    const items = (ownerMenu ?? []).map((x) => ({
      sku: x.sku,
      name: x.name,
      price: Number(x.price || 0),
      active: !!x.active,
      sort_order: Number(x.sort_order || 0),
    }));

    const r = await menuApi.ownerUpsertMenu({ storeId, items });
    if (!r.ok) {
      console.error("saveMenuBulk failed", r.status, r.data);
      return;
    }
    speak("Đã lưu menu");
    await loadOwnerMenu();
  }

  async function deleteMenuItem(sku) {
    const r = await menuApi.ownerDeleteMenuItem({ storeId, sku });
    if (!r.ok) {
      if (r.status === 409) {
        alert("Không xoá được vì món đang được dùng trong dữ liệu (đơn hàng/best seller...).");
        return;
      }
      console.error("deleteMenuItem failed", r.status, r.data);
      alert("Xoá thất bại.");
      return;
    }
    speak("Đã xoá món");
    await loadOwnerMenu();
  }

  function addMenuRow() {
    setOwnerMenu((cur) => {
      const tmpId = `tmp_${Date.now()}_${Math.random().toString(16).slice(2)}`;
      return [
        {
          _tmpId: tmpId,
          sku: "",
          name: "Món mới",
          price: 0,
          active: true,
          sort_order: (cur?.length || 0) * 10 + 10,
        },
        ...(cur || []),
      ];
    });
  }

  async function addMenuItemNow(item) {
    const r = await menuApi.ownerUpsertMenu({
      storeId,
      items: [
        {
          sku: item.sku,
          name: item.name,
          price: Number(item.price || 0),
          active: !!item.active,
          sort_order: Number(item.sort_order || 0),
        },
      ],
    });

    if (!r.ok) {
      console.error("addMenuItemNow failed", r.status, r.data);
      alert("Add thất bại.");
      return false;
    }

    speak("Đã thêm món");
    await loadOwnerMenu();
    return true;
  }

  async function loadBestSellerInfo() {
    if (!config.best) return;
    const r = await menuApi.ownerGetBestSellers({ storeId });
    if (!r.ok) {
      console.error("loadBestSellerInfo failed", r.status, r.data);
      if (aliveRef.current) setBsInfo(null);
      return;
    }

    const data = r.data;
    if (aliveRef.current) setBsInfo(data);

    const ov = Array.isArray(data?.override_skus) ? data.override_skus : [];
    const df = Array.isArray(data?.default_skus) ? data.default_skus : [];
    const seed = (ov.length ? ov : df).slice(0, 3).join(",");
    if (seed) setBsInput(seed);
  }

  async function saveBestSellersManual() {
    const skus = bsInput.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 3);
    const r = await menuApi.ownerSaveBestSellers({ storeId, skus });
    if (!r.ok) {
      console.error("saveBestSellersManual failed", r.status, r.data);
      return;
    }
    speak("Đã cập nhật best seller");
    await loadBestSellerInfo();
  }

  async function setBestSellerMode(mode) {
    const r = await menuApi.ownerSetBestSellerMode({ storeId, mode });
    if (!r.ok) {
      console.error("setBestSellerMode failed", r.status, r.data);
      return;
    }
    await loadBestSellerInfo();
  }

  async function reloadAll() {
    await Promise.all(
      [
        config.queue ? loadQueue({ page: queuePageRef.current, pageSize: queuePageSizeRef.current }) : null,
        config.orderCalculate ? loadorderCalculate() : null,
        loadNotis(true),
        config.menu ? loadOwnerMenu() : null,
        config.best ? loadBestSellerInfo() : null,
        config.orders ? loadOrders() : null,
      ].filter(Boolean)
    );
  }

  // ---------- SSE ----------
  // ✅ SSE url uses token inside ownerApi (query auth=token) for EventSource
  const sseUrl = useMemo(() => commonApi.ownerStreamUrl({ storeId }), [storeId, ownerToken]);

  const onSseMessage = useCallback(
    (e) => {
      try {
        const msg = JSON.parse(e.data || "{}");

        if (config.queue) loadQueue({ page: queuePageRef.current, pageSize: queuePageSizeRef.current });
        loadNotis(true);
        if (config.orderCalculate) loadorderCalculate();
        if (config.orders) loadOrders();

        if (voiceOn && msg?.type) {
          const t = String(msg.type);
          if (t === "ORDER_CREATED") speak("Có đơn mới");
          else if (t === "ORDER_CREATED_REMOTE") speak("Có đơn remote mới");
          else if (t === "ORDER_UPDATED") speak("Đơn vừa được sửa");
          else if (t === "ORDER_CANCELED") speak("Có đơn bị huỷ");
          else if (t === "ADDON_CREATED") speak("Khách gọi thêm món");
          else if (t === "ADDON_MERGED") speak("Đã gộp món gọi thêm");
          else if (t === "ORDER_READY") speak("Đã chốt đơn");
          else if (t === "ORDER_PAID") speak("Đã thanh toán");
          else if (t === "PAY_QR_OPENED") speak("Khách mở mã thanh toán");
        }
      } catch {
        // ignore
      }
    },
    [voiceOn, config.queue, config.orderCalculate, config.orders]
  );

  // ✅ enable SSE only when token exists (NOT adminKey)
  useEventSource(sseUrl, { enabled: !!ownerToken, onMessage: onSseMessage });

  // ---------- lifecycle ----------
  useEffect(() => {
    aliveRef.current = true;

    reloadAll();

    const needPoll = config.queue || config.orderCalculate || config.orders;
    let t = null;

    if (needPoll && config.pollMs > 0) {
      t = setInterval(() => {
        if (config.queue) loadQueue({ page: queuePageRef.current, pageSize: queuePageSizeRef.current });
        if (config.orderCalculate) loadorderCalculate();
        if (config.orders) loadOrders();
      }, config.pollMs);
    }

    return () => {
      aliveRef.current = false;
      if (t) clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    ownerToken,
    setOwnerToken,

    compact,
    voiceOn,

    orderCalculate,
    orders,
    notis,

    ownerMenu,
    bsInfo,
    bsInput,

    setVoiceOn,
    setOwnerMenu,
    setBsInput,

    loadOrders,
    loadNotis,

    setReady,
    setPaid,

    markRead,
    readAll,
    reloadAll,
    deleteNotification,

    loadOwnerMenu,
    toggleMenuItem,
    saveMenuBulk,
    addMenuRow,
    deleteMenuItem,
    addMenuItemNow,

    loadBestSellerInfo,
    saveBestSellersManual,
    setBestSellerMode,

    queue,
    queueTotal,
    queuePage,
    queuePageSize,
    setQueuePage,
    setQueuePageSize,
    loadQueue,
  };
}

export function safeUUID() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();

  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return "did-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}

export function getCache() {
  try {
    return JSON.parse(localStorage.getItem("foodcart_cache") || "{}");
  } catch {
    return {};
  }
}

export function setCache(patch) {
  const cur = getCache();
  const next = { ...cur, ...patch };
  localStorage.setItem("foodcart_cache", JSON.stringify(next));
  return next;
}

const KEY_EDIT_ORDER = "edit_order";

export function setEditOrder(ed) {
  try {
    localStorage.setItem(KEY_EDIT_ORDER, JSON.stringify(ed || {}));
  } catch {}
}

export function getEditOrder() {
  try {
    const s = localStorage.getItem(KEY_EDIT_ORDER);
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

export function clearEditOrder() {
  try {
    localStorage.removeItem(KEY_EDIT_ORDER);
  } catch {}
}

export function getOrCreateDeviceId() {
  const k = "foodcart_did";
  let v = localStorage.getItem(k);
  if (!v) {
    v = safeUUID();
    localStorage.setItem(k, v);
  }
  return v;
}

export function getEffectiveCustomerId() {
  const cache = getCache();
  const token = String(cache.customer_token || "").trim();
  if (token) return token;
  return getOrCreateDeviceId();
}

export function getEffectiveOwnerToken() {
  const cache = getCache();
  return String(cache.owner_token || "").trim();
}

export function getQueuePage(key) {
  const cache = getCache();
  return Number(cache.key || 1) || 1;
}

export function getQueuePageSize(key) {
  const cache = getCache();
  return Number(cache.key || 10) || 10;
}
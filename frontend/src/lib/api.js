export const apiBase = "/api"; // Vite proxy -> backend

import { getCache, getOrCreateDeviceId } from "./cache.js";

export async function apiFetch(path, { method="GET", headers={}, body } = {}) {
  const cache = getCache();
  const finalHeaders = { ...headers };

  // always device id (guest identity)
  if (!finalHeaders["X-Device-Id"]) {
    finalHeaders["X-Device-Id"] = getOrCreateDeviceId();
  }

  // attach auth token by route
  const p = String(path || "");
  if (p.startsWith("/owner")) {
    const tok = String(cache.owner_token || "").trim();
    if (tok && !finalHeaders["Authorization"]) {
      finalHeaders["Authorization"] = `Bearer ${tok}`;
      finalHeaders["X-Device-Id"] = null;
    }
  } else {
    // customer token (nếu có login customer)
    const tok = String(cache.customer_token || "").trim();
    if (tok && !finalHeaders["Authorization"]) {
      finalHeaders["Authorization"] = `Bearer ${tok}`;
    }
  }

  // body stringify
  let finalBody = body;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const isBlob = typeof Blob !== "undefined" && body instanceof Blob;
  if (body && typeof body === "object" && !isFormData && !isBlob) {
    if (!finalHeaders["Content-Type"]) finalHeaders["Content-Type"] = "application/json";
    finalBody = JSON.stringify(body);
  }

  return fetch(`${apiBase}${path}`, { method, headers: finalHeaders, body: finalBody });
}

/**
 * Optional helper: trả về data luôn (JSON parse) và throw khi HTTP !ok
 * Dùng cho vài chỗ muốn code gọn (login/register).
 */
export async function apiJson(path, opts) {
  const res = await apiFetch(path, opts);
  const ct = res.headers.get("content-type") || "";
  const data = ct.includes("application/json") ? await res.json().catch(() => null) : await res.text().catch(() => "");

  if (!res.ok) {
    const msg =
      (data && typeof data === "object" && (data.error || data.message)) ||
      (typeof data === "string" && data) ||
      `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

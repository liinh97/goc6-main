import { apiFetch } from "../lib/api.js";
import { qs, readBody, wrap } from "./_http.js";
import { getCache, getOrCreateDeviceId } from "../lib/cache.js";

export async function getMyOrder({ storeId, did, code, token }) {
  const res = await apiFetch(
    `/orders/${encodeURIComponent(code)}${qs({ store_id: storeId, t: token })}`,
    { headers: { "X-Device-Id": did } }
  );
  return wrap(res, await readBody(res));
}

export async function createOrder({ storeId, did, mode, dailyCode, note, items }) {
  const path = mode === "REMOTE" ? `/orders/remote` : `/orders/onsite`;
  const res = await apiFetch(`${path}${qs({ store_id: storeId })}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Device-Id": did },
    body: JSON.stringify({
      store_id: storeId,
      device_id: did,
      note,
      items,
      ...(mode === "ONSITE" ? { daily_code: dailyCode } : {}),
    }),
  });
  return wrap(res, await readBody(res));
}

export async function updateOrder({ storeId, did, code, token, note, items }) {
  const res = await apiFetch(
    `/orders/${encodeURIComponent(code)}${qs({ store_id: storeId, t: token })}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-Device-Id": did },
      body: JSON.stringify({ note, items }),
    }
  );
  return wrap(res, await readBody(res));
}

export async function cancelOrder({ storeId, did, code, token }) {
  const res = await apiFetch(
    `/orders/${encodeURIComponent(code)}/cancel${qs({ store_id: storeId, t: token })}`,
    { method: "POST", headers: { "X-Device-Id": did } }
  );
  return wrap(res, await readBody(res));
}

export async function addOnAfterReady({ storeId, did, code, token, note, items }) {
  const res = await apiFetch(
    `/orders/${encodeURIComponent(code)}/addons${qs({ store_id: storeId, t: token })}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Device-Id": did },
      body: JSON.stringify({ note, items }),
    }
  );
  return wrap(res, await readBody(res));
}

export async function openPayQR({ storeId, did, code, token }) {
  const res = await apiFetch(
    `/orders/${encodeURIComponent(code)}/pay_qr${qs({ store_id: storeId, t: token })}`,
    { headers: { "X-Device-Id": did } }
  );
  return wrap(res, await readBody(res));
}

export async function requestCashPay({ storeId, did, code, token }) {
  const res = await apiFetch(
    `/orders/${encodeURIComponent(code)}/pay_cash${qs({ store_id: storeId, t: token })}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Device-Id": did },
      body: JSON.stringify({ method: "CASH" }),
    }
  );
  return wrap(res, await readBody(res));
}

export async function ownerGetOrders({ storeId, filter={}, sort={}, page, pageSize } = {}) {
  const q = { store_id: storeId };

  if (filter.orderStatus) q.order_status = filter.orderStatus;
  const ff = filter.fulfillmentStatus || filter.fullfillmentStatus;
  if (ff) q.fulfillment_status = ff;
  if (filter.paymentStatus) q.payment_status = filter.paymentStatus;
  if (filter.orderType) q.order_type = filter.orderType;
  if (filter.orderCode) q.order_code = filter.orderCode;

  if (filter.queueDate) {
    if (typeof filter.queueDate === "string") q.queue_date = filter.queueDate;
    else {
      const start = filter.queueDate.start || "";
      const end = filter.queueDate.end || "";
      if (start && end) q.queue_date = `${start}_${end}`;
      else if (start) q.queue_date = `${start}_${start}`;
    }
  }

  if (typeof page === "number" && page > 0) q.page = page;
  if (typeof pageSize === "number" && pageSize > 0) q.page_size = pageSize;
  if (sort.by) q.sort_by = sort.by;
  if (sort.dir) q.sort_dir = sort.dir;

  const res = await apiFetch(`/owner/orders${qs(q)}`);
  return wrap(res, await readBody(res));
}

export async function ownerGetQueue({ storeId, adminKey }) {
  const res = await apiFetch(`/owner/queue${qs({ store_id: storeId, admin_key: adminKey })}`);
  return wrap(res, await readBody(res));
}

export async function ownerSetReady({ storeId, adminKey, id }) {
  const res = await apiFetch(`/owner/orders/ready${qs({ store_id: storeId, admin_key: adminKey, id })}`, {
    method: "POST",
  });
  return wrap(res, await readBody(res));
}

export async function ownerSetPaid({ storeId, adminKey, id, method }) {
  const res = await apiFetch(
    `/owner/orders/paid${qs({ store_id: storeId, admin_key: adminKey, id, method })}`,
    { method: "POST" }
  );
  return wrap(res, await readBody(res));
}

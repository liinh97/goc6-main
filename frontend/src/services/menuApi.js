import { apiFetch } from "../lib/api.js";
import { qs, readBody, wrap } from "./_http.js";

export async function ownerGetMenu({ storeId, adminKey }) {
  const res = await apiFetch(`/owner/menu${qs({ store_id: storeId, admin_key: adminKey })}`);
  return wrap(res, await readBody(res));
}

export async function ownerToggleMenuItem({ storeId, adminKey, sku, active }) {
  const res = await apiFetch(
    `/owner/menu/toggle${qs({ store_id: storeId, admin_key: adminKey, sku, active: active ? 1 : 0 })}`,
    { method: "POST" }
  );
  return wrap(res, await readBody(res));
}

export async function ownerUpsertMenu({ storeId, adminKey, items }) {
  const res = await apiFetch(`/owner/menu/upsert${qs({ store_id: storeId, admin_key: adminKey })}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  return wrap(res, await readBody(res));
}

export async function ownerDeleteMenuItem({ storeId, adminKey, sku }) {
  const res = await apiFetch(`/owner/menu/delete${qs({ store_id: storeId, admin_key: adminKey })}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sku }),
  });
  return wrap(res, await readBody(res));
}

export async function ownerGetBestSellers({ storeId, adminKey }) {
  const res = await apiFetch(`/owner/best_sellers${qs({ store_id: storeId, admin_key: adminKey })}`);
  return wrap(res, await readBody(res));
}

export async function ownerSaveBestSellers({ storeId, adminKey, skus }) {
  const res = await apiFetch(`/owner/best_sellers${qs({ store_id: storeId, admin_key: adminKey })}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ skus }),
  });
  return wrap(res, await readBody(res));
}

export async function ownerSetBestSellerMode({ storeId, adminKey, mode }) {
  const res = await apiFetch(`/owner/best_seller_mode${qs({ store_id: storeId, admin_key: adminKey })}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode }),
  });
  return wrap(res, await readBody(res));
}



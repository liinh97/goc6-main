import { apiFetch } from "../lib/api.js";
import { qs, readBody, wrap } from "./_http.js";

export async function ownerGetNotis({ storeId, adminKey, unreadOnly = false }) {
  const res = await apiFetch(
    `/owner/notifications${qs({ store_id: storeId, admin_key: adminKey, unread: unreadOnly ? 1 : undefined })}`
  );
  return wrap(res, await readBody(res));
}

export async function ownerMarkRead({ storeId, adminKey, id }) {
  const res = await apiFetch(`/owner/notifications/read${qs({ store_id: storeId, admin_key: adminKey, id })}`, {
    method: "POST",
  });
  return wrap(res, await readBody(res));
}

export async function ownerReadAll({ storeId, adminKey }) {
  const res = await apiFetch(`/owner/notifications/read_all${qs({ store_id: storeId, admin_key: adminKey })}`, {
    method: "POST",
  });
  return wrap(res, await readBody(res));
}

export async function ownerDeleteNotification({ storeId, adminKey, id }) {
  const res = await apiFetch(
    `/owner/notifications/delete?${qs({ store_id: storeId, admin_key: adminKey, id })}`,
    { method: "POST" }
  );
  return wrap(res, await readBody(res));
}

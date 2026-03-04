import { apiBase } from "../lib/api.js";
import { getCache } from "../lib/cache.js";

export function ownerStreamUrl({ storeId }) {
  const cache = getCache();
  const tok = String(cache.owner_token || "").trim();
  return `${apiBase}/owner/stream${qs({ store_id: storeId, auth: tok })}`;
}

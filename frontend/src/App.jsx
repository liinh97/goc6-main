// frontend/src/App.jsx
import React, { useEffect, useMemo } from "react";
import useRoute from "./lib/route.js";
import { getCache, getEffectiveCustomerId } from "./lib/cache.js";

import NotFoundPage from "./pages/NotFoundPage.jsx";
import HomePage from "./pages/HomePage.jsx";
import CustomerPage from "./pages/CustomerPage.jsx";
import CustomerOrdersPage from "./pages/CustomerOrdersPage.jsx";
import CustomerQueuePage from "./pages/CustomerQueuePage.jsx";
import CustomerOrderHistoryPage from "./pages/CustomerOrderHistoryPage.jsx";
import OwnerPage from "./pages/OwnerPage.jsx";
import OwnerMenuPage from "./pages/OwnerMenuPage.jsx";
import OwnerNotificationsPage from "./pages/OwnerNotificationsPage.jsx";
import OwnerBestSellerPage from "./pages/OwnerBestSellerPage.jsx";
import OwnerLogin from "./pages/OwnerLogin.jsx";
import OwnerOrdersListPage from "./pages/OwnerOrdersListPage.jsx";

// ✅ NEW: login page (bạn đang để lowercase)
import LoginPage from "./pages/LoginPage.jsx";

export default function App() {
  const route = useRoute();
  const cache = getCache();
  const token = String(cache.customer_token || "").trim();
  const did = useMemo(() => getEffectiveCustomerId(), []);
  const storeId = Number(cache.store_id || 1);

  const ownerToken = String(cache.owner_token || "").trim();

  useEffect(() => {
    document.body.dataset.page = route.startsWith("/owner") ? "owner" : "customer";
  }, [route]);

  if (route === "/") return <HomePage />;

  // ✅ NEW: customer login
  if (route.startsWith("/login")) return <LoginPage storeId={storeId} />;

  if (route.startsWith("/orders/history")) return <CustomerOrderHistoryPage storeId={storeId} did={did} />;
  if (route.startsWith("/orders")) return <CustomerOrdersPage storeId={storeId} />;
  if (route.startsWith("/queue")) return <CustomerQueuePage storeId={storeId} />;
  if (route.startsWith("/menu")) return <CustomerPage storeId={storeId} />;

  if (route.startsWith("/owner")) {
    if (!ownerToken) return <OwnerLogin />;

    if (route.startsWith("/owner/orders")) return <OwnerOrdersListPage storeId={storeId} />;
    if (route.startsWith("/owner/menu")) return <OwnerMenuPage storeId={storeId} />;
    if (route.startsWith("/owner/best")) return <OwnerBestSellerPage storeId={storeId} />;
    if (route.startsWith("/owner/notifications")) return <OwnerNotificationsPage storeId={storeId} />;

    return <OwnerPage storeId={storeId} />;
  }

  return <NotFoundPage />;
}

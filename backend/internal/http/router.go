package httpx

import (
	"database/sql"
	"net/http"

	"foodcart/internal/http/handlers"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/cors"
	"github.com/redis/go-redis/v9"
)

func NewRouter(db *sql.DB, rdb *redis.Client, hub *handlers.SSEHub, allowOrigins []string) http.Handler {
	r := chi.NewRouter()

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   allowOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-Device-Id", "X-Admin-Key", "X-Auth-Token", "X-Owner-Token", "X-Customer-Token"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	// ✅ auth middleware global: nếu có token -> decode vào ctx, token sai -> 401, không có -> pass
	auth := handlers.AuthHandler{DB: db}
	
	// -------------------------
	// Auth APIs (customer/register/login/re_password)
	// Bạn phải có handlers.AuthHandler tương ứng
	// -------------------------
	r.Post("/login", auth.LoginCustomer)         // role CUSTOMER
	r.Post("/register", auth.RegisterCustomer)   // role CUSTOMER
	r.Post("/re_password", auth.ResetPassword)   // role CUSTOMER
	
	r.Use(auth.Middleware)

	// -------------------------
	// Health
	// -------------------------
	health := handlers.HealthHandler{DB: db, RDB: rdb}
	r.Get("/health/live", health.Live)
	r.Get("/health/ready", health.Ready)

	// -------------------------
	// Public settings
	// -------------------------
	settings := handlers.SettingsHandler{DB: db}
	r.Get("/public/settings", settings.GetPublic)

	// -------------------------
	// Menu + best sellers
	// -------------------------
	menu := handlers.MenuHandler{DB: db, RDB: rdb}
	r.Get("/public/menu", menu.PublicMenu)
	r.Get("/public/best_sellers", menu.PublicBestSellers)

	// -------------------------
	// Public queue + orders list
	// -------------------------
	pub := handlers.PublicHandler{DB: db}
	r.Get("/public/queue", pub.GetQueue)
	r.Get("/public/orders", pub.GetPublicOrders)

	orders := handlers.OrdersHandler{DB: db, RDB: rdb, SSE: hub}

	// -------------------------
	// Customer Order APIs (guest ok)
	// -------------------------
	r.Post("/orders/onsite", orders.CreateOnsite)
	r.Post("/orders/remote", orders.CreateRemote)

	r.Get("/orders", orders.GetOrders)
	r.Get("/orders/{orderCode}", orders.GetByToken)
	r.Put("/orders/{orderCode}", orders.UpdateByToken)
	r.Post("/orders/{orderCode}/cancel", orders.CancelByToken)
	r.Get("/orders/{order_code}/pay_qr", orders.PayQR)
	r.Post("/orders/{orderCode}/pay_cash", orders.PayCash)

	// -------------------------
	// Owner APIs (role-based)
	// -------------------------
	r.Route("/owner", func(or chi.Router) {
	  // login owner/staff
	  or.Post("/login", auth.LoginOwner) // hàm này phải allow OWNER/STAFF tuỳ bạn

	  // protected group
	  or.Group(func(pr chi.Router) {

	    // allow staff + owner vào owner area
	    pr.Use(auth.RequireAnyRole("OWNER", "STAFF"))

	    // SSE (token-based)
	    pr.Get("/stream", hub.Stream())

	    pr.Get("/queue", pub.GetQueue)

	    pr.Get("/orders", orders.ListOwner)
	    pr.Post("/orders/ready", orders.SetReady)
	    pr.Post("/orders/paid", orders.SetPaid)

	    noti := handlers.NotificationsHandler{DB: db}
	    pr.Get("/notifications", noti.List)
	    pr.Post("/notifications/read", noti.MarkRead)
	    pr.Post("/notifications/read_all", noti.MarkReadAll)
	    pr.Post("/notifications/delete", noti.DeleteNotification)

	    pr.Get("/menu", menu.OwnerMenu)
	    pr.Post("/menu/upsert", menu.OwnerUpsertMenu)
	    pr.Post("/menu/toggle", menu.OwnerToggleMenu)

	    // chỉ OWNER làm được
	    pr.Group(func(rr chi.Router) {
	      rr.Use(auth.RequireRole("OWNER"))
	      rr.Post("/menu/delete", menu.OwnerMenuDelete)
	      rr.Post("/best_sellers", menu.OwnerSetBestSellers)
	      rr.Post("/best_seller_mode", menu.OwnerSetBestSellerMode)
	    })

	    pr.Get("/best_sellers", menu.OwnerGetBestSellers)
	  })
	})

	return r
}

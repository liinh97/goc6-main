package main

import (
	"log"
	"net/http"
	"time"

	"github.com/joho/godotenv"

	"foodcart/internal/config"
	"foodcart/internal/db"
	httpx "foodcart/internal/http"
	"foodcart/internal/http/handlers"
	redisx "foodcart/internal/redis"
)

func main() {
	// ưu tiên load backend/.env nếu có, fallback root .env
	_ = godotenv.Load(".env")       // nếu chạy từ root
	_ = godotenv.Load("../.env")    // nếu chạy từ backend/
	_ = godotenv.Load("../../.env") // nếu chạy từ backend/cmd/api/

	cfg := config.Load()

	mysql, err := db.OpenMySQL(cfg.MySQLDSN)
	if err != nil {
		log.Fatalf("mysql connect failed: %v", err)
	}

	rdb, err := redisx.Open(cfg.RedisAddr)
	if err != nil {
		log.Fatalf("redis connect failed: %v", err)
	}

	hub := handlers.NewSSEHub()

	router := httpx.NewRouter(mysql, rdb, hub, cfg.CorsAllowOrigins)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
	}

	log.Printf("api listening on :%s", cfg.Port)
	log.Fatal(srv.ListenAndServe())
}

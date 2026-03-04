package config

import (
	"os"
	"strings"
)

type Config struct {
	Env             string
	Port            string
	MySQLDSN         string
	RedisAddr        string
	CorsAllowOrigins []string
}

func Load() Config {
	origins := strings.Split(getenv("CORS_ALLOW_ORIGINS", "http://localhost:5173"), ",")
	for i := range origins {
		origins[i] = strings.TrimSpace(origins[i])
	}
	return Config{
		Env:             getenv("APP_ENV", "dev"),
		Port:            getenv("BACKEND_PORT", "8080"),
		MySQLDSN:         getenv("MYSQL_DSN", ""),
		RedisAddr:        getenv("REDIS_ADDR", "redis:6379"),
		CorsAllowOrigins: origins,
	}
}

func getenv(k, def string) string {
	v := os.Getenv(k)
	if v == "" {
		return def
	}
	return v
}


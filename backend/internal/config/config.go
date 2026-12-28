package config

import (
	"log"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

type Config struct {
	Port            string
	Env             string
	AllowedOrigins  []string
	MongoURI        string
	MongoDBName     string
	RedisURL        string
	JWTSecret       string
	JWTExpiry       time.Duration
	CookieSecure    bool
	VoterCookieName string
}

func Load() *Config {
	// Load .env if present (safe in production where env vars are injected).
	if err := godotenv.Load(); err != nil {
		log.Println("config: no .env file found, reading from environment")
	}

	env := getEnv("ENV", "development")
	jwtSecret := getEnv("JWT_SECRET", "")
	if jwtSecret == "" {
		if env == "production" {
			log.Fatal("config: JWT_SECRET must be set in production")
		}
		jwtSecret = "dev-only-insecure-secret-change-in-production"
		log.Println("config: WARNING using development fallback JWT_SECRET")
	}

	expiryHours := getEnvInt("JWT_EXPIRY_HOURS", 72)
	originsRaw := getEnv("ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
	var origins []string
	for _, o := range strings.Split(originsRaw, ",") {
		if trimmed := strings.TrimSpace(o); trimmed != "" {
			origins = append(origins, trimmed)
		}
	}

	return &Config{
		Port:            getEnv("PORT", "8080"),
		Env:             env,
		AllowedOrigins:  origins,
		MongoURI:        getEnv("MONGODB_URI", "mongodb://localhost:27017"),
		MongoDBName:     getEnv("MONGODB_DB", "livepulse"),
		RedisURL:        getEnv("REDIS_URL", "redis://localhost:6379/0"),
		JWTSecret:       jwtSecret,
		JWTExpiry:       time.Duration(expiryHours) * time.Hour,
		CookieSecure:    getEnvBool("COOKIE_SECURE", env == "production"),
		VoterCookieName: getEnv("VOTER_COOKIE_NAME", "lp_voter_id"),
	}
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		if i, err := strconv.Atoi(v); err == nil && i > 0 {
			return i
		}
	}
	return fallback
}

func getEnvBool(key string, fallback bool) bool {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		if b, err := strconv.ParseBool(v); err == nil {
			return b
		}
	}
	return fallback
}

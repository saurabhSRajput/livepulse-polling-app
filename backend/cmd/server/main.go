package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/livepulse/backend/internal/config"
	"github.com/livepulse/backend/internal/database"
	"github.com/livepulse/backend/internal/handlers"
	"github.com/livepulse/backend/internal/middleware"
	"github.com/livepulse/backend/internal/realtime"
	"github.com/livepulse/backend/internal/repository"
	"github.com/livepulse/backend/internal/services"
)

func main() {
	cfg := config.Load()
	if cfg.Env == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	mongoMgr, err := database.ConnectMongo(ctx, cfg.MongoURI, cfg.MongoDBName)
	if err != nil {
		log.Fatalf("fatal: %v", err)
	}
	log.Println("connected to MongoDB")

	redisMgr, err := database.ConnectRedis(ctx, cfg.RedisURL)
	if err != nil {
		log.Fatalf("fatal: %v", err)
	}
	log.Println("connected to Redis")

	// Repositories
	userRepo := repository.NewUserRepository(mongoMgr.DB)
	pollRepo := repository.NewPollRepository(mongoMgr.DB)
	redisStore := repository.NewRedisStore(redisMgr.Client)

	// Services
	authService := services.NewAuthService(userRepo, cfg.JWTSecret, cfg.JWTExpiry)
	pollService := services.NewPollService(pollRepo, redisStore)

	// Realtime Hub backed by Redis Pub/Sub
	hub := realtime.NewHub(redisStore)

	// Handlers
	healthHandler := handlers.NewHealthHandler(mongoMgr, redisMgr)
	authHandler := handlers.NewAuthHandler(authService)
	pollHandler := handlers.NewPollHandler(pollService, cfg)
	wsHandler := handlers.NewWSHandler(hub, pollService, cfg.AllowedOrigins)

	// Router
	router := gin.New()
	router.Use(gin.Logger(), gin.Recovery())
	router.Use(middleware.CORS(cfg.AllowedOrigins))
	router.Use(middleware.RateLimiter(120))

	api := router.Group("/api")
	{
		api.GET("/health", healthHandler.Check)

		auth := api.Group("/auth")
		{
			auth.POST("/register", authHandler.Register)
			auth.POST("/login", authHandler.Login)
			auth.GET("/me", middleware.AuthRequired(authService), authHandler.Me)
		}

		// Public poll viewing, voting, and live WebSocket stream
		api.GET("/polls/:id", pollHandler.GetPoll)
		api.POST("/polls/:id/vote", pollHandler.Vote)
		api.GET("/polls/:id/live", wsHandler.StreamPoll)

		// Protected poll creation & management
		protected := api.Group("")
		protected.Use(middleware.AuthRequired(authService))
		{
			protected.POST("/polls", pollHandler.CreatePoll)
			protected.GET("/my-polls", pollHandler.GetMyPolls)
			protected.PATCH("/polls/:id/status", pollHandler.UpdateStatus)
			protected.DELETE("/polls/:id", pollHandler.DeletePoll)
		}
	}

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("LivePulse API listening on :%s (%s)", cfg.Port, cfg.Env)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server error: %v", err)
		}
	}()

	// Graceful shutdown on SIGINT / SIGTERM
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit
	log.Println("shutting down gracefully...")

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutdownCancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("http shutdown error: %v", err)
	}
	if err := mongoMgr.Close(shutdownCtx); err != nil {
		log.Printf("mongo close error: %v", err)
	}
	if err := redisMgr.Close(); err != nil {
		log.Printf("redis close error: %v", err)
	}
	log.Println("shutdown complete")
}

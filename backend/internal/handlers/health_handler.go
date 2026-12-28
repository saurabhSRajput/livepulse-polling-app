package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/livepulse/backend/internal/database"
)

type HealthHandler struct {
	mongo *database.MongoManager
	redis *database.RedisManager
}

func NewHealthHandler(mongo *database.MongoManager, redis *database.RedisManager) *HealthHandler {
	return &HealthHandler{mongo: mongo, redis: redis}
}

func (h *HealthHandler) Check(c *gin.Context) {
	mongoStatus := "up"
	redisStatus := "up"
	statusCode := http.StatusOK

	if err := h.mongo.Ping(c.Request.Context()); err != nil {
		mongoStatus = "down"
		statusCode = http.StatusServiceUnavailable
	}
	if err := h.redis.Ping(c.Request.Context()); err != nil {
		redisStatus = "down"
		statusCode = http.StatusServiceUnavailable
	}

	overall := "ok"
	if statusCode != http.StatusOK {
		overall = "degraded"
	}

	c.JSON(statusCode, gin.H{
		"status": overall,
		"mongo":  mongoStatus,
		"redis":  redisStatus,
	})
}

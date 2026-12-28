package middleware

import (
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

type visitorBucket struct {
	tokens     float64
	lastRefill time.Time
}

// RateLimiter implements a lightweight per-IP token bucket limiter.
func RateLimiter(requestsPerMinute int) gin.HandlerFunc {
	var mu sync.Mutex
	buckets := make(map[string]*visitorBucket)
	capacity := float64(requestsPerMinute)
	refillRate := capacity / 60.0

	// Periodically purge stale entries to prevent unbounded memory growth.
	go func() {
		ticker := time.NewTicker(5 * time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			mu.Lock()
			cutoff := time.Now().Add(-10 * time.Minute)
			for ip, b := range buckets {
				if b.lastRefill.Before(cutoff) {
					delete(buckets, ip)
				}
			}
			mu.Unlock()
		}
	}()

	return func(c *gin.Context) {
		ip := c.ClientIP()
		now := time.Now()

		mu.Lock()
		b, exists := buckets[ip]
		if !exists {
			b = &visitorBucket{tokens: capacity, lastRefill: now}
			buckets[ip] = b
		} else {
			elapsed := now.Sub(b.lastRefill).Seconds()
			b.tokens += elapsed * refillRate
			if b.tokens > capacity {
				b.tokens = capacity
			}
			b.lastRefill = now
		}

		if b.tokens < 1 {
			mu.Unlock()
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{"error": "Too many requests. Please slow down."})
			return
		}
		b.tokens -= 1
		mu.Unlock()

		c.Next()
	}
}

package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
	"github.com/livepulse/backend/internal/models"
	"github.com/livepulse/backend/internal/realtime"
	"github.com/livepulse/backend/internal/services"
)

type WSHandler struct {
	hub            *realtime.Hub
	polls          *services.PollService
	allowedOrigins map[string]bool
	allowAll       bool
}

func NewWSHandler(hub *realtime.Hub, polls *services.PollService, allowedOrigins []string) *WSHandler {
	allowed := make(map[string]bool, len(allowedOrigins))
	allowAll := false
	for _, o := range allowedOrigins {
		if o == "*" {
			allowAll = true
		} else {
			allowed[o] = true
		}
	}
	return &WSHandler{
		hub:            hub,
		polls:          polls,
		allowedOrigins: allowed,
		allowAll:       allowAll,
	}
}

func (h *WSHandler) StreamPoll(c *gin.Context) {
	idOrSlug := c.Param("id")
	detail, err := h.polls.GetPollDetail(c.Request.Context(), idOrSlug, "")
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "Poll not found"})
		return
	}
	canonicalID := detail.Poll.ID.Hex()

	upgrader := websocket.Upgrader{
		ReadBufferSize:  1024,
		WriteBufferSize: 1024,
		CheckOrigin: func(r *http.Request) bool {
			origin := r.Header.Get("Origin")
			if origin == "" || h.allowAll {
				return true
			}
			return h.allowedOrigins[origin]
		},
	}

	conn, err := upgrader.Upgrade(c.Writer, c.Request, nil)
	if err != nil {
		return
	}

	client := h.hub.Register(canonicalID, conn)

	// Send immediate snapshot so the client is synchronized with zero lag.
	total := detail.Poll.TotalVotes
	isOpen := detail.Poll.IsOpen
	h.hub.SendJSON(client, models.RealtimeEvent{
		Type:       "vote_update",
		PollID:     canonicalID,
		Options:    detail.Poll.Options,
		TotalVotes: &total,
		IsOpen:     &isOpen,
		Timestamp:  time.Now().UTC(),
	})

	go client.WritePump()
	go client.ReadPump()
}

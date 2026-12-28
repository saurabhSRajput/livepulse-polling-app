package realtime

import (
	"context"
	"encoding/json"
	"log"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/livepulse/backend/internal/models"
	"github.com/livepulse/backend/internal/repository"
	"github.com/redis/go-redis/v9"
)

const (
	writeWait  = 10 * time.Second
	pongWait   = 60 * time.Second
	pingPeriod = 30 * time.Second
)

type Client struct {
	id     string
	pollID string
	conn   *websocket.Conn
	send   chan []byte
	hub    *Hub
}

type pollRoom struct {
	clients map[*Client]struct{}
	pubsub  *redis.PubSub
	cancel  context.CancelFunc
}

// Hub manages WebSocket clients per poll and bridges them to Redis Pub/Sub
// so live updates propagate across multiple backend instances.
type Hub struct {
	mu    sync.RWMutex
	rooms map[string]*pollRoom
	redis *repository.RedisStore
}

func NewHub(redisStore *repository.RedisStore) *Hub {
	return &Hub{
		rooms: make(map[string]*pollRoom),
		redis: redisStore,
	}
}

func (h *Hub) Register(pollID string, conn *websocket.Conn) *Client {
	client := &Client{
		id:     uuid.NewString(),
		pollID: pollID,
		conn:   conn,
		send:   make(chan []byte, 64),
		hub:    h,
	}

	h.mu.Lock()
	room, exists := h.rooms[pollID]
	if !exists {
		ctx, cancel := context.WithCancel(context.Background())
		pubsub := h.redis.Subscribe(ctx, pollID)
		room = &pollRoom{
			clients: make(map[*Client]struct{}),
			pubsub:  pubsub,
			cancel:  cancel,
		}
		h.rooms[pollID] = room
		go h.listenRedis(ctx, pollID, pubsub)
	}
	room.clients[client] = struct{}{}
	h.mu.Unlock()

	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		count, err := h.redis.AddViewer(ctx, pollID, client.id)
		if err != nil {
			log.Printf("hub: failed to add viewer to redis: %v", err)
			return
		}
		_ = h.redis.PublishEvent(ctx, models.RealtimeEvent{
			Type:          "viewer_count",
			PollID:        pollID,
			ActiveViewers: &count,
			Timestamp:     time.Now().UTC(),
		})
	}()

	return client
}

func (h *Hub) Unregister(client *Client) {
	h.mu.Lock()
	room, exists := h.rooms[client.pollID]
	if exists {
		if _, ok := room.clients[client]; ok {
			delete(room.clients, client)
			close(client.send)
		}
		if len(room.clients) == 0 {
			room.cancel()
			_ = room.pubsub.Close()
			delete(h.rooms, client.pollID)
		}
	}
	h.mu.Unlock()

	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		count, err := h.redis.RemoveViewer(ctx, client.pollID, client.id)
		if err != nil {
			log.Printf("hub: failed to remove viewer from redis: %v", err)
			return
		}
		_ = h.redis.PublishEvent(ctx, models.RealtimeEvent{
			Type:          "viewer_count",
			PollID:        client.pollID,
			ActiveViewers: &count,
			Timestamp:     time.Now().UTC(),
		})
	}()
}

func (h *Hub) listenRedis(ctx context.Context, pollID string, pubsub *redis.PubSub) {
	ch := pubsub.Channel()
	for {
		select {
		case <-ctx.Done():
			return
		case msg, ok := <-ch:
			if !ok {
				return
			}
			h.broadcastLocal(pollID, []byte(msg.Payload))
		}
	}
}

func (h *Hub) broadcastLocal(pollID string, payload []byte) {
	h.mu.RLock()
	room, exists := h.rooms[pollID]
	if !exists {
		h.mu.RUnlock()
		return
	}
	targets := make([]*Client, 0, len(room.clients))
	for c := range room.clients {
		targets = append(targets, c)
	}
	h.mu.RUnlock()

	for _, c := range targets {
		select {
		case c.send <- payload:
		default:
			// Slow consumer: drop gracefully to avoid blocking other viewers.
			go h.Unregister(c)
		}
	}
}

func (h *Hub) SendJSON(client *Client, event models.RealtimeEvent) {
	data, err := json.Marshal(event)
	if err != nil {
		return
	}
	select {
	case client.send <- data:
	default:
	}
}

func (c *Client) ReadPump() {
	defer func() {
		c.hub.Unregister(c)
		_ = c.conn.Close()
	}()

	c.conn.SetReadLimit(1024)
	_ = c.conn.SetReadDeadline(time.Now().Add(pongWait))
	c.conn.SetPongHandler(func(string) error {
		_ = c.conn.SetReadDeadline(time.Now().Add(pongWait))
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		c.hub.redis.RefreshViewerTTL(ctx, c.pollID)
		return nil
	})

	for {
		if _, _, err := c.conn.ReadMessage(); err != nil {
			break
		}
	}
}

func (c *Client) WritePump() {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		_ = c.conn.Close()
	}()

	for {
		select {
		case message, ok := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, message); err != nil {
				return
			}
		case <-ticker.C:
			_ = c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

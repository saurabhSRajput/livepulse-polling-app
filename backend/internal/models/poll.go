package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type PollOption struct {
	ID    string `bson:"id" json:"id"`
	Text  string `bson:"text" json:"text"`
	Votes int64  `bson:"votes" json:"votes"`
}

type Poll struct {
	ID          primitive.ObjectID `bson:"_id,omitempty" json:"id"`
	Slug        string             `bson:"slug,omitempty" json:"slug,omitempty"`
	CreatorID   primitive.ObjectID `bson:"creator_id" json:"creatorId"`
	Title       string             `bson:"title" json:"title"`
	Description string             `bson:"description,omitempty" json:"description,omitempty"`
	Options     []PollOption       `bson:"options" json:"options"`
	TotalVotes  int64              `bson:"total_votes" json:"totalVotes"`
	IsOpen      bool               `bson:"is_open" json:"isOpen"`
	ExpiresAt   *time.Time         `bson:"expires_at,omitempty" json:"expiresAt,omitempty"`
	CreatedAt   time.Time          `bson:"created_at" json:"createdAt"`
	UpdatedAt   time.Time          `bson:"updated_at" json:"updatedAt"`
}

func (p *Poll) IsExpired() bool {
	return p.ExpiresAt != nil && time.Now().UTC().After(p.ExpiresAt.UTC())
}

type CreatePollRequest struct {
	Title       string     `json:"title" binding:"required"`
	Description string     `json:"description"`
	Options     []string   `json:"options" binding:"required"`
	ExpiresAt   *time.Time `json:"expiresAt"`
}

type VoteRequest struct {
	OptionID string `json:"optionId" binding:"required"`
}

type UpdatePollStatusRequest struct {
	IsOpen *bool `json:"isOpen" binding:"required"`
}

type PollDetailResponse struct {
	Poll          Poll   `json:"poll"`
	HasVoted      bool   `json:"hasVoted"`
	ActiveViewers int64  `json:"activeViewers"`
	IsExpired     bool   `json:"isExpired"`
}

// RealtimeEvent represents messages published on Redis Pub/Sub and pushed over WebSocket.
type RealtimeEvent struct {
	Type          string       `json:"type"`
	PollID        string       `json:"pollId"`
	Options       []PollOption `json:"options,omitempty"`
	TotalVotes    *int64       `json:"totalVotes,omitempty"`
	ActiveViewers *int64       `json:"activeViewers,omitempty"`
	IsOpen        *bool        `json:"isOpen,omitempty"`
	Timestamp     time.Time    `json:"timestamp"`
}

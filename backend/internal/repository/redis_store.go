package repository

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"time"

	"github.com/livepulse/backend/internal/models"
	"github.com/redis/go-redis/v9"
)

const (
	votesTTL   = 7 * 24 * time.Hour
	votersTTL  = 30 * 24 * time.Hour
	viewersTTL = 2 * time.Minute
)

type RedisStore struct {
	client *redis.Client
}

func NewRedisStore(client *redis.Client) *RedisStore {
	return &RedisStore{client: client}
}

func votesKey(pollID string) string   { return "poll:" + pollID + ":votes" }
func votersKey(pollID string) string  { return "poll:" + pollID + ":voters" }
func viewersKey(pollID string) string { return "poll:" + pollID + ":viewers" }
func ChannelName(pollID string) string { return "poll:" + pollID + ":channel" }

// InitPollVotes seeds Redis hash counters for a newly created poll.
func (s *RedisStore) InitPollVotes(ctx context.Context, poll *models.Poll) error {
	key := votesKey(poll.ID.Hex())
	fields := make(map[string]any, len(poll.Options))
	for _, opt := range poll.Options {
		fields[opt.ID] = opt.Votes
	}
	pipe := s.client.Pipeline()
	pipe.HSet(ctx, key, fields)
	pipe.Expire(ctx, key, votesTTL)
	_, err := pipe.Exec(ctx)
	return err
}

// GetPollVotes returns live vote counts from Redis, warming the hash from MongoDB if absent.
func (s *RedisStore) GetPollVotes(ctx context.Context, poll *models.Poll) (map[string]int64, error) {
	key := votesKey(poll.ID.Hex())
	raw, err := s.client.HGetAll(ctx, key).Result()
	if err != nil {
		return nil, fmt.Errorf("redis hgetall: %w", err)
	}

	if len(raw) == 0 {
		// Cache miss: warm Redis from MongoDB source of truth.
		if err := s.InitPollVotes(ctx, poll); err != nil {
			return nil, fmt.Errorf("redis warm cache: %w", err)
		}
		counts := make(map[string]int64, len(poll.Options))
		for _, opt := range poll.Options {
			counts[opt.ID] = opt.Votes
		}
		return counts, nil
	}

	counts := make(map[string]int64, len(raw))
	for k, v := range raw {
		parsed, err := strconv.ParseInt(v, 10, 64)
		if err != nil {
			continue
		}
		counts[k] = parsed
	}
	return counts, nil
}

// TryMarkVoter atomically adds a voter fingerprint to poll:{id}:voters.
// Returns true if this is a new voter, false if they already voted.
func (s *RedisStore) TryMarkVoter(ctx context.Context, pollID, fingerprint string) (bool, error) {
	key := votersKey(pollID)
	added, err := s.client.SAdd(ctx, key, fingerprint).Result()
	if err != nil {
		return false, fmt.Errorf("redis sadd voter: %w", err)
	}
	if added > 0 {
		_ = s.client.Expire(ctx, key, votersTTL).Err()
	}
	return added == 1, nil
}

func (s *RedisStore) UnmarkVoter(ctx context.Context, pollID, fingerprint string) error {
	return s.client.SRem(ctx, votersKey(pollID), fingerprint).Err()
}

func (s *RedisStore) HasVoted(ctx context.Context, pollID, fingerprint string) (bool, error) {
	return s.client.SIsMember(ctx, votersKey(pollID), fingerprint).Result()
}

// IncrementVote atomically increments an option counter in Redis and returns the new count.
func (s *RedisStore) IncrementVote(ctx context.Context, pollID, optionID string) (int64, error) {
	key := votesKey(pollID)
	newVal, err := s.client.HIncrBy(ctx, key, optionID, 1).Result()
	if err != nil {
		return 0, fmt.Errorf("redis hincrby: %w", err)
	}
	_ = s.client.Expire(ctx, key, votesTTL).Err()
	return newVal, nil
}

// DecrementVote compensates on rollback if MongoDB persistence fails.
func (s *RedisStore) DecrementVote(ctx context.Context, pollID, optionID string) error {
	return s.client.HIncrBy(ctx, votesKey(pollID), optionID, -1).Err()
}

func (s *RedisStore) AddViewer(ctx context.Context, pollID, connID string) (int64, error) {
	key := viewersKey(pollID)
	pipe := s.client.Pipeline()
	pipe.SAdd(ctx, key, connID)
	pipe.Expire(ctx, key, viewersTTL)
	scard := pipe.SCard(ctx, key)
	if _, err := pipe.Exec(ctx); err != nil {
		return 0, fmt.Errorf("redis add viewer: %w", err)
	}
	return scard.Val(), nil
}

func (s *RedisStore) RemoveViewer(ctx context.Context, pollID, connID string) (int64, error) {
	key := viewersKey(pollID)
	pipe := s.client.Pipeline()
	pipe.SRem(ctx, key, connID)
	scard := pipe.SCard(ctx, key)
	if _, err := pipe.Exec(ctx); err != nil {
		return 0, fmt.Errorf("redis remove viewer: %w", err)
	}
	return scard.Val(), nil
}

func (s *RedisStore) RefreshViewerTTL(ctx context.Context, pollID string) {
	_ = s.client.Expire(ctx, viewersKey(pollID), viewersTTL).Err()
}

func (s *RedisStore) GetActiveViewers(ctx context.Context, pollID string) (int64, error) {
	count, err := s.client.SCard(ctx, viewersKey(pollID)).Result()
	if err != nil {
		return 0, fmt.Errorf("redis scard viewers: %w", err)
	}
	return count, nil
}

func (s *RedisStore) PublishEvent(ctx context.Context, event models.RealtimeEvent) error {
	payload, err := json.Marshal(event)
	if err != nil {
		return fmt.Errorf("marshal realtime event: %w", err)
	}
	return s.client.Publish(ctx, ChannelName(event.PollID), payload).Err()
}

func (s *RedisStore) Subscribe(ctx context.Context, pollID string) *redis.PubSub {
	return s.client.Subscribe(ctx, ChannelName(pollID))
}

func (s *RedisStore) DeletePollKeys(ctx context.Context, pollID string) error {
	return s.client.Del(ctx, votesKey(pollID), votersKey(pollID), viewersKey(pollID)).Err()
}

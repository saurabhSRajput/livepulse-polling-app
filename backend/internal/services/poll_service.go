package services

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/livepulse/backend/internal/models"
	"github.com/livepulse/backend/internal/repository"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

var (
	ErrPollClosed    = errors.New("poll is closed")
	ErrPollExpired   = errors.New("poll has expired")
	ErrInvalidOption = errors.New("invalid option selected")
	ErrAlreadyVoted  = errors.New("you have already voted on this poll")
)

type PollService struct {
	polls *repository.PollRepository
	redis *repository.RedisStore
}

func NewPollService(polls *repository.PollRepository, redis *repository.RedisStore) *PollService {
	return &PollService{polls: polls, redis: redis}
}

func ValidateCreatePollRequest(req models.CreatePollRequest) (string, string, []string, *time.Time, error) {
	title := strings.TrimSpace(req.Title)
	if len(title) < 3 || len(title) > 180 {
		return "", "", nil, nil, ValidationError{Message: "Poll question must be between 3 and 180 characters"}
	}

	desc := strings.TrimSpace(req.Description)
	if len(desc) > 500 {
		return "", "", nil, nil, ValidationError{Message: "Description must be 500 characters or fewer"}
	}

	if len(req.Options) < 2 || len(req.Options) > 10 {
		return "", "", nil, nil, ValidationError{Message: "A poll must have between 2 and 10 options"}
	}

	seen := make(map[string]struct{}, len(req.Options))
	cleaned := make([]string, 0, len(req.Options))
	for _, raw := range req.Options {
		opt := strings.TrimSpace(raw)
		if len(opt) == 0 || len(opt) > 100 {
			return "", "", nil, nil, ValidationError{Message: "Each option must be between 1 and 100 characters"}
		}
		lower := strings.ToLower(opt)
		if _, exists := seen[lower]; exists {
			return "", "", nil, nil, ValidationError{Message: "Poll options must be unique"}
		}
		seen[lower] = struct{}{}
		cleaned = append(cleaned, opt)
	}

	var expiresAt *time.Time
	if req.ExpiresAt != nil {
		utc := req.ExpiresAt.UTC()
		if !utc.After(time.Now().UTC().Add(30 * time.Second)) {
			return "", "", nil, nil, ValidationError{Message: "Expiry time must be in the future"}
		}
		expiresAt = &utc
	}

	return title, desc, cleaned, expiresAt, nil
}

var nonAlnumRegex = regexp.MustCompile(`[^a-z0-9]+`)

// GenerateSlug turns a poll title into a clean, URL-safe, unique slug (e.g. "best-backend-language-a8f2").
func GenerateSlug(title string) string {
	base := strings.ToLower(strings.TrimSpace(title))
	base = nonAlnumRegex.ReplaceAllString(base, "-")
	base = strings.Trim(base, "-")
	if len(base) > 48 {
		base = strings.TrimRight(base[:48], "-")
	}
	if base == "" {
		base = "poll"
	}
	suffix := strings.ReplaceAll(uuid.NewString(), "-", "")[:4]
	return fmt.Sprintf("%s-%s", base, suffix)
}

func VoterFingerprint(voterToken, clientIP string) string {
	sum := sha256.Sum256([]byte(voterToken + ":" + clientIP))
	return hex.EncodeToString(sum[:])
}

func (s *PollService) CreatePoll(ctx context.Context, creatorIDHex string, req models.CreatePollRequest) (*models.Poll, error) {
	creatorID, err := primitive.ObjectIDFromHex(creatorIDHex)
	if err != nil {
		return nil, ErrInvalidToken
	}

	title, desc, cleanedOptions, expiresAt, err := ValidateCreatePollRequest(req)
	if err != nil {
		return nil, err
	}

	options := make([]models.PollOption, len(cleanedOptions))
	for i, text := range cleanedOptions {
		options[i] = models.PollOption{
			ID:    fmt.Sprintf("opt_%d_%s", i+1, uuid.NewString()[:8]),
			Text:  text,
			Votes: 0,
		}
	}

	now := time.Now().UTC()
	poll := &models.Poll{
		Slug:        GenerateSlug(title),
		CreatorID:   creatorID,
		Title:       title,
		Description: desc,
		Options:     options,
		TotalVotes:  0,
		IsOpen:      true,
		ExpiresAt:   expiresAt,
		CreatedAt:   now,
		UpdatedAt:   now,
	}

	if err := s.polls.Create(ctx, poll); err != nil {
		return nil, err
	}

	// Seed Redis hash immediately so the first vote hits a warm cache.
	if err := s.redis.InitPollVotes(ctx, poll); err != nil {
		log.Printf("poll_service: failed to seed redis votes for poll %s: %v", poll.ID.Hex(), err)
	}

	return poll, nil
}

func (s *PollService) GetPollDetail(ctx context.Context, idOrSlug, fingerprint string) (*models.PollDetailResponse, error) {
	idOrSlug = strings.TrimSpace(idOrSlug)
	if idOrSlug == "" || len(idOrSlug) > 80 {
		return nil, ValidationError{Message: "Invalid poll ID or slug"}
	}

	poll, err := s.polls.FindByIDOrSlug(ctx, idOrSlug)
	if err != nil {
		return nil, err
	}

	s.syncPollCountsFromRedis(ctx, poll)

	hasVoted := false
	if fingerprint != "" {
		if voted, err := s.redis.HasVoted(ctx, poll.ID.Hex(), fingerprint); err == nil {
			hasVoted = voted
		}
	}

	viewers, err := s.redis.GetActiveViewers(ctx, poll.ID.Hex())
	if err != nil {
		viewers = 0
	}

	return &models.PollDetailResponse{
		Poll:          *poll,
		HasVoted:      hasVoted,
		ActiveViewers: viewers,
		IsExpired:     poll.IsExpired(),
	}, nil
}

func (s *PollService) GetCreatorPolls(ctx context.Context, creatorIDHex string) ([]models.Poll, error) {
	creatorID, err := primitive.ObjectIDFromHex(creatorIDHex)
	if err != nil {
		return nil, ErrInvalidToken
	}

	polls, err := s.polls.FindByCreator(ctx, creatorID)
	if err != nil {
		return nil, err
	}

	for i := range polls {
		s.syncPollCountsFromRedis(ctx, &polls[i])
	}
	return polls, nil
}

func (s *PollService) CastVote(ctx context.Context, idOrSlug, optionID, fingerprint string) (*models.Poll, error) {
	idOrSlug = strings.TrimSpace(idOrSlug)
	if idOrSlug == "" || len(idOrSlug) > 80 {
		return nil, ValidationError{Message: "Invalid poll ID or slug"}
	}

	optionID = strings.TrimSpace(optionID)
	if optionID == "" {
		return nil, ValidationError{Message: "optionId is required"}
	}

	poll, err := s.polls.FindByIDOrSlug(ctx, idOrSlug)
	if err != nil {
		return nil, err
	}
	oid := poll.ID

	if !poll.IsOpen {
		return nil, ErrPollClosed
	}
	if poll.IsExpired() {
		return nil, ErrPollExpired
	}

	optionValid := false
	for _, opt := range poll.Options {
		if opt.ID == optionID {
			optionValid = true
			break
		}
	}
	if !optionValid {
		return nil, ErrInvalidOption
	}

	pollID := poll.ID.Hex()

	// Ensure Redis vote hash is warm before atomic increment.
	if _, err := s.redis.GetPollVotes(ctx, poll); err != nil {
		return nil, err
	}

	// Atomic duplicate-vote guard in Redis Set.
	isNewVoter, err := s.redis.TryMarkVoter(ctx, pollID, fingerprint)
	if err != nil {
		return nil, err
	}
	if !isNewVoter {
		return nil, ErrAlreadyVoted
	}

	// Atomic increment in Redis.
	if _, err := s.redis.IncrementVote(ctx, pollID, optionID); err != nil {
		_ = s.redis.UnmarkVoter(ctx, pollID, fingerprint)
		return nil, err
	}

	// Persist durably in MongoDB; rollback Redis if persistence fails.
	if err := s.polls.IncrementVote(ctx, oid, optionID); err != nil {
		_ = s.redis.DecrementVote(ctx, pollID, optionID)
		_ = s.redis.UnmarkVoter(ctx, pollID, fingerprint)
		return nil, err
	}

	s.syncPollCountsFromRedis(ctx, poll)

	total := poll.TotalVotes
	event := models.RealtimeEvent{
		Type:       "vote_update",
		PollID:     pollID,
		Options:    poll.Options,
		TotalVotes: &total,
		Timestamp:  time.Now().UTC(),
	}
	if err := s.redis.PublishEvent(ctx, event); err != nil {
		log.Printf("poll_service: failed to publish vote_update for %s: %v", pollID, err)
	}

	return poll, nil
}

func (s *PollService) UpdateStatus(ctx context.Context, idOrSlug, creatorIDHex string, isOpen bool) (*models.Poll, error) {
	existing, err := s.polls.FindByIDOrSlug(ctx, strings.TrimSpace(idOrSlug))
	if err != nil {
		return nil, err
	}
	creatorID, err := primitive.ObjectIDFromHex(creatorIDHex)
	if err != nil {
		return nil, ErrInvalidToken
	}

	poll, err := s.polls.UpdateStatus(ctx, existing.ID, creatorID, isOpen)
	if err != nil {
		return nil, err
	}

	s.syncPollCountsFromRedis(ctx, poll)

	event := models.RealtimeEvent{
		Type:      "poll_status",
		PollID:    poll.ID.Hex(),
		IsOpen:    &isOpen,
		Timestamp: time.Now().UTC(),
	}
	if err := s.redis.PublishEvent(ctx, event); err != nil {
		log.Printf("poll_service: failed to publish poll_status for %s: %v", poll.ID.Hex(), err)
	}

	return poll, nil
}

func (s *PollService) DeletePoll(ctx context.Context, idOrSlug, creatorIDHex string) error {
	existing, err := s.polls.FindByIDOrSlug(ctx, strings.TrimSpace(idOrSlug))
	if err != nil {
		return err
	}
	pollIDHex := existing.ID.Hex()
	creatorID, err := primitive.ObjectIDFromHex(creatorIDHex)
	if err != nil {
		return ErrInvalidToken
	}

	if err := s.polls.Delete(ctx, existing.ID, creatorID); err != nil {
		return err
	}

	_ = s.redis.PublishEvent(ctx, models.RealtimeEvent{
		Type:      "poll_deleted",
		PollID:    pollIDHex,
		Timestamp: time.Now().UTC(),
	})
	_ = s.redis.DeletePollKeys(ctx, pollIDHex)
	return nil
}

func (s *PollService) syncPollCountsFromRedis(ctx context.Context, poll *models.Poll) {
	counts, err := s.redis.GetPollVotes(ctx, poll)
	if err != nil {
		log.Printf("poll_service: redis sync fallback to mongo for poll %s: %v", poll.ID.Hex(), err)
		return
	}

	var total int64
	for i := range poll.Options {
		if c, ok := counts[poll.Options[i].ID]; ok {
			poll.Options[i].Votes = c
		}
		total += poll.Options[i].Votes
	}
	poll.TotalVotes = total
}

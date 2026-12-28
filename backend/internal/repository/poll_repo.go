package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/livepulse/backend/internal/models"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

var (
	ErrPollNotFound = errors.New("poll not found")
	ErrForbidden    = errors.New("forbidden")
)

type PollRepository struct {
	col *mongo.Collection
}

func NewPollRepository(db *mongo.Database) *PollRepository {
	return &PollRepository{col: db.Collection("polls")}
}

func (r *PollRepository) Create(ctx context.Context, poll *models.Poll) error {
	res, err := r.col.InsertOne(ctx, poll)
	if err != nil {
		return fmt.Errorf("insert poll: %w", err)
	}
	if oid, ok := res.InsertedID.(primitive.ObjectID); ok {
		poll.ID = oid
	}
	return nil
}

func (r *PollRepository) FindByID(ctx context.Context, id primitive.ObjectID) (*models.Poll, error) {
	var poll models.Poll
	err := r.col.FindOne(ctx, bson.M{"_id": id}).Decode(&poll)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, ErrPollNotFound
		}
		return nil, fmt.Errorf("find poll: %w", err)
	}
	return &poll, nil
}

// FindByIDOrSlug resolves a poll either by its MongoDB ObjectID hex or its human-readable slug.
func (r *PollRepository) FindByIDOrSlug(ctx context.Context, idOrSlug string) (*models.Poll, error) {
	if oid, err := primitive.ObjectIDFromHex(idOrSlug); err == nil {
		return r.FindByID(ctx, oid)
	}

	var poll models.Poll
	err := r.col.FindOne(ctx, bson.M{"slug": idOrSlug}).Decode(&poll)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, ErrPollNotFound
		}
		return nil, fmt.Errorf("find poll by slug: %w", err)
	}
	return &poll, nil
}

func (r *PollRepository) FindByCreator(ctx context.Context, creatorID primitive.ObjectID) ([]models.Poll, error) {
	opts := options.Find().SetSort(bson.D{{Key: "created_at", Value: -1}})
	cursor, err := r.col.Find(ctx, bson.M{"creator_id": creatorID}, opts)
	if err != nil {
		return nil, fmt.Errorf("find creator polls: %w", err)
	}
	defer cursor.Close(ctx)

	polls := make([]models.Poll, 0)
	if err := cursor.All(ctx, &polls); err != nil {
		return nil, fmt.Errorf("decode creator polls: %w", err)
	}
	return polls, nil
}

// IncrementVote atomically increments both the matched option's vote count and total_votes.
func (r *PollRepository) IncrementVote(ctx context.Context, pollID primitive.ObjectID, optionID string) error {
	filter := bson.M{
		"_id":        pollID,
		"options.id": optionID,
	}
	update := bson.M{
		"$inc": bson.M{
			"options.$.votes": 1,
			"total_votes":     1,
		},
		"$set": bson.M{
			"updated_at": time.Now().UTC(),
		},
	}
	res, err := r.col.UpdateOne(ctx, filter, update)
	if err != nil {
		return fmt.Errorf("increment vote: %w", err)
	}
	if res.MatchedCount == 0 {
		return ErrPollNotFound
	}
	return nil
}

func (r *PollRepository) UpdateStatus(ctx context.Context, pollID, creatorID primitive.ObjectID, isOpen bool) (*models.Poll, error) {
	existing, err := r.FindByID(ctx, pollID)
	if err != nil {
		return nil, err
	}
	if existing.CreatorID != creatorID {
		return nil, ErrForbidden
	}

	now := time.Now().UTC()
	_, err = r.col.UpdateOne(
		ctx,
		bson.M{"_id": pollID, "creator_id": creatorID},
		bson.M{"$set": bson.M{"is_open": isOpen, "updated_at": now}},
	)
	if err != nil {
		return nil, fmt.Errorf("update poll status: %w", err)
	}
	existing.IsOpen = isOpen
	existing.UpdatedAt = now
	return existing, nil
}

func (r *PollRepository) Delete(ctx context.Context, pollID, creatorID primitive.ObjectID) error {
	existing, err := r.FindByID(ctx, pollID)
	if err != nil {
		return err
	}
	if existing.CreatorID != creatorID {
		return ErrForbidden
	}
	res, err := r.col.DeleteOne(ctx, bson.M{"_id": pollID, "creator_id": creatorID})
	if err != nil {
		return fmt.Errorf("delete poll: %w", err)
	}
	if res.DeletedCount == 0 {
		return ErrPollNotFound
	}
	return nil
}

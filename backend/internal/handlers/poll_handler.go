package handlers

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/livepulse/backend/internal/config"
	"github.com/livepulse/backend/internal/middleware"
	"github.com/livepulse/backend/internal/models"
	"github.com/livepulse/backend/internal/repository"
	"github.com/livepulse/backend/internal/services"
)

type PollHandler struct {
	polls *services.PollService
	cfg   *config.Config
}

func NewPollHandler(polls *services.PollService, cfg *config.Config) *PollHandler {
	return &PollHandler{polls: polls, cfg: cfg}
}

func (h *PollHandler) CreatePoll(c *gin.Context) {
	var req models.CreatePollRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Title and at least 2 options are required"})
		return
	}

	creatorID := c.GetString(middleware.ContextUserIDKey)
	poll, err := h.polls.CreatePoll(c.Request.Context(), creatorID, req)
	if err != nil {
		var valErr services.ValidationError
		if errors.As(err, &valErr) {
			c.JSON(http.StatusBadRequest, gin.H{"error": valErr.Message})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create poll"})
		return
	}

	c.JSON(http.StatusCreated, gin.H{"poll": poll})
}

func (h *PollHandler) GetMyPolls(c *gin.Context) {
	creatorID := c.GetString(middleware.ContextUserIDKey)
	polls, err := h.polls.GetCreatorPolls(c.Request.Context(), creatorID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch your polls"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"polls": polls})
}

func (h *PollHandler) GetPoll(c *gin.Context) {
	pollID := c.Param("id")
	voterToken := h.getOrSetVoterToken(c)
	fingerprint := services.VoterFingerprint(voterToken, c.ClientIP())

	detail, err := h.polls.GetPollDetail(c.Request.Context(), pollID, fingerprint)
	if err != nil {
		var valErr services.ValidationError
		switch {
		case errors.As(err, &valErr):
			c.JSON(http.StatusBadRequest, gin.H{"error": valErr.Message})
		case errors.Is(err, repository.ErrPollNotFound):
			c.JSON(http.StatusNotFound, gin.H{"error": "Poll not found"})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch poll"})
		}
		return
	}

	c.JSON(http.StatusOK, detail)
}

func (h *PollHandler) Vote(c *gin.Context) {
	pollID := c.Param("id")
	var req models.VoteRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "optionId is required"})
		return
	}

	voterToken := h.getOrSetVoterToken(c)
	fingerprint := services.VoterFingerprint(voterToken, c.ClientIP())

	poll, err := h.polls.CastVote(c.Request.Context(), pollID, req.OptionID, fingerprint)
	if err != nil {
		var valErr services.ValidationError
		switch {
		case errors.As(err, &valErr):
			c.JSON(http.StatusBadRequest, gin.H{"error": valErr.Message})
		case errors.Is(err, repository.ErrPollNotFound):
			c.JSON(http.StatusNotFound, gin.H{"error": "Poll not found"})
		case errors.Is(err, services.ErrPollClosed):
			c.JSON(http.StatusForbidden, gin.H{"error": "This poll is closed"})
		case errors.Is(err, services.ErrPollExpired):
			c.JSON(http.StatusForbidden, gin.H{"error": "This poll has expired"})
		case errors.Is(err, services.ErrInvalidOption):
			c.JSON(http.StatusBadRequest, gin.H{"error": "Selected option does not belong to this poll"})
		case errors.Is(err, services.ErrAlreadyVoted):
			c.JSON(http.StatusConflict, gin.H{"error": "You have already voted on this poll"})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to record vote"})
		}
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"poll":          poll,
		"hasVoted":      true,
		"votedOptionId": req.OptionID,
	})
}

func (h *PollHandler) UpdateStatus(c *gin.Context) {
	pollID := c.Param("id")
	var req models.UpdatePollStatusRequest
	if err := c.ShouldBindJSON(&req); err != nil || req.IsOpen == nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "isOpen boolean is required"})
		return
	}

	creatorID := c.GetString(middleware.ContextUserIDKey)
	poll, err := h.polls.UpdateStatus(c.Request.Context(), pollID, creatorID, *req.IsOpen)
	if err != nil {
		var valErr services.ValidationError
		switch {
		case errors.As(err, &valErr):
			c.JSON(http.StatusBadRequest, gin.H{"error": valErr.Message})
		case errors.Is(err, repository.ErrPollNotFound):
			c.JSON(http.StatusNotFound, gin.H{"error": "Poll not found"})
		case errors.Is(err, repository.ErrForbidden):
			c.JSON(http.StatusForbidden, gin.H{"error": "You can only manage your own polls"})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update poll status"})
		}
		return
	}

	c.JSON(http.StatusOK, gin.H{"poll": poll})
}

func (h *PollHandler) DeletePoll(c *gin.Context) {
	pollID := c.Param("id")
	creatorID := c.GetString(middleware.ContextUserIDKey)

	if err := h.polls.DeletePoll(c.Request.Context(), pollID, creatorID); err != nil {
		var valErr services.ValidationError
		switch {
		case errors.As(err, &valErr):
			c.JSON(http.StatusBadRequest, gin.H{"error": valErr.Message})
		case errors.Is(err, repository.ErrPollNotFound):
			c.JSON(http.StatusNotFound, gin.H{"error": "Poll not found"})
		case errors.Is(err, repository.ErrForbidden):
			c.JSON(http.StatusForbidden, gin.H{"error": "You can only delete your own polls"})
		default:
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to delete poll"})
		}
		return
	}

	c.JSON(http.StatusOK, gin.H{"deleted": true, "id": pollID})
}

func (h *PollHandler) getOrSetVoterToken(c *gin.Context) string {
	cookieName := h.cfg.VoterCookieName
	if token, err := c.Cookie(cookieName); err == nil && len(token) >= 16 {
		return token
	}

	token := uuid.NewString()
	sameSite := http.SameSiteLaxMode
	if h.cfg.CookieSecure {
		sameSite = http.SameSiteNoneMode
	}
	http.SetCookie(c.Writer, &http.Cookie{
		Name:     cookieName,
		Value:    token,
		Path:     "/",
		MaxAge:   60 * 60 * 24 * 365,
		HttpOnly: true,
		Secure:   h.cfg.CookieSecure,
		SameSite: sameSite,
	})
	return token
}

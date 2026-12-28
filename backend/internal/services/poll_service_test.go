package services

import (
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/livepulse/backend/internal/models"
)

func TestValidateCreatePollRequest(t *testing.T) {
	future := time.Now().UTC().Add(1 * time.Hour)
	past := time.Now().UTC().Add(-1 * time.Hour)

	tests := []struct {
		name    string
		req     models.CreatePollRequest
		wantErr bool
	}{
		{
			name: "valid poll",
			req: models.CreatePollRequest{
				Title:       "Favorite backend language?",
				Description: "Pick one for our next service",
				Options:     []string{"Go", "Rust", "TypeScript"},
				ExpiresAt:   &future,
			},
			wantErr: false,
		},
		{
			name: "title too short",
			req: models.CreatePollRequest{
				Title:   "Hi",
				Options: []string{"A", "B"},
			},
			wantErr: true,
		},
		{
			name: "only one option",
			req: models.CreatePollRequest{
				Title:   "Single option?",
				Options: []string{"Only me"},
			},
			wantErr: true,
		},
		{
			name: "duplicate options case insensitive",
			req: models.CreatePollRequest{
				Title:   "Duplicate check",
				Options: []string{"React", "react"},
			},
			wantErr: true,
		},
		{
			name: "empty option text",
			req: models.CreatePollRequest{
				Title:   "Empty option check",
				Options: []string{"Yes", "   "},
			},
			wantErr: true,
		},
		{
			name: "past expiry rejected",
			req: models.CreatePollRequest{
				Title:     "Expired already",
				Options:   []string{"A", "B"},
				ExpiresAt: &past,
			},
			wantErr: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, _, _, _, err := ValidateCreatePollRequest(tc.req)
			if tc.wantErr && err == nil {
				t.Fatalf("expected error, got nil")
			}
			if !tc.wantErr && err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
		})
	}
}

func TestVoterFingerprintDeterministic(t *testing.T) {
	a := VoterFingerprint("token-123", "127.0.0.1")
	b := VoterFingerprint("token-123", "127.0.0.1")
	c := VoterFingerprint("token-456", "127.0.0.1")

	if a != b {
		t.Fatalf("expected identical fingerprint for same inputs")
	}
	if a == c {
		t.Fatalf("expected distinct fingerprint for different tokens")
	}
	if len(a) != 64 {
		t.Fatalf("expected sha256 hex length 64, got %d", len(a))
	}
}

func TestGenerateSlug(t *testing.T) {
	slug := GenerateSlug("Best Backend Language?!")
	if !strings.HasPrefix(slug, "best-backend-language-") {
		t.Fatalf("unexpected slug prefix: %q", slug)
	}
	valid := regexp.MustCompile(`^[a-z0-9-]+-[a-f0-9]{4}$`)
	if !valid.MatchString(slug) {
		t.Fatalf("slug does not match expected format: %q", slug)
	}
	if other := GenerateSlug("Best Backend Language?!"); other == slug {
		t.Fatalf("expected unique suffix per generated slug")
	}
}

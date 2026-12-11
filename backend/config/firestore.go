package config

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"time"

	"cloud.google.com/go/firestore"
	"google.golang.org/api/option"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

var Firestore *firestore.Client

type serviceAccountInfo struct {
	ProjectID string `json:"project_id"`
}

func FirestoreEnabled() (bool, error) {
	value := strings.TrimSpace(os.Getenv("FIRESTORE_ENABLED"))
	if value == "" {
		return false, nil
	}

	enabled := strings.EqualFold(value, "true")
	if !enabled && !strings.EqualFold(value, "false") {
		return false, fmt.Errorf("FIRESTORE_ENABLED must be true or false")
	}
	return enabled, nil
}

func ConnectFirestore(ctx context.Context) error {
	serviceAccountJSON := strings.TrimSpace(os.Getenv("FIREBASE_SERVICE_ACCOUNT_JSON"))
	if serviceAccountJSON == "" {
		return fmt.Errorf("FIREBASE_SERVICE_ACCOUNT_JSON is required when Firestore is enabled")
	}

	var serviceAccount serviceAccountInfo
	if err := json.Unmarshal([]byte(serviceAccountJSON), &serviceAccount); err != nil {
		return fmt.Errorf("FIREBASE_SERVICE_ACCOUNT_JSON is invalid JSON: %w", err)
	}

	projectID := strings.TrimSpace(os.Getenv("FIREBASE_PROJECT_ID"))
	if projectID == "" {
		projectID = serviceAccount.ProjectID
	}
	if projectID == "" {
		return fmt.Errorf("FIREBASE_PROJECT_ID or service-account project_id is required")
	}
	if serviceAccount.ProjectID != "" && serviceAccount.ProjectID != projectID {
		return fmt.Errorf("FIREBASE_PROJECT_ID does not match the service-account project_id")
	}

	client, err := firestore.NewClient(ctx, projectID, option.WithCredentialsJSON([]byte(serviceAccountJSON)))
	if err != nil {
		return fmt.Errorf("failed to create Firestore client: %w", err)
	}

	probeCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	_, err = client.Collection("_system").Doc("healthcheck").Get(probeCtx)
	if err != nil && status.Code(err) != codes.NotFound {
		_ = client.Close()
		return fmt.Errorf("failed to verify Firestore access: %w", err)
	}

	Firestore = client
	return nil
}

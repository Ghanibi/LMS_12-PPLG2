package config

import "testing"

func TestFirestoreEnabled(t *testing.T) {
	tests := []struct {
		name    string
		value   string
		want    bool
		wantErr bool
	}{
		{name: "unset", value: "", want: false},
		{name: "enabled", value: "true", want: true},
		{name: "disabled", value: "false", want: false},
		{name: "invalid", value: "yes", wantErr: true},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			t.Setenv("FIRESTORE_ENABLED", test.value)
			got, err := FirestoreEnabled()
			if (err != nil) != test.wantErr {
				t.Fatalf("FirestoreEnabled() error = %v, wantErr %v", err, test.wantErr)
			}
			if err == nil && got != test.want {
				t.Fatalf("FirestoreEnabled() = %v, want %v", got, test.want)
			}
		})
	}
}

func TestConnectFirestoreRequiresCredentials(t *testing.T) {
	t.Setenv("FIREBASE_SERVICE_ACCOUNT_JSON", "")

	err := ConnectFirestore(t.Context())
	if err == nil {
		t.Fatal("ConnectFirestore() error = nil, want missing-credentials error")
	}
}

func TestConnectFirestoreRejectsProjectMismatch(t *testing.T) {
	t.Setenv("FIREBASE_SERVICE_ACCOUNT_JSON", `{"project_id":"service-account-project"}`)
	t.Setenv("FIREBASE_PROJECT_ID", "different-project")

	err := ConnectFirestore(t.Context())
	if err == nil {
		t.Fatal("ConnectFirestore() error = nil, want project mismatch error")
	}
}

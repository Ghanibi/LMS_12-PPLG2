package config

import (
	"strings"
	"testing"
)

func TestDatabaseCACertificateUsesInlineValue(t *testing.T) {
	t.Setenv("DB_CA_CERT", "-----BEGIN CERTIFICATE-----\\ncontents\\n-----END CERTIFICATE-----")
	t.Setenv("DB_CA_CERT_PATH", "")

	certificate, err := databaseCACertificate()
	if err != nil {
		t.Fatalf("databaseCACertificate() error = %v", err)
	}
	if !strings.Contains(string(certificate), "\n") {
		t.Fatal("inline CA certificate did not expand escaped newlines")
	}
}

func TestDatabaseCACertificateRequiresValueOrPath(t *testing.T) {
	t.Setenv("DB_CA_CERT", "")
	t.Setenv("DB_CA_CERT_PATH", "")

	if _, err := databaseCACertificate(); err == nil {
		t.Fatal("databaseCACertificate() error = nil, want missing-certificate error")
	}
}

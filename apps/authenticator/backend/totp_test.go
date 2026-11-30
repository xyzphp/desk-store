package main

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

func TestEnrollmentDetailsValidation(t *testing.T) {
	for _, site := range []string{"https://example.com/login", "http://example.com", ""} {
		actual, account, err := normalizeDetails(" "+site+" ", " alice@example.com ")
		if err != nil || actual != site || account != "alice@example.com" {
			t.Fatalf("valid details rejected: %v", err)
		}
	}
	for _, site := range []string{
		"example.com", "//example.com", "ftp://example.com", "https://user:pass@example.com",
		"https://example.com?", "https://example.com?key=value", "https://example.com#", "https://example.com#fragment",
		"https://example.com/line\nbreak", "https://example.com/" + strings.Repeat("x", 2048),
	} {
		if _, _, err := normalizeDetails(site, "alice"); err == nil {
			t.Fatal("accepted an invalid site address")
		}
	}
}

func TestEnrollmentRFC6238(t *testing.T) {
	for _, tc := range []struct {
		algorithm string
		seed      string
		code      string
	}{
		{"SHA1", "12345678901234567890", "94287082"},
		{"SHA256", "12345678901234567890123456789012", "46119246"},
		{"SHA512", "1234567890123456789012345678901234567890123456789012345678901234", "90693936"},
	} {
		t.Run(tc.algorithm, func(t *testing.T) {
			source := fmt.Sprintf("otpauth://totp/test%%40example.com?issuer=Example&secret=%s&algorithm=%s&digits=8",
				base32Unpadded.EncodeToString([]byte(tc.seed)), tc.algorithm)
			entry, err := parseEnrollment("", source)
			if err != nil {
				t.Fatal(err)
			}
			code, remaining := entry.codeAt(time.UnixMilli(59500))
			if entry.Name != "Example: test@example.com" || code != tc.code || remaining != 500 {
				t.Fatalf("unexpected enrollment result: name=%q code=%q remaining=%d", entry.Name, code, remaining)
			}
		})
	}
}

func TestEnrollmentAllowsOptionalNameWithBase32Secret(t *testing.T) {
	for _, name := range []string{"", " ", " \t\r\n\u3000 "} {
		entry, err := parseEnrollment(name, "GEZDGNBVGY3TQOJQ")
		if err != nil {
			t.Fatalf("optional name rejected: %v", err)
		}
		if entry.Name != "" || entry.SiteURL != "" || entry.Account != "" || string(entry.Seed) != "1234567890" ||
			entry.Algorithm != "SHA1" || entry.Digits != 6 || entry.Period != 30 {
			t.Fatal("unnamed Base32 enrollment changed defaults or added metadata")
		}
		code, remaining := entry.codeAt(time.UnixMilli(59500))
		named, err := parseEnrollment("Example", "GEZDGNBVGY3TQOJQ")
		if err != nil {
			t.Fatal(err)
		}
		wantCode, wantRemaining := named.codeAt(time.UnixMilli(59500))
		if code != wantCode || remaining != wantRemaining {
			t.Fatal("omitting the name changed TOTP generation")
		}
	}
}

func TestEnrollmentOptionalNameRetainsURIExtraction(t *testing.T) {
	for _, tc := range []struct {
		name string
		want string
	}{
		{"", "Example: alice@example.com"},
		{" \t\u3000 ", "Example: alice@example.com"},
		{"  Explicit  ", "Explicit"},
	} {
		entry, err := parseEnrollment(tc.name, "otpauth://totp/alice%40example.com?issuer=Example&secret=GEZDGNBVGY3TQOJQ&algorithm=SHA256&digits=8&period=45")
		if err != nil || entry.Name != tc.want || entry.Algorithm != "SHA256" || entry.Digits != 8 || entry.Period != 45 {
			t.Fatalf("URI name extraction or parameters changed: %v", err)
		}
	}
}

func TestEnrollmentNameRetainsLengthAndControlValidation(t *testing.T) {
	for _, name := range []string{"Example", strings.Repeat("字", 100), "  " + strings.Repeat("字", 100) + "  "} {
		entry, err := parseEnrollment(name, "GEZDGNBVGY3TQOJQ")
		if err != nil || entry.Name != strings.TrimSpace(name) {
			t.Fatalf("valid nonempty name rejected: %v", err)
		}
	}
	for _, name := range []string{strings.Repeat("字", 101), "line\nbreak", "a\x00b", "a\x7fb", "a\u0085b"} {
		if _, err := parseEnrollment(name, "GEZDGNBVGY3TQOJQ"); err == nil {
			t.Fatal("invalid nonempty name accepted")
		}
	}
}

func TestEnrollmentRejectsUnsupportedInput(t *testing.T) {
	for _, input := range []string{
		"otpauth-migration://offline?data=test",
		"otpauth://hotp/Example?secret=GEZDGNBVGY3TQOJQ&counter=0",
		"otpauth://totp/Example?secret=GEZDGNBVGY3TQOJQ&secret=GEZDGNBVGY3TQOJQ",
		"otpauth://totp/Example?secret=GEZDGNBVGY3TQOJQ&period=0",
		"GEZDGNBVGY3TQOJQ===",
	} {
		for _, name := range []string{"Example", ""} {
			if _, err := parseEnrollment(name, input); err == nil {
				t.Errorf("accepted unsupported input: %s", input)
			}
		}
	}
}

func TestVaultCipherBindsAccountAndEntry(t *testing.T) {
	master := make([]byte, 32)
	owner, ownerTag, err := accountKey(master, 1)
	if err != nil {
		t.Fatal(err)
	}
	other, otherTag, err := accountKey(master, 2)
	if err != nil {
		t.Fatal(err)
	}
	if ownerTag == otherTag {
		t.Fatal("accounts share a key tag")
	}
	plaintext := []byte("test data")
	sealed := owner.Seal(nil, nil, plaintext, []byte("entry-1"))
	if decoded, err := owner.Open(nil, nil, sealed, []byte("entry-1")); err != nil || string(decoded) != string(plaintext) {
		t.Fatal("owner cannot decrypt their own data")
	}
	if _, err := other.Open(nil, nil, sealed, []byte("entry-1")); err == nil {
		t.Fatal("another account decrypted the data")
	}
	if _, err := owner.Open(nil, nil, sealed, []byte("entry-2")); err == nil {
		t.Fatal("sealed data was accepted under another entry ID")
	}
}

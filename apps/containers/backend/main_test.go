package main

import (
	"strings"
	"testing"
)

func TestHostQuery(t *testing.T) {
	for _, host := range []string{"", "local", "1", " 42 "} {
		if _, err := hostQuery(host); err != nil {
			t.Fatalf("hostQuery(%q) = %v", host, err)
		}
	}
	if q, _ := hostQuery(""); len(q) != 0 {
		t.Fatalf("empty host should not set a query: %v", q)
	}
	if q, _ := hostQuery("7"); q["host"] != "7" {
		t.Fatalf("host query = %v", q)
	}
	for _, host := range []string{"-1", "abc", "1;2", "12345678901234567890"} {
		if _, err := hostQuery(host); err == nil {
			t.Fatalf("hostQuery(%q) should fail", host)
		}
	}
}

func TestCheckRef(t *testing.T) {
	valid := []string{"app:notes", "sandbox:a1_B-2", "docker:" + strings.Repeat("a", 64)}
	for _, ref := range valid {
		if err := checkRef(ref); err != nil {
			t.Fatalf("checkRef(%q) = %v", ref, err)
		}
	}
	invalid := []string{"", "app:", "app:-x", "docker:abc", "docker:" + strings.Repeat("A", 64), "items/../x", "sandbox:a/b"}
	for _, ref := range invalid {
		if err := checkRef(ref); err == nil {
			t.Fatalf("checkRef(%q) should fail", ref)
		}
	}
}

func TestTailKeepsWholeLines(t *testing.T) {
	if got := tail("short", 10); got != "short" {
		t.Fatalf("tail = %q", got)
	}
	text := strings.Repeat("line\n", 100)
	got := tail(text, 23)
	if !strings.HasPrefix(got, "…\n") || !strings.HasPrefix(strings.TrimPrefix(got, "…\n"), "line") {
		t.Fatalf("tail should start at a line boundary: %q", got)
	}
	if len(got) > 23+len("…\n") {
		t.Fatalf("tail too long: %d", len(got))
	}
}

func TestSummarize(t *testing.T) {
	if got := summarize(nil); got["points"] != 0 {
		t.Fatalf("empty summary = %v", got)
	}
	got := summarize([]sample{
		{CPU: 10, Memory: 100, MemoryLimit: 1000},
		{CPU: 30, Memory: 300},
		{CPU: 20, Memory: 200},
	})
	if got["points"] != 3 || got["cpuAvgPercent"] != 20.0 || got["cpuMaxPercent"] != 30.0 {
		t.Fatalf("cpu summary = %v", got)
	}
	if got["memoryMax"] != uint64(300) || got["memoryLast"] != uint64(200) || got["memoryLimit"] != uint64(1000) {
		t.Fatalf("memory summary = %v", got)
	}
}

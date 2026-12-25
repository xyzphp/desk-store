package main

import (
	"flag"
	"slices"
	"testing"
)

func TestReorderKeepsSwitchesApartFromValues(t *testing.T) {
	flags := flag.NewFlagSet("test", flag.ContinueOnError)
	flags.String("repo", "", "")
	flags.Bool("private", false, "")
	got := reorder(flags, []string{"apps/x", "-private", "-repo", "alice/store", "-private=false", "apps/y"})
	want := []string{"-private", "-repo", "alice/store", "-private=false", "apps/x", "apps/y"}
	if !slices.Equal(got, want) {
		t.Fatalf("reorder = %q, want %q", got, want)
	}
}

package appspec

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestWallpaperPackMedia(t *testing.T) {
	const video = "wallpapers/river.mp4"
	const poster = "wallpapers/river.jpg"
	const pair = `{"video":"wallpapers/river.mp4","poster":"wallpapers/river.jpg"}`
	// Minimum signatures recognized by net/http, independent of encoder and OS.
	movie := []byte("\x00\x00\x00\x14ftypisom\x00\x00\x00\x00mp42")
	files := []File{{Path: video, Content: movie}, {Path: poster, Content: []byte{0xff, 0xd8, 0xff, 0xe0}}}
	valid := `{"light":` + pair + `,"dark":` + pair + `}`
	for _, tc := range []struct {
		name, spec string
		files      []File
		valid      bool
	}{
		{"shared asset pair", valid, files, true},
		{"missing theme", `{"light":` + pair + `}`, files, false},
		{"unknown property", strings.Replace(valid, "{\"light\"", "{\"embed\":true,\"light\"", 1), files, false},
		{"external video", strings.Replace(valid, video, "https://example.com/river.mp4", 1), files, false},
		{"relative escape", strings.Replace(valid, poster, "wallpapers/../secret.jpg", 1), files, false},
		{"missing poster", valid, files[:1], false},
		{"disguised movie", valid, []File{{Path: video, Content: []byte("text")}, files[1]}, false},
		{"undeclared video", valid, append(append([]File{}, files...), File{Path: "extra.mp4", Content: movie}), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			m := Manifest{Format: 2, Entry: "index.html", Platform: &Platform{Provides: map[string]json.RawMessage{"wallpaper": json.RawMessage(tc.spec)}}}
			if err := validateWallpaperFiles(&m, tc.files); (err == nil) != tc.valid {
				t.Fatalf("unexpected validation result: %v", err)
			}
		})
	}
}

package appspec

import (
	"encoding/json"
	"slices"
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
	const preset = `{"id":"city","title":"City","light":"wallpapers/city.jpg"}`
	layered := strings.TrimSuffix(valid, "}") + `,"backgrounds":{"effect":"rain","scenes":[` + preset + `]}}`
	withPreset := append(slices.Clone(files), File{Path: "wallpapers/city.jpg", Content: files[1].Content})
	const overlay = "wallpapers/glass.mp4"
	glass := strings.Replace(layered, `"effect":"rain"`, `"effect":"rain","overlay":"`+overlay+`"`, 1)
	withGlass := append(slices.Clone(withPreset), File{Path: overlay, Content: movie})
	density := strings.Replace(glass, `"effect":"rain"`,
		`"effect":"rain","density_overlays":{"sparse":"wallpapers/sparse.mp4","dense":"wallpapers/dense.mp4"}`, 1)
	withDensity := append(slices.Clone(withGlass),
		File{Path: "wallpapers/sparse.mp4", Content: movie},
		File{Path: "wallpapers/dense.mp4", Content: movie})
	const rotation = `{"light":{"poster":"wallpapers/river.jpg"},"dark":{"poster":"wallpapers/river.jpg"},"rotation":{"provider":"bing"}}`
	const aquarium = `{"light":{"poster":"wallpapers/river.jpg"},"dark":{"poster":"wallpapers/river.jpg"},"backgrounds":{"effect":"aquarium","aquarium":{"sprites":{"clownfish":"wallpapers/river.jpg"}}}}`
	aquariumFiles := []File{files[1]}
	for _, tc := range []struct {
		name, spec string
		files      []File
		valid      bool
	}{
		{"daily rotation", rotation, aquariumFiles, true},
		{"unknown rotation provider", strings.Replace(rotation, "bing", "other", 1), aquariumFiles, false},
		{"custom rotation URL", strings.Replace(rotation, `"provider":"bing"`, `"provider":"bing","url":"https://example.com"`, 1), aquariumFiles, false},
		{"rotation with video", strings.Replace(rotation, `"light":{`, `"light":{"video":"wallpapers/river.mp4",`, 1), files, false},
		{"rotation missing poster", rotation, nil, false},
		{"aquarium atlas", aquarium, aquariumFiles, true},
		{"missing aquarium sprite", aquarium, nil, false},
		{"unknown fish", strings.Replace(aquarium, "clownfish", "shark", 1), aquariumFiles, false},
		{"empty fish atlases", strings.Replace(aquarium, `"clownfish":"wallpapers/river.jpg"`, "", 1), aquariumFiles, false},
		{"external fish atlas", strings.Replace(aquarium, `"clownfish":"wallpapers/river.jpg"`, `"clownfish":"//example.com/fish.jpg"`, 1), aquariumFiles, false},
		{"aquarium with video", strings.Replace(aquarium, `"light":{`, `"light":{"video":"wallpapers/river.mp4",`, 1), files, false},
		{"aquarium with rain overlay", strings.Replace(aquarium, `"effect":"aquarium"`, `"effect":"aquarium","overlay":"wallpapers/river.mp4"`, 1), files, false},
		{"shared asset pair", valid, files, true},
		{"customizable wallpaper", layered, withPreset, true},
		{"shared foreground loop", glass, withGlass, true},
		{"density foreground loops", density, withDensity, true},
		{"missing density asset", density, withGlass, false},
		{"external density asset", strings.Replace(density, "wallpapers/sparse.mp4", "//example.com/a.mp4", 1), withDensity, false},
		{"density without standard foreground", strings.Replace(density, `"overlay":"`+overlay+`",`, "", 1), withDensity, false},
		{"incomplete density pair", strings.Replace(density, `,"dense":"wallpapers/dense.mp4"`, "", 1), withDensity, false},
		{"unknown density", strings.Replace(density, `"sparse":`, `"other":`, 1), withDensity, false},
		{"missing foreground loop", glass, withPreset, false},
		{"foreign foreground loop", strings.Replace(glass, overlay, "//example.com/glass.mp4", 1), withGlass, false},
		{"missing scene image", layered, files, false},
		{"undeclared renderer", strings.Replace(layered, "rain", "javascript", 1), withPreset, false},
		{"reserved scene", strings.Replace(layered, `"id":"city"`, `"id":"custom"`, 1), withPreset, false},
		{"duplicate scene", strings.Replace(layered, preset, preset+","+preset, 1), withPreset, false},
		{"invalid dark path", strings.Replace(layered, preset, strings.TrimSuffix(preset, "}")+`,"dark":"//example.com/city.jpg"}`, 1), withPreset, false},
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
			if tc.valid {
				marks := m.formatTwoCapabilities()
				spec, _ := m.wallpaperSpec()
				if slices.Contains(marks, "provides.wallpaper.rotation") != (spec.Rotation != nil) ||
					slices.Contains(marks, "provides.wallpaper.backgrounds") != (spec.Backgrounds != nil) ||
					slices.Contains(marks, "provides.wallpaper.overlay") != (spec.Backgrounds != nil && spec.Backgrounds.Overlay != "") ||
					slices.Contains(marks, "provides.wallpaper.density") != (spec.Backgrounds != nil && spec.Backgrounds.DensityOverlays != nil) ||
					slices.Contains(marks, "provides.wallpaper.aquarium") != (spec.Backgrounds != nil && spec.Backgrounds.Aquarium != nil) {
					t.Fatal("incorrect compatibility mark for the wallpaper")
				}
			}
		})
	}
}

func TestWallpaperControlRequiresWallpaperExtension(t *testing.T) {
	without := Manifest{
		Format:   2,
		Entry:    "index.html",
		Platform: &Platform{Uses: []string{"wallpaper.control"}},
	}
	if err := without.validatePlatform(); err == nil {
		t.Fatal("wallpaper.control without provides.wallpaper must be rejected")
	}
	with := Manifest{
		Format: 2,
		Entry:  "index.html",
		Platform: &Platform{
			Uses: []string{"wallpaper.control"},
			Provides: map[string]json.RawMessage{
				"wallpaper": json.RawMessage(`{"light":{"poster":"wallpapers/a.jpg"},"dark":{"poster":"wallpapers/a.jpg"},"rotation":{"provider":"bing"}}`),
			},
		},
	}
	if err := with.validatePlatform(); err != nil {
		t.Fatalf("wallpaper.control with provides.wallpaper: %v", err)
	}
	if !slices.Contains(with.formatTwoCapabilities(), "uses.wallpaper.control") {
		t.Fatal("uses.wallpaper.control capability mark missing")
	}
}

package appspec

import "testing"

func TestLandscapeWallpaperAssets(t *testing.T) {
	assets := map[string]string{}
	for _, key := range landscapeAssetNames {
		assets[key] = "wallpapers/sample.jpg"
	}
	spec := &wallpaperBackgrounds{Effect: "landscape", Landscape: &landscapeAssets{Kind: "forest", Assets: assets}}
	if err := validateLandscapeAssets(spec); err != nil {
		t.Fatal(err)
	}
	spec.Landscape.Kind = "unknown"
	if validateLandscapeAssets(spec) == nil {
		t.Fatal("unknown renderer accepted")
	}
	spec.Landscape.Kind = "forest"
	assets["forest"] = "https://example.com/forest.jpg"
	if validateLandscapeAssets(spec) == nil {
		t.Fatal("external scene asset accepted")
	}
	assets["forest"] = "wallpapers/sample.jpg"
	delete(assets, "galaxy-night")
	if validateLandscapeAssets(spec) == nil {
		t.Fatal("incomplete scene accepted")
	}
	assets["galaxy-night"] = "wallpapers/sample.jpg"
	spec.Effect = "rain"
	if validateLandscapeAssets(spec) == nil {
		t.Fatal("scene assets accepted for a different effect")
	}
}

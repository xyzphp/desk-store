package appspec

import (
	"errors"
	"slices"
)

type landscapeAssets struct {
	Kind   string            `json:"kind"`
	Assets map[string]string `json:"assets"`
}

var landscapeAssetNames = []string{
	"forest",
	"galaxy-day",
	"galaxy-night",
	"grassland-cow-far-day",
	"grassland-cow-far-night",
	"grassland-cow-main-day",
	"grassland-cow-main-night",
	"grassland-cow-small-day",
	"grassland-cow-small-night",
	"grassland-day",
	"grassland-grass-0-day",
	"grassland-grass-0-night",
	"grassland-grass-1-day",
	"grassland-grass-1-night",
	"grassland-grass-2-day",
	"grassland-grass-2-night",
	"grassland-grass-3-day",
	"grassland-grass-3-night",
	"grassland-night",
	"grassland-sheep-center-day",
	"grassland-sheep-center-night",
	"grassland-sheep-left-day",
	"grassland-sheep-left-night",
	"grassland-sheep-right-day",
	"grassland-sheep-right-night",
}

func validateLandscapeAssets(backgrounds *wallpaperBackgrounds) error {
	if backgrounds.Effect != "landscape" {
		if backgrounds.Landscape != nil {
			return errors.New("landscape 素材需要 landscape 效果")
		}
		return nil
	}
	landscape := backgrounds.Landscape
	if landscape == nil || !slices.Contains([]string{"forest", "grassland", "galaxy"}, landscape.Kind) || len(landscape.Assets) != len(landscapeAssetNames) || backgrounds.Overlay != "" || backgrounds.DensityOverlays != nil || backgrounds.Aquarium != nil {
		return errors.New("自然场景的类型或素材无效")
	}
	for _, key := range landscapeAssetNames {
		if !validWallpaperPoster(landscape.Assets[key]) {
			return errors.New("自然场景缺少包内图片图层")
		}
	}
	for _, scene := range backgrounds.Scenes {
		if !slices.Contains([]string{"forest", "grassland", "galaxy"}, scene.ID) || scene.ID == landscape.Kind {
			return errors.New("自然场景标识无效或重复默认场景")
		}
	}
	return nil
}

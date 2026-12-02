package appspec

import (
	"errors"
	"slices"
)

type aquariumAssets struct {
	Sprites map[string]string `json:"sprites"`
}

var aquariumSpecies = []string{
	"cardinalfish", "chromis", "anthias_pink", "damselfish", "blue_tang",
	"yellow_tang", "wrasse", "butterflyfish", "yellow_goby", "clownfish",
}

func validateAquariumAssets(backgrounds *wallpaperBackgrounds) error {
	if backgrounds.Effect != "aquarium" {
		if backgrounds.Aquarium != nil {
			return errors.New("aquarium 图集需要 aquarium 效果")
		}
		return nil
	}
	if backgrounds.Overlay != "" || backgrounds.DensityOverlays != nil {
		return errors.New("aquarium 不接受雨滴视频或密度视频")
	}
	if backgrounds.Aquarium == nil || len(backgrounds.Aquarium.Sprites) == 0 || len(backgrounds.Aquarium.Sprites) > 10 {
		return errors.New("aquarium 需要 1 至 10 种鱼的横向十帧图集")
	}
	for species, sprite := range backgrounds.Aquarium.Sprites {
		if !slices.Contains(aquariumSpecies, species) || !validWallpaperPoster(sprite) {
			return errors.New("aquarium 鱼类或图集路径无效")
		}
	}
	return nil
}

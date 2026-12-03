package appspec

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"path"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

type wallpaperVariant struct {
	Video  string `json:"video,omitempty"`
	Poster string `json:"poster"`
}

type wallpaperSpec struct {
	Rotation    *wallpaperRotationSpec `json:"rotation,omitempty"`
	Light       wallpaperVariant       `json:"light"`
	Dark        wallpaperVariant       `json:"dark"`
	Backgrounds *wallpaperBackgrounds  `json:"backgrounds,omitempty"`
}

type wallpaperRotationSpec struct {
	Provider string `json:"provider"`
}

type wallpaperBackgrounds struct {
	Effect          string                    `json:"effect"`
	Overlay         string                    `json:"overlay,omitempty"`
	DensityOverlays *wallpaperDensityOverlays `json:"density_overlays,omitempty"`
	Aquarium        *aquariumAssets           `json:"aquarium,omitempty"`
	Landscape       *landscapeAssets          `json:"landscape,omitempty"`
	Scenes          []wallpaperScene          `json:"scenes,omitempty"`
}

type wallpaperDensityOverlays struct {
	Sparse string `json:"sparse"`
	Dense  string `json:"dense"`
}

type wallpaperScene struct {
	ID      string `json:"id"`
	Title   string `json:"title"`
	TitleEN string `json:"title_en,omitempty"`
	Light   string `json:"light"`
	Dark    string `json:"dark,omitempty"`
}

var wallpaperPath = regexp.MustCompile(`^wallpapers/[a-z0-9][a-z0-9_-]{0,63}\.[a-z0-9]+$`)
var wallpaperSceneID = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}$`)

func validWallpaperVideo(name string) bool {
	return wallpaperPath.MatchString(name) && path.Ext(name) == ".mp4"
}

func validWallpaperPoster(name string) bool {
	if !wallpaperPath.MatchString(name) {
		return false
	}
	switch path.Ext(name) {
	case ".jpg", ".jpeg", ".png", ".webp":
		return true
	}
	return false
}

func validWallpaperTitle(title string) bool {
	return title != "" && strings.TrimSpace(title) == title && utf8.RuneCountInString(title) <= 40 && strings.IndexFunc(title, unicode.IsControl) < 0
}

// wallpaperSpec returns only local, declarative media. Package code is never mounted in the desktop background.
func (m *Manifest) wallpaperSpec() (*wallpaperSpec, error) {
	if m.Format != 2 || m.Platform == nil {
		return nil, nil
	}
	raw, declared := m.Platform.Provides["wallpaper"]
	if !declared {
		return nil, nil
	}
	if m.Entry == "" || m.GatewayPage != nil {
		return nil, errors.New("wallpaper 需要包内预览页面 entry")
	}
	var spec wallpaperSpec
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&spec); err != nil {
		return nil, fmt.Errorf("wallpaper 清单无效: %w", err)
	}
	if spec.Rotation != nil && (spec.Rotation.Provider != "bing" || spec.Backgrounds != nil) {
		return nil, errors.New("wallpaper.rotation 仅支持 bing 图片源，不能与 backgrounds 混用")
	}
	for _, variant := range []wallpaperVariant{spec.Light, spec.Dark} {
		if spec.Rotation != nil {
			if variant.Video != "" {
				return nil, errors.New("轮换壁纸只接受图片封面")
			}
		} else if spec.Backgrounds != nil && (spec.Backgrounds.Effect == "aquarium" || spec.Backgrounds.Effect == "landscape") {
			if variant.Video != "" {
				return nil, errors.New("aquarium 使用图片与鱼群图集，不接受视频")
			}
		} else if !validWallpaperVideo(variant.Video) {
			return nil, errors.New("wallpaper 的 light / dark.video 必须是 wallpapers/ 中的 MP4")
		}
		if !validWallpaperPoster(variant.Poster) {
			return nil, errors.New("wallpaper 的 light / dark.poster 必须是 wallpapers/ 中的 JPEG、PNG 或 WebP")
		}
	}
	if backgrounds := spec.Backgrounds; backgrounds != nil {
		if (backgrounds.Effect != "rain" && backgrounds.Effect != "aquarium" && backgrounds.Effect != "landscape") || len(backgrounds.Scenes) > 8 {
			return nil, errors.New("wallpaper.backgrounds 支持 rain、aquarium、landscape 效果与最多 8 组额外场景")
		}
		if err := validateLandscapeAssets(backgrounds); err != nil {
			return nil, err
		}
		if err := validateAquariumAssets(backgrounds); err != nil {
			return nil, err
		}
		if backgrounds.Overlay != "" && !validWallpaperVideo(backgrounds.Overlay) {
			return nil, errors.New("wallpaper.backgrounds.overlay 必须是 wallpapers/ 中的 MP4")
		}
		if density := backgrounds.DensityOverlays; density != nil {
			if backgrounds.Overlay == "" || !validWallpaperVideo(density.Sparse) || !validWallpaperVideo(density.Dense) {
				return nil, errors.New("wallpaper.backgrounds.density_overlays 需要标准 overlay 以及 sparse、dense 包内 MP4")
			}
		}
		seen := map[string]bool{"default": true, "custom": true}
		for _, scene := range backgrounds.Scenes {
			if !wallpaperSceneID.MatchString(scene.ID) || seen[scene.ID] ||
				!validWallpaperTitle(scene.Title) || (scene.TitleEN != "" && !validWallpaperTitle(scene.TitleEN)) ||
				!validWallpaperPoster(scene.Light) || (scene.Dark != "" && !validWallpaperPoster(scene.Dark)) {
				return nil, errors.New("wallpaper.backgrounds 场景的名称、标识或图片无效")
			}
			seen[scene.ID] = true
		}
	}
	return &spec, nil
}

func validateWallpaperFiles(m *Manifest, files []File) error {
	spec, err := m.wallpaperSpec()
	if err != nil {
		return err
	}
	declared := make(map[string]string)
	if spec != nil {
		for _, variant := range []wallpaperVariant{spec.Light, spec.Dark} {
			if variant.Video != "" {
				declared[variant.Video] = "video/mp4"
			}
			declared[variant.Poster] = FileTypes[path.Ext(variant.Poster)]
		}
		if spec.Backgrounds != nil {
			if landscape := spec.Backgrounds.Landscape; landscape != nil {
				for _, asset := range landscape.Assets {
					declared[asset] = FileTypes[path.Ext(asset)]
				}
			}
			if aquarium := spec.Backgrounds.Aquarium; aquarium != nil {
				for _, sprite := range aquarium.Sprites {
					declared[sprite] = FileTypes[path.Ext(sprite)]
				}
			}
			if spec.Backgrounds.Overlay != "" {
				declared[spec.Backgrounds.Overlay] = "video/mp4"
			}
			if density := spec.Backgrounds.DensityOverlays; density != nil {
				declared[density.Sparse] = "video/mp4"
				declared[density.Dense] = "video/mp4"
			}
			for _, scene := range spec.Backgrounds.Scenes {
				declared[scene.Light] = FileTypes[path.Ext(scene.Light)]
				if scene.Dark != "" {
					declared[scene.Dark] = FileTypes[path.Ext(scene.Dark)]
				}
			}
		}
	}
	for _, f := range files {
		want, ok := declared[f.Path]
		if !ok {
			if strings.EqualFold(path.Ext(f.Path), ".mp4") {
				return fmt.Errorf("未声明的壁纸视频 %q", f.Path)
			}
			continue
		}
		if http.DetectContentType(f.Content) != want {
			return fmt.Errorf("壁纸资源 %q 的内容与类型不符", f.Path)
		}
		delete(declared, f.Path)
	}
	if len(declared) != 0 {
		return errors.New("wallpaper 声明的资源在安装包中不存在")
	}
	return nil
}

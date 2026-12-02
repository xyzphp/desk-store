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
)

type wallpaperVariant struct {
	Video  string `json:"video"`
	Poster string `json:"poster"`
}

type wallpaperSpec struct {
	Light wallpaperVariant `json:"light"`
	Dark  wallpaperVariant `json:"dark"`
}

var wallpaperPath = regexp.MustCompile(`^wallpapers/[a-z0-9][a-z0-9_-]{0,63}\.[a-z0-9]+$`)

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
	for _, variant := range []wallpaperVariant{spec.Light, spec.Dark} {
		if !wallpaperPath.MatchString(variant.Video) || path.Ext(variant.Video) != ".mp4" {
			return nil, errors.New("wallpaper 的 light / dark.video 必须是 wallpapers/ 中的 MP4")
		}
		ext := path.Ext(variant.Poster)
		if !wallpaperPath.MatchString(variant.Poster) || (ext != ".jpg" && ext != ".jpeg" && ext != ".png" && ext != ".webp") {
			return nil, errors.New("wallpaper 的 light / dark.poster 必须是 wallpapers/ 中的 JPEG、PNG 或 WebP")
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
			declared[variant.Video] = "video/mp4"
			declared[variant.Poster] = FileTypes[path.Ext(variant.Poster)]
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

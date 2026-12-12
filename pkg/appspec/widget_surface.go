package appspec

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

const maxWidgetSurfaces = 4

var (
	widgetSurfaceIDPattern   = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}$`)
	widgetSurfaceSizePattern = regexp.MustCompile(`^[1-6]x[1-6]$`)
)

// WidgetSurface 声明可固定到桌面网格的交互式小组件页面。
type WidgetSurface struct {
	ID              string   `json:"id"`
	Title           string   `json:"title"`
	TitleEn         string   `json:"title_en,omitempty"`
	Description     string   `json:"description,omitempty"`
	Entry           string   `json:"entry"`
	Sizes           []string `json:"sizes"`
	DefaultSize     string   `json:"default_size"`
	AllowRail       bool     `json:"allow_rail,omitempty"`
	BackgroundAudio bool     `json:"background_audio,omitempty"`
	Transparent     *bool    `json:"transparent,omitempty"`
}

func validateWidgetSurfaceText(field, value string, required bool, maxRunes int) error {
	if value == "" {
		if required {
			return fmt.Errorf("%s 不能为空", field)
		}
		return nil
	}
	if strings.TrimSpace(value) != value || utf8.RuneCountInString(value) > maxRunes {
		return fmt.Errorf("%s 须为 1–%d 个字符且首尾无空白", field, maxRunes)
	}
	for _, r := range value {
		if unicode.IsControl(r) {
			return fmt.Errorf("%s 不能包含控制字符", field)
		}
	}
	return nil
}

func (m *Manifest) validateWidgetSurfaces(files []File) error {
	if m.Surfaces == nil || len(m.Surfaces.Widgets) == 0 {
		return nil
	}
	if m.Entry == "" || m.GatewayPage != nil {
		return errors.New("surfaces.widgets 需要包内界面（entry），不支持 gateway_page")
	}
	if len(m.Surfaces.Widgets) > maxWidgetSurfaces {
		return fmt.Errorf("surfaces.widgets 最多声明 %d 个小组件", maxWidgetSurfaces)
	}
	seenIDs := make(map[string]bool, len(m.Surfaces.Widgets))
	for i := range m.Surfaces.Widgets {
		w := &m.Surfaces.Widgets[i]
		prefix := fmt.Sprintf("surfaces.widgets[%d]", i)
		if !widgetSurfaceIDPattern.MatchString(w.ID) {
			return fmt.Errorf("%s.id 须由小写字母、数字、连字符或下划线组成（1–32 字符）", prefix)
		}
		if seenIDs[w.ID] {
			return fmt.Errorf("surfaces.widgets 中存在重复的 id %q", w.ID)
		}
		seenIDs[w.ID] = true
		if err := validateWidgetSurfaceText(prefix+".title", w.Title, true, 24); err != nil {
			return err
		}
		if err := validateWidgetSurfaceText(prefix+".title_en", w.TitleEn, false, 32); err != nil {
			return err
		}
		if err := validateWidgetSurfaceText(prefix+".description", w.Description, false, 80); err != nil {
			return err
		}
		entry := strings.TrimPrefix(strings.TrimSpace(w.Entry), "/")
		if entry == "" || strings.Contains(entry, "..") || strings.ContainsAny(entry, "\\?#\r\n") || !strings.HasSuffix(strings.ToLower(entry), ".html") {
			return fmt.Errorf("%s.entry 必须指向包内相对 HTML 文件", prefix)
		}
		if files != nil {
			found := false
			for _, f := range files {
				if f.Path == entry {
					found = true
					break
				}
			}
			if !found {
				return fmt.Errorf("%s.entry 指向的页面 %s 不存在", prefix, entry)
			}
		}
		if len(w.Sizes) == 0 || len(w.Sizes) > 12 {
			return fmt.Errorf("%s.sizes 必须声明 1–12 个尺寸档位", prefix)
		}
		seenSizes := make(map[string]bool, len(w.Sizes))
		for j, raw := range w.Sizes {
			size := strings.ToLower(strings.TrimSpace(raw))
			if !widgetSurfaceSizePattern.MatchString(size) {
				return fmt.Errorf("%s.sizes[%d] 无效（应为如 2x2 的 WxH 格式，范围 1–6）", prefix, j)
			}
			if seenSizes[size] {
				return fmt.Errorf("%s.sizes 包含重复尺寸 %q", prefix, size)
			}
			seenSizes[size] = true
		}
		def := strings.ToLower(strings.TrimSpace(w.DefaultSize))
		if !seenSizes[def] {
			return fmt.Errorf("%s.default_size 必须包含在 sizes 中", prefix)
		}
	}
	return nil
}

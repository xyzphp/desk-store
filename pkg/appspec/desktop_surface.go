package appspec

import (
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

// DesktopSurface 是桌面模式入口：目标系统在菜单栏模式切换中增加该入口，
// 进入后在桌面工作区下方铺满视口加载 path 指向的包内页面。
type DesktopSurface struct {
	Path       string `json:"path"`
	Title      string `json:"title"`
	TitleEn    string `json:"title_en,omitempty"`
	Icon       string `json:"icon,omitempty"`
	StateRoute string `json:"state_route,omitempty"`
}

var desktopIconPattern = regexp.MustCompile(`^[a-z][a-z0-9-]{1,31}$`)

func validateDesktopTitle(field, title string) error {
	if title == "" {
		return fmt.Errorf("%s 不能为空", field)
	}
	if n := utf8.RuneCountInString(title); n > 16 {
		return fmt.Errorf("%s 须为 1–16 个字符", field)
	}
	for _, r := range title {
		if unicode.IsControl(r) {
			return fmt.Errorf("%s 不能包含控制字符", field)
		}
	}
	return nil
}

// validateDesktopSurface 校验 surfaces.desktop 与只对桌面模式开放的平台能力。
func (m *Manifest) validateDesktopSurface(files []File) error {
	var d *DesktopSurface
	if m.Surfaces != nil {
		d = m.Surfaces.Desktop
	}
	if d == nil {
		if m.Platform != nil {
			for _, name := range m.Platform.Uses {
				if name == "wallpaper.mirror" {
					return errors.New("platform.uses 中的 wallpaper.mirror 只能与 surfaces.desktop 一起使用")
				}
			}
		}
		return nil
	}
	if m.Entry == "" || m.GatewayPage != nil {
		return errors.New("surfaces.desktop 需要包内界面（entry），不支持 gateway_page")
	}
	clean, err := normalizeAllowedPath(d.Path)
	if err != nil {
		return fmt.Errorf("surfaces.desktop.path：%w", err)
	}
	page := strings.TrimPrefix(clean, "/")
	if strings.HasSuffix(page, "/") || page == "" {
		page += "index.html"
	} else if !strings.HasSuffix(page, ".html") {
		return errors.New("surfaces.desktop.path 必须指向包内 HTML 页面或带 index.html 的目录")
	}
	found := false
	for _, file := range files {
		if file.Path == page {
			found = true
			break
		}
	}
	if files != nil && !found {
		return fmt.Errorf("surfaces.desktop.path 指向的页面 %s 不存在", page)
	}
	if err := validateDesktopTitle("surfaces.desktop.title", d.Title); err != nil {
		return err
	}
	if d.TitleEn != "" {
		if err := validateDesktopTitle("surfaces.desktop.title_en", d.TitleEn); err != nil {
			return err
		}
	}
	if d.Icon != "" && !desktopIconPattern.MatchString(d.Icon) {
		return errors.New("surfaces.desktop.icon 只能是组件库图标名（小写字母、数字与连字符）")
	}
	if d.StateRoute != "" {
		if !strings.HasPrefix(d.StateRoute, "/") || strings.HasSuffix(d.StateRoute, "*") {
			return errors.New("surfaces.desktop.state_route 必须是以 / 开头的具体路由")
		}
		if m.Backend == nil {
			return errors.New("surfaces.desktop.state_route 需要后端模块（backend）")
		}
		if !m.Backend.hasAppRoute(d.StateRoute, "GET") {
			return errors.New("surfaces.desktop.state_route 必须是已声明的 GET 路由，且可见范围不是 public")
		}
	}
	return nil
}

// hasAppRoute 判断路由已声明该方法且不是公开路由（桌面模式状态以当前账号读取）。
func (b *Backend) hasAppRoute(target, method string) bool {
	for _, route := range b.Routes {
		matches := route.Path == target
		if prefix, ok := strings.CutSuffix(route.Path, "*"); ok {
			matches = strings.HasPrefix(target, prefix)
		}
		if !matches || route.Visibility == "public" {
			continue
		}
		for _, allowed := range route.Methods {
			if allowed == method {
				return true
			}
		}
	}
	return false
}

// PublicHTTPHost 是 backend.http.allow 中表示“任意公网主机”的通配项：
// 只允许 GET / HEAD、默认端口，目标系统禁止凭据头、限流，管理员可以关闭。
const PublicHTTPHost = "*"

// DeclaresPublicHTTP 报告后端是否声明了任意公网只读访问。
func (b *Backend) DeclaresPublicHTTP() bool {
	if b == nil || b.HTTP == nil {
		return false
	}
	for _, allow := range b.HTTP.Allow {
		if allow.Host == PublicHTTPHost {
			return true
		}
	}
	return false
}

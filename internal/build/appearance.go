package build

import (
	"bytes"
	"fmt"
	"path"
	"regexp"
	"strings"

	"github.com/xyzphp/desk-store/pkg/appspec"
)

// 应用窗口的外观由系统提供：渐变由桌面画在窗口上，主题、强调色、皮肤和字体由托管组件库写进页面。
// 声明 xyzos-desk-ui 的页面给 html、body 写死底色或字体会盖住系统外观，因此校验时拒绝。
var (
	hostedUIMeta     = regexp.MustCompile(`(?i)<meta\b[^>]*\bname\s*=\s*["']?xyzos-desk-ui\b`)
	inlineStyle      = regexp.MustCompile(`(?is)<style\b[^>]*>(.*?)</style>`)
	linkTag          = regexp.MustCompile(`(?i)<link\b[^>]*>`)
	linkHref         = regexp.MustCompile(`(?i)\bhref\s*=\s*["']?([^"'\s>]+)`)
	cssComment       = regexp.MustCompile(`(?s)/\*.*?\*/`)
	cssRule          = regexp.MustCompile(`([^{};]+)\{([^{}]*)\}`)
	pageSelector     = regexp.MustCompile(`^(?:html|body|:root|#root|#app)(?:\[[^\]]*\]|:not\([^)]*\)|\.[\w-]+)*$`)
	systemBackground = regexp.MustCompile(`^(?:transparent|none|inherit|initial|unset|0 0|var\(\s*--ds-(?:app|ambient)-background\b.*)$`)
)

// CheckAppearance 检查使用托管组件库的页面有没有盖住系统的窗口背景和字体。
func CheckAppearance(pkg *appspec.Package) error {
	for _, file := range pkg.Files {
		if !usesHostedUI(file) {
			continue
		}
		for name, css := range pageStyles(pkg, file) {
			if err := checkPageRules(css); err != nil {
				return fmt.Errorf("%s：%w", name, err)
			}
		}
	}
	return nil
}

// AppearanceHint 提醒没有使用系统组件库的应用，它们的外观不会自动跟随系统。壁纸应用有自己的画面，不提醒。
func AppearanceHint(pkg *appspec.Package) string {
	entry, found := pkg.File(pkg.Manifest.Entry)
	if !found || usesHostedUI(entry) {
		return ""
	}
	if pkg.Manifest.Platform != nil {
		if _, wallpaper := pkg.Manifest.Platform.Provides["wallpaper"]; wallpaper {
			return ""
		}
	}
	for _, file := range pkg.Files {
		if bytes.Contains(file.Content, []byte("--ds-app-background")) || bytes.Contains(file.Content, []byte("--ds-ambient-background")) {
			return ""
		}
	}
	return "没有使用系统组件库，窗口背景、强调色和字体不会跟随系统外观。建议在页面 head 中加入 <meta name=\"xyzos-desk-ui\" content=\"1\">"
}

func usesHostedUI(file appspec.File) bool {
	if path.Ext(file.Path) != ".html" {
		return false
	}
	head, _, _ := bytes.Cut(file.Content, []byte("</head"))
	return hostedUIMeta.Match(head)
}

// pageStyles 返回页面内联的样式和它引用的包内样式表。
func pageStyles(pkg *appspec.Package, page appspec.File) map[string]string {
	styles := map[string]string{}
	for _, match := range inlineStyle.FindAllSubmatch(page.Content, -1) {
		styles[page.Path] += string(match[1]) + "\n"
	}
	for _, tag := range linkTag.FindAll(page.Content, -1) {
		href := linkHref.FindSubmatch(tag)
		if href == nil || !bytes.Contains(bytes.ToLower(tag), []byte("stylesheet")) {
			continue
		}
		address, _, _ := strings.Cut(string(href[1]), "?")
		name := path.Join(path.Dir(page.Path), address)
		if file, found := pkg.File(name); found {
			styles[name] = string(file.Content)
		}
	}
	return styles
}

func checkPageRules(css string) error {
	for _, rule := range cssRule.FindAllStringSubmatch(cssComment.ReplaceAllString(css, ""), -1) {
		selector, ok := pageLevel(rule[1])
		if !ok {
			continue
		}
		for _, declaration := range strings.Split(rule[2], ";") {
			name, value, _ := strings.Cut(declaration, ":")
			name = strings.ToLower(strings.TrimSpace(name))
			value = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(value), "!important"))
			switch {
			case (name == "background" || name == "background-color") && !systemBackground.MatchString(strings.ToLower(value)):
				return fmt.Errorf("%s 写死了底色 %q，会盖住系统的窗口背景。删掉这一项，确实需要底色时写在内部的卡片上", selector, value)
			case (name == "font" || name == "font-family") && !strings.Contains(value, "var(--font") && value != "inherit":
				return fmt.Errorf("%s 写死了字体 %q，不会跟随系统字体。改为 var(--font)", selector, value)
			}
		}
	}
	return nil
}

// pageLevel 判断选择器是否指向整个页面，例如 body、:root 或 html[data-theme="dark"] body。
func pageLevel(selectors string) (string, bool) {
	for _, selector := range strings.Split(selectors, ",") {
		parts := strings.Fields(strings.ReplaceAll(selector, ">", " "))
		if len(parts) == 0 {
			continue
		}
		matched := true
		for _, part := range parts {
			matched = matched && pageSelector.MatchString(part)
		}
		if matched {
			return strings.Join(parts, " "), true
		}
	}
	return "", false
}

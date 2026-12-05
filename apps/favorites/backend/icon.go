package main

// 图标解析与图像处理由内置收藏夹的 bookmark_icon.go 移植：候选地址、ICO / DIB 解码、缩放与 PNG 编码、
// DiceBear 种子；网络访问改由宿主 http_fetch 完成（地址安全、端口、重定向逐跳校验与限流在宿主执行）。

import (
	"bytes"
	cryptorand "crypto/rand"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"image"
	"image/color"
	_ "image/gif"
	_ "image/jpeg"
	"image/png"
	"net/netip"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/xyzphp/desk-store/sdk/appkit"
	"golang.org/x/net/html"
)

const (
	maxBookmarkIconDataBytes = 48 << 10
	maxBookmarkIconFetchSize = 512 << 10
	maxBookmarkPageFetchSize = 1 << 20
)

var bookmarkIconCIDROnce sync.Once
var bookmarkIconDeniedPrefixes []netip.Prefix

func iconDeniedPrefixes() []netip.Prefix {
	bookmarkIconCIDROnce.Do(func() {
		for _, value := range []string{
			"0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16",
			"172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "192.168.0.0/16",
			"198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4",
			"::/128", "::1/128", "64:ff9b::/96", "64:ff9b:1::/48", "100::/64", "2001::/23",
			"2001:db8::/32", "2002::/16", "3fff::/20", "fc00::/7", "fe80::/10", "ff00::/8",
		} {
			bookmarkIconDeniedPrefixes = append(bookmarkIconDeniedPrefixes, netip.MustParsePrefix(value))
		}
	})
	return bookmarkIconDeniedPrefixes
}

func publicBookmarkIP(ip netip.Addr) bool {
	if !ip.IsValid() {
		return false
	}
	ip = ip.Unmap()
	if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return false
	}
	for _, prefix := range iconDeniedPrefixes() {
		if prefix.Contains(ip) {
			return false
		}
	}
	if ip.Is6() && !netip.MustParsePrefix("2000::/3").Contains(ip) {
		return false
	}
	return true
}

func safeBookmarkFetchURL(raw string) (*url.URL, bool) {
	value, ok := safeBookmarkURL(strings.TrimSpace(raw))
	if !ok {
		return nil, false
	}
	u, err := url.Parse(value)
	if err != nil {
		return nil, false
	}
	host := strings.TrimSuffix(strings.ToLower(u.Hostname()), ".")
	if host == "" || host == "localhost" || strings.HasSuffix(host, ".localhost") || strings.HasSuffix(host, ".local") || strings.HasSuffix(host, ".internal") {
		return nil, false
	}
	if port := u.Port(); port != "" {
		if (u.Scheme != "http" || port != "80") && (u.Scheme != "https" || port != "443") {
			return nil, false
		}
	}
	if ip, err := netip.ParseAddr(host); err == nil && !publicBookmarkIP(ip) {
		return nil, false
	}
	return u, true
}

func bookmarkIconCandidates(pageURL *url.URL, data []byte) []string {
	result := make([]string, 0, 10)
	seen := make(map[string]bool)
	add := func(raw string) {
		ref, err := url.Parse(strings.TrimSpace(raw))
		if err != nil || ref == nil {
			return
		}
		candidate := pageURL.ResolveReference(ref)
		if _, ok := safeBookmarkFetchURL(candidate.String()); !ok || seen[candidate.String()] {
			return
		}
		seen[candidate.String()] = true
		result = append(result, candidate.String())
	}
	if len(data) > 0 {
		if doc, err := html.Parse(bytes.NewReader(data)); err == nil {
			var walk func(*html.Node)
			walk = func(node *html.Node) {
				if node.Type == html.ElementNode && node.Data == "link" {
					var rel, href string
					for _, attr := range node.Attr {
						switch strings.ToLower(attr.Key) {
						case "rel":
							rel = strings.ToLower(attr.Val)
						case "href":
							href = attr.Val
						}
					}
					if href != "" && (strings.Contains(rel, "icon") || strings.Contains(rel, "shortcut")) {
						add(href)
					}
				}
				for child := node.FirstChild; child != nil; child = child.NextSibling {
					walk(child)
				}
			}
			walk(doc)
		}
	}
	add("/favicon.ico")
	add("/favicon.png")
	add("/apple-touch-icon.png")
	if len(result) > 10 {
		result = result[:10]
	}
	return result
}

func decodeICOIcon(data []byte) (image.Image, error) {
	if len(data) < 6 || binary.LittleEndian.Uint16(data[0:2]) != 0 || binary.LittleEndian.Uint16(data[2:4]) != 1 {
		return nil, errors.New("invalid ICO header")
	}
	count := int(binary.LittleEndian.Uint16(data[4:6]))
	if count < 1 || count > 64 || len(data) < 6+count*16 {
		return nil, errors.New("invalid ICO entries")
	}
	var best image.Image
	bestArea := 0
	for i := 0; i < count; i++ {
		entry := data[6+i*16 : 6+(i+1)*16]
		size := int(binary.LittleEndian.Uint32(entry[8:12]))
		offset := int(binary.LittleEndian.Uint32(entry[12:16]))
		if size <= 0 || offset < 6+count*16 || offset > len(data) || size > len(data)-offset {
			continue
		}
		payload := data[offset : offset+size]
		var candidate image.Image
		if bytes.HasPrefix(payload, []byte("\x89PNG\r\n\x1a\n")) {
			candidate, _ = png.Decode(bytes.NewReader(payload))
		} else {
			candidate, _ = decodeICODIB(payload)
		}
		if candidate == nil {
			continue
		}
		bounds := candidate.Bounds()
		area := bounds.Dx() * bounds.Dy()
		if area > bestArea && bounds.Dx() <= 512 && bounds.Dy() <= 512 {
			best, bestArea = candidate, area
		}
	}
	if best == nil {
		return nil, errors.New("unsupported ICO image")
	}
	return best, nil
}

func decodeICODIB(data []byte) (image.Image, error) {
	if len(data) < 40 {
		return nil, errors.New("truncated ICO bitmap")
	}
	headerSize := int(binary.LittleEndian.Uint32(data[0:4]))
	if headerSize < 40 || headerSize > len(data) || binary.LittleEndian.Uint32(data[16:20]) != 0 {
		return nil, errors.New("unsupported ICO bitmap header")
	}
	w := int(int32(binary.LittleEndian.Uint32(data[4:8])))
	doubleH := int(int32(binary.LittleEndian.Uint32(data[8:12])))
	bitDepth := int(binary.LittleEndian.Uint16(data[14:16]))
	if w <= 0 || w > 512 || doubleH == 0 || (bitDepth != 24 && bitDepth != 32) {
		return nil, errors.New("unsupported ICO bitmap dimensions")
	}
	h := absInt(doubleH) / 2
	if h <= 0 || h > 512 {
		return nil, errors.New("unsupported ICO bitmap height")
	}
	xorStride := ((w*bitDepth + 31) / 32) * 4
	maskStride := ((w + 31) / 32) * 4
	xorSize := xorStride * h
	maskOffset := headerSize + xorSize
	if headerSize+xorSize > len(data) {
		return nil, errors.New("truncated ICO bitmap pixels")
	}
	maskAvailable := maskOffset+maskStride*h <= len(data)
	out := image.NewNRGBA(image.Rect(0, 0, w, h))
	alphaPresent := false
	for y := 0; y < h; y++ {
		sourceY := h - 1 - y
		row := data[headerSize+sourceY*xorStride : headerSize+(sourceY+1)*xorStride]
		for x := 0; x < w; x++ {
			var r, g, b, a uint8
			if bitDepth == 32 {
				p := x * 4
				b, g, r, a = row[p], row[p+1], row[p+2], row[p+3]
				alphaPresent = alphaPresent || a != 0
			} else {
				p := x * 3
				b, g, r, a = row[p], row[p+1], row[p+2], 255
			}
			out.SetNRGBA(x, y, color.NRGBA{R: r, G: g, B: b, A: a})
		}
	}
	if bitDepth == 32 && !alphaPresent {
		for y := 0; y < h; y++ {
			sourceY := h - 1 - y
			for x := 0; x < w; x++ {
				pixel := out.NRGBAAt(x, y)
				pixel.A = 255
				if maskAvailable && data[maskOffset+sourceY*maskStride+x/8]&(0x80>>uint(x%8)) != 0 {
					pixel.A = 0
				}
				out.SetNRGBA(x, y, pixel)
			}
		}
	} else if bitDepth == 24 && maskAvailable {
		for y := 0; y < h; y++ {
			sourceY := h - 1 - y
			for x := 0; x < w; x++ {
				if data[maskOffset+sourceY*maskStride+x/8]&(0x80>>uint(x%8)) != 0 {
					pixel := out.NRGBAAt(x, y)
					pixel.A = 0
					out.SetNRGBA(x, y, pixel)
				}
			}
		}
	}
	return out, nil
}

func absInt(value int) int {
	if value < 0 {
		return -value
	}
	return value
}

func decodeBookmarkIconImage(data []byte) (image.Image, error) {
	if bytes.HasPrefix(data, []byte("\x00\x00\x01\x00")) {
		return decodeICOIcon(data)
	}
	config, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.Width < 1 || config.Height < 1 || config.Width > 1024 || config.Height > 1024 || config.Width*config.Height > 1_000_000 {
		return nil, errors.New("unsupported icon dimensions")
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	return img, err
}

func encodeBookmarkIconPNG(img image.Image) (string, error) {
	if img == nil {
		return "", errors.New("empty icon")
	}
	bounds := img.Bounds()
	w, h := bounds.Dx(), bounds.Dy()
	if w < 1 || h < 1 || w > 1024 || h > 1024 || w*h > 1_000_000 {
		return "", errors.New("icon dimensions exceed limits")
	}
	configBounds := image.Rect(0, 0, 64, 64)
	canvas := image.NewNRGBA(configBounds)
	scale := 64.0 / float64(max(w, h))
	destW := max(1, int(float64(w)*scale))
	destH := max(1, int(float64(h)*scale))
	offsetX, offsetY := (64-destW)/2, (64-destH)/2
	for y := 0; y < destH; y++ {
		sy := bounds.Min.Y + min(h-1, y*h/destH)
		for x := 0; x < destW; x++ {
			sx := bounds.Min.X + min(w-1, x*w/destW)
			canvas.Set(offsetX+x, offsetY+y, img.At(sx, sy))
		}
	}
	var encoded bytes.Buffer
	if err := png.Encode(&encoded, canvas); err != nil {
		return "", err
	}
	if encoded.Len() > 24<<10 {
		return "", errors.New("normalized icon exceeds limit")
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(encoded.Bytes()), nil
}

func normalizeBookmarkIconData(value string) (string, bool) {
	if value == "" {
		return "", true
	}
	const prefix = "data:image/png;base64,"
	if !strings.HasPrefix(value, prefix) || len(value) > maxBookmarkIconDataBytes {
		return "", false
	}
	data, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(value, prefix))
	if err != nil || len(data) == 0 || len(data) > 32<<10 {
		return "", false
	}
	config, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.Width < 1 || config.Height < 1 || config.Width > 512 || config.Height > 512 || config.Width*config.Height > 262_144 {
		return "", false
	}
	img, err := png.Decode(bytes.NewReader(data))
	if err != nil {
		return "", false
	}
	normalized, err := encodeBookmarkIconPNG(img)
	return normalized, err == nil
}

func normalizeDicebearBookmarkSeed(seed string) (string, error) {
	if len(seed) == 32 {
		if _, err := hex.DecodeString(seed); err == nil {
			return strings.ToLower(seed), nil
		}
	}
	var random [16]byte
	if _, err := cryptorand.Read(random[:]); err != nil {
		return "", errors.New("could not create a private DiceBear seed")
	}
	return hex.EncodeToString(random[:]), nil
}

func dicebearPlanetsIconURL(seed string) string {
	query := url.Values{}
	query.Set("size", "64")
	query.Set("seed", seed)
	return "https://api.dicebear.com/10.x/planets/png?" + query.Encode()
}

// ---- 网络访问：经宿主 http_fetch（任意公网主机 "*" 与 api.dicebear.com） ----

// errIconTimeout 对应原版的提取超时（上下文到期）。
var errIconTimeout = errors.New("icon extraction timed out")

// 与原版一致：页面与图标整体 11 秒、DiceBear 8 秒预算。
const (
	iconExtractBudget  = 11 * time.Second
	iconDicebearBudget = 8 * time.Second
)

type iconDeadline time.Time

func (d iconDeadline) remaining() (int, error) {
	left := time.Until(time.Time(d))
	if left <= 100*time.Millisecond {
		return 0, errIconTimeout
	}
	return int(min(left, 8*time.Second) / time.Millisecond), nil
}

// fetchBookmarkURL 读取远端资源；响应超过 limit 时按原版视为失败，但仍返回重定向后的最终地址。
func fetchBookmarkURL(deadline iconDeadline, raw string, limit int) ([]byte, *url.URL, error) {
	u, ok := safeBookmarkFetchURL(raw)
	if !ok {
		return nil, nil, errors.New("unsafe icon URL")
	}
	timeout, err := deadline.remaining()
	if err != nil {
		return nil, nil, err
	}
	response, err := appkit.HTTPFetch(appkit.HTTPRequest{
		Method: "GET",
		URL:    u.String(),
		Headers: map[string]string{
			"User-Agent": "Favorites Icon Fetcher/1.0",
			"Accept":     "text/html,image/png,image/jpeg,image/gif,image/x-icon,image/vnd.microsoft.icon,*/*;q=0.2",
		},
		TimeoutMS: timeout,
		MaxBytes:  limit,
	})
	if err != nil {
		// 整体预算用尽时按超时处理（宿主超时为 CodeTimeout）。
		var hostErr *appkit.HostError
		if errors.As(err, &hostErr) && hostErr.Code == appkit.CodeTimeout {
			if _, left := deadline.remaining(); left != nil {
				return nil, nil, errIconTimeout
			}
		}
		return nil, nil, err
	}
	final := u
	if response.FinalURL != "" {
		if parsed, err := url.Parse(response.FinalURL); err == nil {
			final = parsed
		}
	}
	if response.Truncated {
		return nil, final, errors.New("remote response too large")
	}
	if response.Status < 200 || response.Status >= 300 {
		return nil, final, fmt.Errorf("remote status %d", response.Status)
	}
	return response.Body, final, nil
}

func extractBookmarkIcon(raw string) (string, error) {
	pageURL, ok := safeBookmarkFetchURL(raw)
	if !ok {
		return "", errors.New("unsafe or unsupported URL")
	}
	deadline := iconDeadline(time.Now().Add(iconExtractBudget))
	pageData, finalURL, err := fetchBookmarkURL(deadline, pageURL.String(), maxBookmarkPageFetchSize)
	if errors.Is(err, errIconTimeout) {
		return "", err
	}
	if finalURL != nil {
		pageURL = finalURL
	}
	for _, candidate := range bookmarkIconCandidates(pageURL, pageData) {
		if _, err := deadline.remaining(); err != nil {
			return "", err
		}
		data, _, err := fetchBookmarkURL(deadline, candidate, maxBookmarkIconFetchSize)
		if err != nil {
			if errors.Is(err, errIconTimeout) {
				return "", err
			}
			continue
		}
		img, err := decodeBookmarkIconImage(data)
		if err != nil {
			continue
		}
		if icon, err := encodeBookmarkIconPNG(img); err == nil {
			return icon, nil
		}
	}
	return "", errors.New("no supported site icon found")
}

func generateDicebearBookmarkIcon(seed string) (string, error) {
	seed, err := normalizeDicebearBookmarkSeed(seed)
	if err != nil {
		return "", err
	}
	deadline := iconDeadline(time.Now().Add(iconDicebearBudget))
	data, _, err := fetchBookmarkURL(deadline, dicebearPlanetsIconURL(seed), maxBookmarkIconFetchSize)
	if err != nil {
		if errors.Is(err, errIconTimeout) {
			return "", err
		}
		return "", fmt.Errorf("fetch DiceBear Planets icon: %w", err)
	}
	img, err := decodeBookmarkIconImage(data)
	if err != nil {
		return "", fmt.Errorf("decode DiceBear Planets icon: %w", err)
	}
	return encodeBookmarkIconPNG(img)
}

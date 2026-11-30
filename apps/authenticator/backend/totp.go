package main

import (
	"crypto/hmac"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/sha512"
	"encoding/base32"
	"encoding/binary"
	"errors"
	"fmt"
	"hash"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

type enrollment struct {
	Name      string `json:"name"`
	SiteURL   string `json:"siteUrl,omitempty"`
	Account   string `json:"account,omitempty"`
	Seed      []byte `json:"seed"`
	Algorithm string `json:"algorithm"`
	Digits    int    `json:"digits"`
	Period    int    `json:"period"`
}

func normalizeDetails(siteURL, account string) (string, string, error) {
	siteURL = strings.TrimSpace(siteURL)
	account = strings.TrimSpace(account)
	if utf8.RuneCountInString(account) > 100 || strings.ContainsFunc(account, unicode.IsControl) {
		return "", "", errors.New("账号名最多 100 字，且不能包含控制字符")
	}
	if siteURL != "" {
		parsed, err := url.Parse(siteURL)
		if len(siteURL) > 2048 || strings.ContainsFunc(siteURL, unicode.IsControl) || err != nil ||
			(parsed.Scheme != "https" && parsed.Scheme != "http") || parsed.Hostname() == "" || parsed.User != nil ||
			parsed.RawQuery != "" || parsed.ForceQuery || parsed.Fragment != "" || strings.Contains(siteURL, "#") {
			return "", "", errors.New("请填写 HTTP 或 HTTPS 站点地址，去除账号密码、查询参数和片段")
		}
		siteURL = parsed.String()
	}
	return siteURL, account, nil
}

var base32Unpadded = base32.StdEncoding.WithPadding(base32.NoPadding)

func validEnrollmentName(name string) bool {
	return utf8.RuneCountInString(name) <= 100 && !strings.ContainsFunc(name, unicode.IsControl)
}

func parseEnrollment(name, source string) (enrollment, error) {
	entry := enrollment{Name: strings.TrimSpace(name), Algorithm: "SHA1", Digits: 6, Period: 30}
	source = strings.TrimSpace(source)
	if strings.Contains(source, "://") {
		uri, err := url.Parse(source)
		if err != nil || !strings.EqualFold(uri.Scheme, "otpauth") || !strings.EqualFold(uri.Host, "totp") ||
			uri.User != nil || uri.Fragment != "" || uri.Path == "" || uri.Path == "/" {
			return entry, errors.New("请使用标准 TOTP 二维码或 otpauth://totp 链接")
		}
		params, err := url.ParseQuery(uri.RawQuery)
		if err != nil || len(params["secret"]) != 1 {
			return entry, errors.New("TOTP 链接缺少有效的密钥")
		}
		for _, key := range []string{"issuer", "algorithm", "digits", "period"} {
			if len(params[key]) > 1 {
				return entry, errors.New("TOTP 链接包含重复参数")
			}
		}
		source = params.Get("secret")
		if entry.Name == "" {
			entry.Name = strings.TrimSpace(strings.TrimPrefix(uri.Path, "/"))
			if issuer := strings.TrimSpace(params.Get("issuer")); issuer != "" && !strings.Contains(entry.Name, ":") {
				entry.Name = issuer + ": " + entry.Name
			}
		}
		if algorithm := params.Get("algorithm"); algorithm != "" {
			entry.Algorithm = strings.ToUpper(algorithm)
		}
		if digits := params.Get("digits"); digits != "" {
			entry.Digits, _ = strconv.Atoi(digits)
		}
		if period := params.Get("period"); period != "" {
			entry.Period, _ = strconv.Atoi(period)
		}
	}
	if !validEnrollmentName(entry.Name) {
		return entry, errors.New("口令名称最多 100 字，且不能包含控制字符")
	}
	if entry.hash() == nil || (entry.Digits != 6 && entry.Digits != 8) || entry.Period < 5 || entry.Period > 300 {
		return entry, errors.New("TOTP 的算法、位数或刷新周期不受支持")
	}
	source = strings.ToUpper(strings.Map(func(r rune) rune {
		if unicode.IsSpace(r) || r == '-' {
			return -1
		}
		return r
	}, source))
	unpadded := strings.TrimRight(source, "=")
	var err error
	entry.Seed, err = base32Unpadded.DecodeString(unpadded)
	if err != nil || len(entry.Seed) < 10 || len(entry.Seed) > 128 || base32Unpadded.EncodeToString(entry.Seed) != unpadded ||
		(source != unpadded && base32.StdEncoding.EncodeToString(entry.Seed) != source) {
		return entry, errors.New("请输入有效的 Base32 密钥")
	}
	return entry, nil
}

func (e enrollment) hash() func() hash.Hash {
	switch e.Algorithm {
	case "SHA1":
		return sha1.New
	case "SHA256":
		return sha256.New
	case "SHA512":
		return sha512.New
	default:
		return nil
	}
}

// RFC 6238 uses the HOTP dynamic truncation of the current time step.
func (e enrollment) codeAt(now time.Time) (string, int64) {
	period := int64(e.Period)
	step := now.Unix() / period
	var counter [8]byte
	binary.BigEndian.PutUint64(counter[:], uint64(step))
	mac := hmac.New(e.hash(), e.Seed)
	mac.Write(counter[:])
	digest := mac.Sum(nil)
	offset := digest[len(digest)-1] & 15
	number := binary.BigEndian.Uint32(digest[offset:]) & 0x7fffffff
	modulus := uint32(1000000)
	if e.Digits == 8 {
		modulus = 100000000
	}
	return fmt.Sprintf("%0*d", e.Digits, number%modulus), (step+1)*period*1000 - now.UnixMilli()
}

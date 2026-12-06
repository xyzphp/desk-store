package build

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/xyzphp/desk-store/pkg/appspec"
)

// ExternalApp pins a public publisher identity reviewed by the store maintainers.
type ExternalApp struct {
	Slug       string              `json:"slug"`
	Repository string              `json:"repository"`
	StoreID    string              `json:"storeId"`
	DataURL    string              `json:"dataURL"`
	Keys       []appspec.PublicKey `json:"keys"`
}

func (source ExternalApp) validate() error {
	if !appspec.ValidSlug(source.Slug) || !appspec.ValidSlug(source.StoreID) || len(source.Keys) == 0 {
		return errors.New("需要有效的 slug、storeId 和已核对的公钥")
	}
	_, _, repository, pages, err := appspec.ParseGitHubRepository(source.Repository)
	if err != nil || repository != source.Repository {
		return errors.New("repository 必须是规范的 GitHub 仓库地址")
	}
	base, err := url.Parse(source.DataURL)
	if err != nil || base.Scheme != "https" || base.User != nil || base.RawQuery != "" || base.Fragment != "" ||
		base.RawPath != "" || !strings.HasSuffix(source.DataURL, "/") || len(source.DataURL) > 512 {
		return errors.New("dataURL 必须是无凭据的 HTTPS 数据目录")
	}
	if source.DataURL != pages+"api/v1/" {
		prefix := repository + "/releases/download/"
		tag, ok := strings.CutPrefix(strings.TrimSuffix(source.DataURL, "/"), prefix)
		if !ok || tag == "" || strings.ContainsAny(tag, "/\\") || tag == "." || tag == ".." {
			return errors.New("dataURL 必须属于该仓库的 Pages api/v1/ 或 Release 附件目录")
		}
	}
	seen := map[string]bool{}
	for _, key := range source.Keys {
		if _, err := appspec.ParsePublicKey(key); err != nil {
			return err
		}
		if seen[key.ID] {
			return errors.New("外部来源公钥重复")
		}
		seen[key.ID] = true
	}
	return nil
}

func (source ExternalApp) resolve(reference string) (*url.URL, error) {
	base, _ := url.Parse(source.DataURL)
	relative, err := url.Parse(reference)
	if err != nil || relative.IsAbs() || relative.Host != "" || relative.RawQuery != "" || relative.Fragment != "" ||
		relative.RawPath != "" || relative.Path == "" || strings.HasPrefix(relative.Path, "/") ||
		strings.ContainsAny(reference, "\\\r\n\x00") || path.Clean(relative.Path) != relative.Path ||
		strings.HasPrefix(relative.Path, "../") {
		return nil, errors.New("外部来源资源必须是数据目录内的相对路径")
	}
	// Release attachments are flat even when the catalog uses standard api/v1 paths.
	if base.Host == "github.com" {
		relative.Path = path.Base(relative.Path)
	}
	return base.ResolveReference(relative), nil
}

func checkExternalTarget(ctx context.Context, target *url.URL, originalHost string) error {
	if target.Scheme != "https" || target.User != nil || target.Port() != "" ||
		(target.Hostname() != originalHost && !(originalHost == "github.com" &&
			slices.Contains([]string{"release-assets.githubusercontent.com", "objects.githubusercontent.com"}, target.Hostname()))) {
		return errors.New("外部来源跳转到未允许的地址")
	}
	proxy, err := http.ProxyFromEnvironment(&http.Request{URL: target})
	if err != nil {
		return errors.New("外部来源代理配置无效")
	}
	if proxy != nil {
		// HTTPS 代理通过 CONNECT 解析目标域名，目标仍受上面的官方域名白名单约束。
		return nil
	}
	addresses, err := net.DefaultResolver.LookupIPAddr(ctx, target.Hostname())
	if err != nil || len(addresses) == 0 {
		return errors.New("无法解析外部来源地址")
	}
	for _, address := range addresses {
		if !address.IP.IsGlobalUnicast() || address.IP.IsPrivate() || address.IP.IsLoopback() || address.IP.IsLinkLocalUnicast() {
			return errors.New("外部来源地址必须是公网地址")
		}
	}
	return nil
}

func (source ExternalApp) read(reference string, limit int) ([]byte, error) {
	target, err := source.resolve(reference)
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	data, err := readExternalURL(ctx, target, limit)
	if err != nil {
		return nil, fmt.Errorf("读取外部来源 %s：%w", reference, err)
	}
	return data, nil
}

func readExternalURL(ctx context.Context, target *url.URL, limit int) ([]byte, error) {
	if err := checkExternalTarget(ctx, target, target.Hostname()); err != nil {
		return nil, err
	}
	client := &http.Client{
		Timeout: 30 * time.Second,
		CheckRedirect: func(request *http.Request, via []*http.Request) error {
			if len(via) >= 5 {
				return errors.New("外部来源跳转次数过多")
			}
			return checkExternalTarget(request.Context(), request.URL, target.Hostname())
		},
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, target.String(), nil)
	if err != nil {
		return nil, err
	}
	if target.Hostname() == "api.github.com" {
		request.Header.Set("Accept", "application/vnd.github+json")
	}
	request.Header.Set("User-Agent", "desk-store-catalog")
	response, err := client.Do(request)
	if err != nil {
		return nil, errors.New("读取外部来源失败")
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("读取外部来源失败，HTTP %d", response.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, int64(limit)+1))
	if err != nil {
		return nil, err
	}
	if len(data) > limit {
		return nil, errors.New("外部来源超过大小限制")
	}
	return data, nil
}

func (source ExternalApp) readJSON(reference string, limit int, target any) error {
	data, err := source.read(reference, limit)
	if err != nil {
		return err
	}
	if err := json.Unmarshal(data, target); err != nil {
		return fmt.Errorf("外部来源 %s 的 JSON 无效", reference)
	}
	return nil
}

func (source ExternalApp) load() (appspec.AppDetail, error) {
	var info appspec.StoreInfo
	if err := source.readJSON("store.json", 64<<10, &info); err != nil {
		return appspec.AppDetail{}, err
	}
	if info.Schema != appspec.CatalogSchema || info.ID != source.StoreID || info.Scope != appspec.StoreScopeApp ||
		info.Repository != source.Repository || info.Access != "public" {
		return appspec.AppDetail{}, errors.New("外部来源身份与登记信息不符")
	}
	for _, key := range source.Keys {
		if !slices.Contains(info.Keys, key) {
			return appspec.AppDetail{}, errors.New("登记公钥与来源公布的公钥不符")
		}
	}
	var index appspec.Index
	if err := source.readJSON("index.json", 4<<20, &index); err != nil {
		return appspec.AppDetail{}, err
	}
	if index.Schema != appspec.CatalogSchema || len(index.Apps) != 1 || index.Apps[0].Slug != source.Slug {
		return appspec.AppDetail{}, errors.New("外部来源索引必须恰好包含登记的应用")
	}
	var detail appspec.AppDetail
	if err := source.readJSON("apps/"+source.Slug+".json", 2<<20, &detail); err != nil {
		return detail, err
	}
	if detail.Schema != appspec.CatalogSchema || detail.Slug != source.Slug ||
		detail.LatestVersion != index.Apps[0].LatestVersion || detail.Withdrawn != index.Apps[0].Withdrawn {
		return detail, errors.New("外部应用详情与索引不符")
	}
	seen := map[string]bool{}
	latest := ""
	for _, version := range detail.Versions {
		if !appspec.ValidVersion(version.Version) || seen[version.Version] || version.Signature == nil {
			return detail, errors.New("外部版本号无效、重复或缺少签名")
		}
		seen[version.Version] = true
		if _, err := time.Parse(time.RFC3339, version.PublishedAt); err != nil || len(version.Changelog) > 64<<10 {
			return detail, errors.New("外部版本发布时间无效或更新日志过大")
		}
		if err := appspec.Verify(source.Keys, version.Record(source.StoreID, source.Slug), *version.Signature); err != nil {
			return detail, err
		}
		if !version.Yanked && (latest == "" || appspec.CompareVersions(version.Version, latest) > 0) {
			latest = version.Version
		}
	}
	if latest != detail.LatestVersion || len(detail.Versions) == 0 {
		return detail, errors.New("外部来源的最新版本与可安装版本不符")
	}
	meta, err := json.Marshal(appspec.Meta{
		Summary: detail.Summary, Category: detail.Category, Tags: detail.Tags, Authors: detail.Authors,
		License: detail.License, Homepage: detail.Homepage, Repository: detail.Repository,
		Pricing: detail.Pricing, PricingURL: detail.PricingURL,
	})
	if err != nil {
		return detail, err
	}
	if _, err := appspec.ParseMeta(meta); err != nil {
		return detail, err
	}
	if len(detail.Description) > 64<<10 || len(detail.Screenshots) > appspec.MaxScreenshots {
		return detail, errors.New("外部应用介绍或截图数量超过限制")
	}
	return detail, nil
}

func buildExternalApp(source ExternalApp, prior *appspec.AppDetail, options Options, apiDir string) (appspec.AppDetail, *NewVersion, error) {
	detail, err := source.load()
	if err != nil {
		return detail, nil, err
	}
	detail.Authors = source.authors(detail.Authors)
	if prior != nil && prior.ExternalSource != nil &&
		(prior.ExternalSource.StoreID != source.StoreID || prior.ExternalSource.Repository != source.Repository) {
		return detail, nil, errors.New("已收录应用的发布方身份已改变")
	}
	detail.ExternalSource = &appspec.ExternalSource{
		Repository: source.Repository, StoreID: source.StoreID, DataURL: source.DataURL, Keys: source.Keys,
		Downloads: source.downloads(detail.Versions),
	}
	if detail.ExternalSource.Downloads == nil && prior != nil && prior.ExternalSource != nil {
		detail.ExternalSource.Downloads = prior.ExternalSource.Downloads
	}
	// 发布方的撤回标记同步到已收录的历史，不删除历史签名。
	if prior != nil {
		copy := *prior
		copy.Versions = slices.Clone(prior.Versions)
		prior = &copy
		for i := range prior.Versions {
			for _, version := range detail.Versions {
				if version.Version == prior.Versions[i].Version {
					if version.SHA256 != prior.Versions[i].SHA256 || version.Format != prior.Versions[i].Format {
						return detail, nil, errors.New("外部来源修改了已发布版本的安装包")
					}
					prior.Versions[i].Yanked = version.Yanked
				}
			}
		}
	}
	if detail.Withdrawn || detail.LatestVersion == "" {
		if prior == nil {
			return detail, nil, errors.New("外部应用已下架或没有可安装版本，不能首次收录")
		}
		detail.Versions = prior.Versions
		detail.Withdrawn = true
		detail.Icon, detail.Screenshots = "", []string{}
		return detail, nil, nil
	}
	var published *appspec.Version
	for i := range detail.Versions {
		if detail.Versions[i].Version == detail.LatestVersion {
			if published != nil {
				return detail, nil, errors.New("外部来源版本重复")
			}
			published = &detail.Versions[i]
		}
	}
	if published == nil || published.Yanked || published.Signature == nil || !appspec.ValidVersion(published.Version) {
		return detail, nil, errors.New("外部来源缺少可安装的签名版本")
	}
	if err := appspec.Verify(source.Keys, published.Record(source.StoreID, source.Slug), *published.Signature); err != nil {
		return detail, nil, err
	}
	limits, ok := appspec.LimitsFor(published.Format)
	if !ok || published.Size <= 0 || published.Size > limits.CompressedSize ||
		(published.Entitlement != "" && published.Entitlement != appspec.EntitlementNone) {
		return detail, nil, errors.New("外部安装包格式、大小或授权要求不支持")
	}
	zipData, err := source.read(published.URL, limits.CompressedSize)
	if err != nil {
		return detail, nil, err
	}
	if len(zipData) != published.Size || appspec.SHA256(zipData) != published.SHA256 {
		return detail, nil, errors.New("外部安装包大小或 SHA-256 不匹配")
	}
	pkg, err := appspec.ParseZip(zipData)
	if err != nil {
		return detail, nil, err
	}
	if pkg.Manifest.Slug != source.Slug || pkg.Manifest.Version != published.Version || pkg.Manifest.Format != published.Format {
		return detail, nil, errors.New("外部安装包清单与签名版本不符")
	}
	versions, created, err := externalVersions(source, prior, *published, pkg, options)
	if err != nil {
		return detail, nil, err
	}
	fileName := source.Slug + "-" + published.Version + ".zip"
	if err := os.WriteFile(filepath.Join(apiDir, "packages", fileName), zipData, 0o644); err != nil {
		return detail, nil, err
	}
	assetDir := filepath.Join(apiDir, "assets", source.Slug)
	if err := os.MkdirAll(assetDir, 0o755); err != nil {
		return detail, nil, err
	}
	icon, _ := pkg.File(pkg.Manifest.Icon)
	if err := os.MkdirAll(filepath.Dir(filepath.Join(assetDir, pkg.Manifest.Icon)), 0o755); err != nil {
		return detail, nil, err
	}
	if err := os.WriteFile(filepath.Join(assetDir, pkg.Manifest.Icon), icon.Content, 0o644); err != nil {
		return detail, nil, err
	}
	detail.Icon = path.Join("assets", source.Slug, pkg.Manifest.Icon)
	for i, reference := range detail.Screenshots {
		name := path.Base(reference)
		if !slices.Contains([]string{".png", ".jpg", ".jpeg", ".webp"}, path.Ext(name)) {
			return detail, nil, errors.New("外部截图格式不支持")
		}
		data, err := source.read(reference, appspec.MaxScreenshotSize)
		if err != nil {
			return detail, nil, err
		}
		target := filepath.Join(assetDir, "screenshots", name)
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return detail, nil, err
		}
		if err := os.WriteFile(target, data, 0o644); err != nil {
			return detail, nil, err
		}
		detail.Screenshots[i] = path.Join("assets", source.Slug, "screenshots", name)
	}
	detail.Name = pkg.Manifest.Name
	detail.Source = source.Repository
	detail.Versions = versions
	return detail, created, nil
}

// Older sources used the repository name and URL as an author placeholder.
func (source ExternalApp) authors(authors []appspec.Author) []appspec.Author {
	owner, repo, repository, _, err := appspec.ParseGitHubRepository(source.Repository)
	if err != nil {
		return authors
	}
	result := slices.Clone(authors)
	for i, author := range result {
		_, _, authorRepository, _, err := appspec.ParseGitHubRepository(author.URL)
		if err == nil && strings.EqualFold(authorRepository, repository) && strings.EqualFold(strings.TrimSpace(author.Name), repo) {
			result[i] = appspec.Author{Name: owner, URL: "https://github.com/" + owner}
		}
	}
	return result
}

func externalVersions(source ExternalApp, prior *appspec.AppDetail, published appspec.Version, pkg *appspec.Package, options Options) ([]appspec.Version, *NewVersion, error) {
	versions := []appspec.Version{}
	if prior != nil {
		versions = append(versions, prior.Versions...)
		if prior.ExternalSource != nil && (prior.ExternalSource.StoreID != source.StoreID || prior.ExternalSource.Repository != source.Repository) {
			return nil, nil, errors.New("已收录应用的发布方身份已改变")
		}
	}
	for i := range versions {
		if !versions[i].Yanked && appspec.CompareVersions(versions[i].Version, published.Version) > 0 {
			return nil, nil, errors.New("外部来源的最新版本发生回退")
		}
	}
	for i := range versions {
		if versions[i].Version == published.Version {
			if versions[i].SHA256 != published.SHA256 || versions[i].Format != published.Format || versions[i].Size != published.Size {
				return nil, nil, errors.New("外部来源修改了已发布版本的安装包")
			}
			return versions, nil, nil
		}
	}
	current := latestVersion(versions)
	if current != nil && appspec.CompareVersions(published.Version, current.Version) <= 0 {
		return nil, nil, errors.New("外部来源的最新版本发生回退")
	}
	manifest := pkg.Manifest
	if backend := manifest.Backend; backend != nil && backend.Storage != nil && backend.Storage.Account && !backend.AccountRows() {
		return nil, nil, errors.New("外部应用的新版本个人数据必须使用 rows 模式")
	}
	migrations := appspec.MigrationDigests(pkg.Files)
	if current != nil {
		var reset []string
		if manifest.Backend.AccountRows() && !slices.Contains(current.Capabilities, "storage.account.rows") {
			reset = appspec.AccountMigrationKeys()
		}
		if err := appspec.CompareMigrations(current.Migrations, migrations, reset...); err != nil {
			return nil, nil, err
		}
	}
	fileName := source.Slug + "-" + published.Version + ".zip"
	tag := source.Slug + "@" + published.Version
	published.URL = path.Join("packages", fileName)
	if options.DownloadBase != "" {
		published.URL = strings.TrimRight(options.DownloadBase, "/") + "/" + url.PathEscape(tag) + "/" + fileName
	}
	published.PublisherSignature, published.Signature = published.Signature, nil
	published.Permissions = manifest.Summarize()
	published.Components, published.Requires = manifest.Components(), requirements(manifest)
	published.Capabilities, published.Migrations = manifest.Capabilities(), migrations
	versions = append(versions, published)
	sort.Slice(versions, func(i, j int) bool { return appspec.CompareVersions(versions[i].Version, versions[j].Version) > 0 })
	created := &NewVersion{Slug: source.Slug, Version: published.Version, Tag: tag, File: path.Join("api/v1/packages", fileName)}
	return versions, created, nil
}

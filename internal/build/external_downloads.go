package build

import (
	"context"
	"encoding/json"
	"net/url"
	"sort"
	"strings"
	"time"

	"github.com/xyzphp/desk-store/pkg/appspec"
)

type githubReleaseAsset struct {
	URL   string `json:"browser_download_url"`
	Count int64  `json:"download_count"`
}

type githubReleaseDownloads struct {
	Draft  bool                 `json:"draft"`
	Assets []githubReleaseAsset `json:"assets"`
}

// Only declared package attachments count. Icons, catalogs and service binaries are excluded.
func (source ExternalApp) downloads(versions []appspec.Version) *appspec.DownloadStats {
	packages := make(map[string]bool)
	tags := make(map[string]bool)
	for _, version := range versions {
		target, err := source.resolve(version.URL)
		if err != nil {
			return nil
		}
		suffix, ok := strings.CutPrefix(target.String(), source.Repository+"/releases/download/")
		if !ok {
			return nil
		}
		tag, asset, ok := strings.Cut(suffix, "/")
		if !ok || tag == "" || asset == "" || strings.Contains(asset, "/") {
			return nil
		}
		packages[target.String()] = true
		tags[tag] = true
	}
	// Keep optional statistics bounded regardless of publisher history length.
	if len(tags) == 0 || len(tags) > 32 {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	repository := strings.TrimPrefix(source.Repository, "https://github.com/")
	ordered := make([]string, 0, len(tags))
	for tag := range tags {
		ordered = append(ordered, tag)
	}
	sort.Strings(ordered)
	var releases []githubReleaseDownloads
	for _, tag := range ordered {
		target, err := url.Parse("https://api.github.com/repos/" + repository + "/releases/tags/" + tag)
		if err != nil {
			return nil
		}
		data, err := readExternalURL(ctx, target, 2<<20)
		if err != nil {
			return nil
		}
		var release githubReleaseDownloads
		if json.Unmarshal(data, &release) != nil || release.Draft {
			return nil
		}
		releases = append(releases, release)
	}
	count, ok := sumPackageDownloads(releases, packages)
	if !ok {
		return nil
	}
	return &appspec.DownloadStats{Count: count, Source: "github-release-assets", UpdatedAt: time.Now().UTC().Format(time.RFC3339)}
}

func sumPackageDownloads(releases []githubReleaseDownloads, packages map[string]bool) (int64, bool) {
	seen := make(map[string]bool)
	var count int64
	for _, release := range releases {
		if release.Draft {
			return 0, false
		}
		for _, asset := range release.Assets {
			if !packages[asset.URL] || seen[asset.URL] {
				continue
			}
			if asset.Count < 0 || asset.Count > (1<<53-1)-count {
				return 0, false
			}
			count += asset.Count
			seen[asset.URL] = true
		}
	}
	return count, len(seen) == len(packages) && len(packages) > 0
}

package build

import (
	"math"
	"testing"
)

func TestPackageDownloadStatistics(t *testing.T) {
	for _, test := range []struct {
		name   string
		assets []githubReleaseAsset
		want   int64
		valid  bool
	}{
		{"packages only", []githubReleaseAsset{{"one.zip", 3}, {"two.zip", 7}, {"icon.svg", 99}, {"service.zip", 50}}, 10, true},
		{"real zero", []githubReleaseAsset{{"one.zip", 0}, {"two.zip", 0}}, 0, true},
		{"duplicate", []githubReleaseAsset{{"one.zip", 3}, {"one.zip", 3}, {"two.zip", 7}}, 10, true},
		{"missing package", []githubReleaseAsset{{"one.zip", 3}}, 3, false},
		{"negative", []githubReleaseAsset{{"one.zip", -1}, {"two.zip", 7}}, 0, false},
		{"overflow", []githubReleaseAsset{{"one.zip", math.MaxInt64}, {"two.zip", 7}}, 0, false},
	} {
		t.Run(test.name, func(t *testing.T) {
			count, valid := sumPackageDownloads([]githubReleaseDownloads{{Assets: test.assets}}, map[string]bool{"one.zip": true, "two.zip": true})
			if count != test.want || valid != test.valid {
				t.Fatalf("got (%d, %v), want (%d, %v)", count, valid, test.want, test.valid)
			}
		})
	}
}

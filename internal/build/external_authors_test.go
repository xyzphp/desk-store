package build

import (
	"reflect"
	"testing"

	"github.com/xyzphp/desk-store/pkg/appspec"
)

func TestExternalAuthorPlaceholder(t *testing.T) {
	source := ExternalApp{Repository: "https://github.com/alice/weather"}
	input := []appspec.Author{
		{Name: " Weather ", URL: "https://github.com/alice/weather.git/"},
		{Name: "Weather Team", URL: source.Repository},
		{Name: "weather", URL: "https://github.com/bob/weather"},
		{Name: "alice", URL: "https://github.com/alice"},
		{Name: "weather"},
	}
	original := append([]appspec.Author(nil), input...)
	want := append([]appspec.Author(nil), input...)
	want[0] = appspec.Author{Name: "alice", URL: "https://github.com/alice"}
	if got := source.authors(input); !reflect.DeepEqual(got, want) {
		t.Fatalf("got %#v, want %#v", got, want)
	}
	if !reflect.DeepEqual(input, original) {
		t.Fatal("normalization must not mutate publisher metadata")
	}
	if got := source.authors(nil); got != nil {
		t.Fatal("missing authors must remain absent")
	}
	source.Repository = "https://example.com/weather"
	if got := source.authors(input); !reflect.DeepEqual(got, input) {
		t.Fatal("unsupported repositories must retain declared authors")
	}
}

package appspec

import (
	"strings"
	"testing"
)

func TestDockerDeploymentLimits(t *testing.T) {
	d := Deployment{Kind: "docker", Image: "docker.io/example/demo@sha256:" + strings.Repeat("b", 64), Port: 8080, Volumes: []DeploymentVolume{{Name: "data", Target: "/data"}}}
	if err := d.Validate(); err != nil {
		t.Fatal(err)
	}
	for _, v := range []DeploymentVolume{{Name: "cache", Target: "/data/sub"}, {Name: "data", Target: "/config"}, {Name: "other", Target: "/var/run"}, {Name: "other", Target: "/data/../etc"}} {
		bad := d
		bad.Volumes = append(bad.Volumes, v)
		if bad.Validate() == nil {
			t.Fatal(v)
		}
	}
}

func TestCompanionServiceScope(t *testing.T) {
	image := "docker.io/example/demo@sha256:" + strings.Repeat("a", 64)
	svc := DeploymentService{ID: "cache", Image: image, Parameters: []string{"CACHE_KEY"}}
	d := Deployment{Kind: "docker", Image: image, Port: 8080, Parameters: []DeploymentParameter{{Name: "CACHE_KEY", Label: "Cache"}}, Services: []DeploymentService{svc}}
	if err := d.Validate(); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []DeploymentService{svc, {ID: "main", Image: image}, {ID: "other", Image: image, Parameters: []string{"SECRET"}}, {ID: "other", Image: "docker.io/example/demo:latest"}} {
		copy := d
		copy.Services = append(copy.Services, bad)
		if copy.Validate() == nil || d.Equal(copy) {
			t.Fatal(bad)
		}
	}
}

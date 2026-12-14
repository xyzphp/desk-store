package appspec

import (
	"strings"
	"testing"
)

func TestBackgroundContract(t *testing.T) {
	d := Deployment{Kind: "docker", Image: "docker.io/example/demo@sha256:" + strings.Repeat("a", 64), Port: 5432, Background: true, RunAs: 999}
	if err := d.Validate(); err != nil {
		t.Fatal(err)
	}
	other := d
	other.Background = false
	if other.Equal(d) {
		t.Fatal("service kind changed after preview")
	}
	other = d
	other.RunAs = 1
	if other.Validate() == nil || other.Equal(d) {
		t.Fatal("unexpected service user")
	}
	d.HealthPath = "/"
	if d.Validate() == nil {
		t.Fatal("HTTP health on TCP service")
	}
}
func TestDeploymentDependencies(t *testing.T) {
	d := Deployment{Services: []DeploymentService{{ID: "api", DependsOn: []string{"db"}}, {ID: "db", WaitHealthy: true}}}
	order, err := d.ServiceOrder()
	if err != nil || len(order) != 2 || order[0].ID != "db" {
		t.Fatal(order, err)
	}
	for _, bad := range [][]string{{"api"}, {"unknown"}, {"db"}, {"api", "api"}} {
		d.Services[1].DependsOn = bad
		if _, err = d.ServiceOrder(); err == nil {
			t.Fatal("invalid dependency accepted", bad)
		}
	}
}

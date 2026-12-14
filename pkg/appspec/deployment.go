package appspec

import (
	"errors"
	"regexp"
	"slices"
	"strings"
)

type DeploymentParameter struct {
	Name     string `json:"name"`
	Label    string `json:"label"`
	Required bool   `json:"required,omitempty"`
	Secret   bool   `json:"secret,omitempty"`
}
type DeploymentVolume struct {
	Name   string `json:"name"`
	Target string `json:"target"`
}
type DeploymentService struct {
	DependsOn   []string           `json:"dependsOn,omitempty"`
	WaitHealthy bool               `json:"waitHealthy,omitempty"`
	Volumes     []DeploymentVolume `json:"volumes,omitempty"`
	ID          string             `json:"id"`
	Image       string             `json:"image"`
	Parameters  []string           `json:"parameters,omitempty"`
}
type Deployment struct {
	Background         bool                  `json:"background,omitempty"`
	RunAs              int                   `json:"runAs,omitempty"`
	Services           []DeploymentService   `json:"services,omitempty"`
	Parameters         []DeploymentParameter `json:"parameters,omitempty"`
	Volumes            []DeploymentVolume    `json:"volumes,omitempty"`
	HealthPath         string                `json:"healthPath,omitempty"`
	RollbackCompatible bool                  `json:"rollbackCompatible,omitempty"`

	Platforms []string `json:"platforms,omitempty"`
	Kind      string   `json:"kind"`
	Image     string   `json:"image"`
	Port      int      `json:"port"`
}

var dockerImage = regexp.MustCompile(`^docker\.io/[a-z0-9][a-z0-9_-]*/[a-z0-9][a-z0-9_.-]*@sha256:[0-9a-f]{64}$`)

var envKey = regexp.MustCompile("^[A-Z][A-Z0-9_]{0,63}$")
var volumeKey = regexp.MustCompile("^[a-z][a-z0-9-]{0,31}$")
var dataPath = regexp.MustCompile("^/(data|var/lib|var/cache|app/data|config)(/[a-zA-Z0-9_-]+)*$")
var healthPath = regexp.MustCompile("^/([a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]*$")

func (d Deployment) HasDependencies() bool {
	for _, s := range d.Services {
		if len(s.DependsOn) > 0 || s.WaitHealthy {
			return true
		}
	}
	return false
}

// Stable topological order also supports dependencies declared later in the manifest.
func (d Deployment) ServiceOrder() ([]DeploymentService, error) {
	var out []DeploymentService
	ready := map[string]bool{}
	for len(out) < len(d.Services) {
		before := len(out)
		for _, s := range d.Services {
			if ready[s.ID] {
				continue
			}
			ok := true
			for i, k := range s.DependsOn {
				if slices.Contains(s.DependsOn[:i], k) {
					return nil, errors.New("重复的服务依赖")
				}
				if !ready[k] {
					ok = false
				}
			}
			if ok {
				out = append(out, s)
				ready[s.ID] = true
			}
		}
		if len(out) == before {
			return nil, errors.New("服务依赖缺失或存在循环")
		}
	}
	return out, nil
}
func (d Deployment) StatefulServices() bool {
	for _, svc := range d.Services {
		if len(svc.Volumes) > 0 {
			return true
		}
	}
	return false
}
func (d Deployment) Configurable() bool {
	return d.Background || d.RunAs != 0 || len(d.Services)+len(d.Parameters)+len(d.Volumes) > 0 || d.HealthPath != "" || d.RollbackCompatible
}
func (d Deployment) Validate() error {
	if d.Background && d.HealthPath != "" || d.RunAs != 0 && (d.RunAs < 101 || d.RunAs > 65534) {
		return errors.New("invalid Docker background health path or runAs")
	}
	if len(d.Parameters) > 24 || len(d.Volumes) > 8 || len(d.HealthPath) > 128 || d.HealthPath != "" && !healthPath.MatchString(d.HealthPath) {
		return errors.New("invalid Docker deployment limits or health path")
	}
	seen := map[string]bool{}
	for _, p := range d.Parameters {
		if !envKey.MatchString(p.Name) || seen[p.Name] || strings.HasPrefix(p.Name, "LD_") || p.Name == "PATH" || strings.TrimSpace(p.Label) == "" || len(p.Label) > 128 || strings.ContainsAny(p.Label, "\r\n\x00") {
			return errors.New("invalid Docker parameter")
		}
		seen[p.Name] = true
	}
	if len(d.Services) > 3 {
		return errors.New("最多支持三个辅助服务")
	}
	if _, err := d.ServiceOrder(); err != nil {
		return err
	}
	services := map[string]bool{"main": true, "localhost": true}
	for _, svc := range d.Services {
		if !volumeKey.MatchString(svc.ID) || strings.HasSuffix(svc.ID, "-") || services[svc.ID] || len(svc.Image) > 256 || !dockerImage.MatchString(svc.Image) || len(svc.Parameters) > len(d.Parameters) {
			return errors.New("无效的辅助服务名称或镜像")
		}
		services[svc.ID] = true
		if len(svc.Volumes) > 0 {
			check := Deployment{Image: svc.Image, Kind: "docker", Port: 1024, Volumes: svc.Volumes}
			if err := check.Validate(); err != nil {
				return err
			}
		}
		for i, key := range svc.Parameters {
			if !seen[key] || slices.Contains(svc.Parameters[:i], key) {
				return errors.New("辅助服务引用了未声明或重复的参数")
			}
		}
	}
	for i, v := range d.Volumes {
		if !volumeKey.MatchString(v.Name) || seen[v.Name] || len(v.Target) > 128 || !dataPath.MatchString(v.Target) {
			return errors.New("invalid Docker volume")
		}
		seen[v.Name] = true
		for _, other := range d.Volumes[:i] {
			if strings.HasPrefix(v.Target+"/", other.Target+"/") || strings.HasPrefix(other.Target+"/", v.Target+"/") {
				return errors.New("overlapping Docker volumes")
			}
		}
	}
	for i, p := range d.Platforms {
		if (p != "linux/amd64" && p != "linux/arm64") || slices.Contains(d.Platforms[:i], p) {
			return errors.New("deployment.platforms 仅支持 linux/amd64、linux/arm64 且不得重复")
		}
	}
	if d.Kind != "docker" || len(d.Image) > 256 || !dockerImage.MatchString(d.Image) || d.Port < 1024 || d.Port > 65535 {
		return errors.New("deployment 需要 Docker Hub 镜像、固定 sha256 摘要和 1024–65535 端口")
	}
	return nil
}
func (d Deployment) Equal(other Deployment) bool {
	if !slices.EqualFunc(d.Services, other.Services, func(a, b DeploymentService) bool {
		return a.WaitHealthy == b.WaitHealthy && slices.Equal(a.DependsOn, b.DependsOn) && slices.Equal(a.Volumes, b.Volumes) && a.ID == b.ID && a.Image == b.Image && slices.Equal(a.Parameters, b.Parameters)
	}) {
		return false
	}
	return d.Background == other.Background && d.RunAs == other.RunAs && d.Kind == other.Kind && d.Image == other.Image && d.Port == other.Port && slices.Equal(d.Platforms, other.Platforms) && slices.Equal(d.Parameters, other.Parameters) && slices.Equal(d.Volumes, other.Volumes) && d.HealthPath == other.HealthPath && d.RollbackCompatible == other.RollbackCompatible
}

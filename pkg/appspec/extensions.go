package appspec

import (
	"errors"
	"regexp"
	"slices"
)

type CLIExport struct {
	Key     string `json:"key"`
	Kind    string `json:"kind"`
	Package string `json:"package"`
	Version string `json:"version"`
}
type PluginExport struct {
	Key    string   `json:"key"`
	Skills []string `json:"skills,omitempty"`
	CLI    []string `json:"cli,omitempty"`
	MCP    bool     `json:"mcp,omitempty"`
}

var exportName = regexp.MustCompile(`^[a-z][a-z0-9-]{1,31}$`)
var exportVersion = regexp.MustCompile(`^[0-9]+\.[0-9]+\.[0-9]+$`)
var npmExport = regexp.MustCompile(`^(@[a-z0-9][a-z0-9._~-]*/)?[a-z0-9][a-z0-9._~-]*$`)
var pythonExport = regexp.MustCompile(`^[A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?$`)

func (m Manifest) validateExports() error {
	if m.CLI == nil && m.Plugins == nil {
		return nil
	}
	invalid := errors.New("扩展声明无效，请核对固定版本、唯一键和包内引用")
	if !exportVersion.MatchString(m.Version) || len(m.Version) > 24 || len(m.CLI) > 16 || len(m.Plugins) > 16 ||
		m.CLI != nil && len(m.CLI) == 0 || m.Plugins != nil && len(m.Plugins) == 0 {
		return invalid
	}
	commands := map[string]bool{}
	for _, c := range m.CLI {
		if len(m.Slug+"/"+c.Key+"@"+m.Version) > 80 || !exportName.MatchString(c.Key) || commands[c.Key] || !exportVersion.MatchString(c.Version) || len(c.Version) > 64 ||
			!(c.Kind == "npm" && len(c.Package) <= 214 && npmExport.MatchString(c.Package) || c.Kind == "python" && len(c.Package) <= 128 && pythonExport.MatchString(c.Package)) {
			return invalid
		}
		commands[c.Key] = true
	}
	plugins := map[string]bool{}
	for _, p := range m.Plugins {
		if len(m.Slug+"/"+p.Key) > 80 || !exportName.MatchString(p.Key) || plugins[p.Key] || p.MCP && m.MCP == nil || !p.MCP && len(p.Skills)+len(p.CLI) == 0 {
			return invalid
		}
		plugins[p.Key] = true
		seen := map[string]bool{}
		for _, key := range p.CLI {
			if seen[key] || !commands[key] {
				return invalid
			}
			seen[key] = true
		}
		for _, key := range p.Skills {
			if seen["skill/"+key] || !slices.Contains(m.Skills, key) {
				return invalid
			}
			seen["skill/"+key] = true
		}
	}
	return nil
}

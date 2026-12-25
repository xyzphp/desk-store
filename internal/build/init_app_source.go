package build

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/xyzphp/desk-store/pkg/appspec"
)

// InitAppSourceOptions 控制单应用商店仓库（GitHub 单应用来源）的初始化参数。
type InitAppSourceOptions struct {
	Dir         string // 仓库根目录，默认当前目录
	Repository  string // https://github.com/<owner>/<repo> 或 <owner>/<repo>
	Name        string // 显示名称；为空时默认使用仓库名
	Description string // 商店简介
	AppSlug     string // 可选：用于提示信息与简介
	Force       bool   // 为 true 时覆盖已存在的 store.config.json 与工作流文件
}

// InitAppSourceResult 记录生成的文件与派生配置。
type InitAppSourceResult struct {
	StoreID      string
	Repository   string
	Homepage     string
	CreatedFiles []string
}

const singleAppWorkflowTemplate = `name: Publish App Source

# 将单应用源码构建、签名并发布到 GitHub Pages（安装包放在 api/v1/packages/，与数据同域）。
# 前置准备：
#   1. 运行 appcheck keygen，把公钥写入 store.config.json 的 keys；
#   2. 在 GitHub Settings -> Environments 创建受保护环境 store-publish（仅允许 main），写入 Secret DESK_STORE_SIGNING_KEY；
#   3. 在 Settings -> Pages 将发布来源设为 GitHub Actions。
on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: publish-app-source
  cancel-in-progress: false

jobs:
  publish:
    uses: xyzphp/desk-store/.github/workflows/publish-single-app.yml@main
    with:
      apps-dir: apps
      config: store.config.json
      environment: store-publish
    secrets: inherit
`

// InitAppSource 在应用作者仓库中生成单应用商店所需的 store.config.json 与 GitHub Actions 发布工作流。
func InitAppSource(options InitAppSourceOptions) (InitAppSourceResult, error) {
	owner, repo, repoURL, pagesURL, err := appspec.ParseGitHubRepository(options.Repository)
	if err != nil {
		return InitAppSourceResult{}, err
	}
	dir := options.Dir
	if dir == "" {
		dir = "."
	}
	name := strings.TrimSpace(options.Name)
	if name == "" {
		name = repo
	}
	if len([]rune(name)) > 80 {
		return InitAppSourceResult{}, errors.New("名称不能超过 80 个字符")
	}
	slug := strings.TrimSpace(options.AppSlug)
	if slug != "" && !appspec.ValidSlug(slug) {
		return InitAppSourceResult{}, fmt.Errorf("应用标识 %q 无效", slug)
	}
	desc := strings.TrimSpace(options.Description)
	if desc == "" {
		if slug != "" {
			desc = fmt.Sprintf("%s（%s）的单应用签名来源。", name, slug)
		} else {
			desc = fmt.Sprintf("%s 的单应用签名来源。", name)
		}
	}
	storeID := appspec.SingleAppStoreID(owner, repo)
	cfg := Config{
		ID:          storeID,
		Name:        name,
		Description: desc,
		Homepage:    pagesURL,
		Scope:       appspec.StoreScopeApp,
		Repository:  repoURL,
		Access:      "public",
		Keys:        []appspec.PublicKey{},
	}
	created, err := writeSourceFiles(dir, options.Force, cfg, "publish-app.yml", singleAppWorkflowTemplate)
	if err != nil {
		return InitAppSourceResult{}, err
	}
	return InitAppSourceResult{StoreID: storeID, Repository: repoURL, Homepage: pagesURL, CreatedFiles: created}, nil
}

// writeSourceFiles 写入商店配置与发布工作流；未指定覆盖时，任何一个文件已存在都不改动仓库。
func writeSourceFiles(dir string, force bool, cfg Config, workflowName, workflow string) ([]string, error) {
	configPath := filepath.Join(dir, "store.config.json")
	workflowPath := filepath.Join(dir, ".github", "workflows", workflowName)
	files := []string{configPath, workflowPath}
	if !force {
		for _, target := range files {
			if _, err := os.Stat(target); err == nil {
				return nil, fmt.Errorf("%s 已存在（如需覆盖请加 -force）", target)
			}
		}
	}
	if err := os.MkdirAll(filepath.Dir(workflowPath), 0o755); err != nil {
		return nil, err
	}
	if err := writeJSON(configPath, cfg); err != nil {
		return nil, err
	}
	if err := os.WriteFile(workflowPath, []byte(workflow), 0o644); err != nil {
		return nil, err
	}
	return files, nil
}

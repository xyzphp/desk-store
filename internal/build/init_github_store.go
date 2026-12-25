package build

import (
	"errors"
	"fmt"
	"strings"

	"github.com/xyzphp/desk-store/pkg/appspec"
)

// InitGitHubStoreOptions 控制 GitHub 仓库商店的初始化参数。
type InitGitHubStoreOptions struct {
	Dir         string // 仓库根目录，默认当前目录
	Repository  string // https://github.com/<owner>/<repo> 或 <owner>/<repo>
	Name        string // 显示名称；为空时默认使用仓库名
	Description string // 商店简介
	Private     bool   // 私有仓库：读取商店需要只读令牌
	Force       bool   // 为 true 时覆盖已存在的 store.config.json 与工作流文件
}

// InitGitHubStoreResult 记录生成的文件与派生配置。
type InitGitHubStoreResult struct {
	StoreID      string
	Repository   string
	CreatedFiles []string
}

const githubStoreWorkflowTemplate = `name: Publish Store

# 校验、构建并签名 apps/ 下的全部应用，结果发布到本仓库的 store-dist 分支。
# 目标系统直接读取该分支，不需要 GitHub Pages 或服务器；私有仓库读取时需要只读令牌。
# 前置准备：
#   1. 运行 appcheck keygen，把公钥写入 store.config.json 的 keys；
#   2. 在 Settings -> Environments 创建环境 store-publish（仅允许 main），写入 Secret DESK_STORE_SIGNING_KEY。
#      GitHub Free 的私有仓库没有环境密钥，改为写入 Settings -> Secrets and variables -> Actions。
on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: publish-store
  cancel-in-progress: false

jobs:
  publish:
    uses: xyzphp/desk-store/.github/workflows/publish-github-store.yml@main
    with:
      apps-dir: apps
      config: store.config.json
      environment: store-publish
    secrets: inherit
`

// InitGitHubStore 在 GitHub 仓库中生成多应用商店所需的 store.config.json 与发布工作流。
func InitGitHubStore(options InitGitHubStoreOptions) (InitGitHubStoreResult, error) {
	owner, repo, repoURL, _, err := appspec.ParseGitHubRepository(options.Repository)
	if err != nil {
		return InitGitHubStoreResult{}, err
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
		return InitGitHubStoreResult{}, errors.New("名称不能超过 80 个字符")
	}
	description := strings.TrimSpace(options.Description)
	if description == "" {
		description = fmt.Sprintf("%s 应用商店。", name)
	}
	access := "public"
	if options.Private {
		access = "token"
	}
	cfg := Config{
		ID:          appspec.SingleAppStoreID(owner, repo),
		Name:        name,
		Description: description,
		Homepage:    repoURL,
		Repository:  repoURL,
		Access:      access,
		Keys:        []appspec.PublicKey{},
	}
	created, err := writeSourceFiles(dir, options.Force, cfg, "publish-store.yml", githubStoreWorkflowTemplate)
	if err != nil {
		return InitGitHubStoreResult{}, err
	}
	return InitGitHubStoreResult{StoreID: cfg.ID, Repository: repoURL, CreatedFiles: created}, nil
}

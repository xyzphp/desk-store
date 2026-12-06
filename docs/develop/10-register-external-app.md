# 登记外部仓库应用

作者可以在自己的公开 GitHub 仓库维护源码和发布。向综合商店提交一次 `store.config.json` 登记 PR，审核并发布后，用户添加综合商店源即可发现、安装和更新应用。

商店通过构建时聚合生成静态目录，这套流程可沿用现有 Pages 和容器部署。

## 1. 准备独立来源

在作者仓库维护完整、可读的 `apps/<slug>/` 源码，包括清单、元数据、许可证、README、CHANGELOG 和需要的构建配置。前端、Go Wasm 后端、受控代理与壁纸均使用相同的包规范。

先按照[在自己的仓库发布](09-publish-own-repo.md)建立签名的单应用来源。来源须公开提供 `store.json`、`index.json`、应用详情与 ZIP，声明 `scope: "app"`、准确的 `repository`、稳定的 `id` 和 Ed25519 公钥。索引恰好包含登记的一个应用。

聚合构建支持以下数据目录。

| 发布渠道 | `dataURL` |
| --- | --- |
| 仓库默认 Pages | `https://<owner>.github.io/<repo>/api/v1/` |
| 用户或组织主页仓库 | `https://<owner>.github.io/api/v1/` |
| 该仓库的 Release 附件 | `https://github.com/<owner>/<repo>/releases/download/<tag>/` |

资源地址使用该目录内的相对路径。Release 附件平铺上传，例如详情 `apps/weather.json` 对应 `weather.json` 附件，安装包 `packages/weather-1.0.0.zip` 对应同名附件。建议保留历史版本附件，最后更新索引，避免读取到不完整的目录。

通用初始化工具生成 Pages 工作流。使用 Release 时，作者需维护附件发布工作流。综合商店的 Release 导入支持符合上述合同的仓库，宿主直接添加独立仓库地址的渠道支持见独立发布指南。

## 2. 提交登记 PR

只向商店的 `store.config.json` 中追加 `externalApps` 条目，源码在作者仓库维护。

```json
{
  "externalApps": [
    {
      "slug": "weather",
      "repository": "https://github.com/alice/weather",
      "storeId": "alice-weather",
      "dataURL": "https://alice.github.io/weather/api/v1/",
      "keys": [
        {
          "id": "<公钥原始字节 SHA-256 前 16 位>",
          "algorithm": "ed25519",
          "key": "<base64 公钥>"
        }
      ]
    }
  ]
}
```

| 字段 | 审核内容 |
| --- | --- |
| `slug` | 与包内清单一致，在综合商店唯一，与本地应用及 `removedApps` 无冲突 |
| `repository` | 规范的公开 GitHub 仓库地址，来源声明必须一致 |
| `storeId` | 作者来源的固定身份，与其 `store.json` 的 `id` 一致 |
| `dataURL` | 属于该仓库的上述 Pages 或 Release 数据目录，末尾保留 `/` |
| `keys` | 经可信渠道核对的作者公钥，保留历史版本使用的公钥 |

PR 描述提供应用用途、源码和发布工作流位置、当前版本、完整公钥指纹、权限及外联必要性、许可证和本地安装结果。公钥可以公开，签名私钥由作者保存在自己的受保护发布环境。

维护者核对源码、许可证、作者身份与指纹后审核登记。公钥或数据渠道变化通过新的 PR 审核，已收录的发布方仓库和 `storeId` 保持一致。

## 3. 构建与分发

`appcheck check` 检查登记字段与标识冲突。`appcheck build` 联网读取来源并完成以下处理。

1. 核对来源身份、单应用索引、登记公钥和全部版本的作者签名。
2. 下载最新可安装的 ZIP，核对大小、SHA-256、格式、应用标识和版本，完整解析包内清单。
3. 从真实清单生成权限、能力与迁移摘要，检查历史版本不可换包和数据库迁移兼容性。
4. 原样复制 ZIP 到综合商店产物，保留 `externalSource` 和 `publisherSignature` 供追溯。
5. 在受保护签名作业中重新核对登记和作者签名，再以综合商店身份签署版本记录。

用户从综合商店安装时，信任综合商店的签名公钥。独立来源仍使用作者公钥。网站用「外部仓库」标记应用，并提供作者仓库链接和独立来源复制入口。商店签名载荷维持 v1，客户端可以沿用现有安装流程。

来源无法访问、签名异常、目录不一致或包校验失败时，本次构建失败并保留上次生成的数据。构建先写临时目录，完成后替换输出。生产站点继续由原发布版本提供服务。

构建遵循 `HTTPS_PROXY` 和 `NO_PROXY`，通过 HTTPS 代理连接时由代理解析目标域名。直连时检查本机 DNS 结果，目标地址和跳转始终限定在来源的 GitHub 官方域名范围内。读取超时为 30 秒，并限制跳转次数和资源大小。

## 4. 后续更新与退出

- 作者发布严格递增的新包版本和变更日志，保留已发布迁移文件。
- 综合商店下次运行 `Publish` 时读取登记来源，核验并收录新版本。维护者可手动触发工作流，当前流程由推送和手动运行触发。
- 已发布版本的包摘要和格式不得改变。历史记录保留，作者明确标记的 `yanked` 同步到已收录版本。切回旧版本时，更高的已收录版本须先明确撤回。
- 来源设为 `withdrawn` 或全部版本撤回后，已收录应用转为下架，历史版本保留。首次登记时必须有可安装版本。
- 从 `externalApps` 移除条目后，下次带 `-previous` 的构建保留已下架记录。要彻底移除发布目录，同时将标识加入 `removedApps`。既有安装副本和已发布 Release 附件继续由各自渠道管理。
- 换来源的已安装应用沿用宿主的来源切换确认，自动更新始终按所选来源检查。

## 5. GPT 监控示例

[codexMeter](https://github.com/xyzphp/codexMeter) 独立维护 `apps/chatgpt-monitor/` 并签名发布 `desk-store-source` Release。综合商店在 `externalApps` 中登记其仓库、来源身份、Release 数据目录和公钥，构建时收录原始安装包。实际登记字段见商店根目录 `store.config.json`。

用户可以通过综合商店安装 GPT 监控，也可以单独添加作者仓库来源。额度服务仍按应用要求部署，连接参数在安装确认时填写。

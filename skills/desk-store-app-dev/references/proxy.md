# 受控代理

用于访问已有服务、服务认证或第三方 API。先确定上游基址、路径、方法与认证类型，再添加最小代理声明。

```json
{
  "permissions": ["proxy.service"],
  "proxies": [{
    "key": "service",
    "title": "外部服务",
    "upstream": "https://api.example.com",
    "base_url_editable": true,
    "auth_type": "bearer",
    "paths": ["/v1/items"],
    "methods": ["GET"],
    "pass_query": true,
    "timeout_ms": 10000,
    "max_response_bytes": 1048576
  }]
}
```

应用安装后由管理员配置服务地址与认证信息。只读页面先声明实际读取的方法和路径。新增写操作时同步权限说明与 UI 确认，代理白名单按当前规范的前缀匹配语义配置。

## 页面调用

格式 1 与格式 2 的页面均可使用标准代理消息。

```js
window.parent.postMessage(
  {
    type: 'xyzos:proxy',
    id: requestId,
    proxy: 'service',
    path: '/v1/items',
    method: 'GET',
    query: 'limit=20',
  },
  new URL(document.baseURI).origin,
);
```

响应的 `type` 为 `xyzos:proxy:response`，包含原请求 `id`、`ok`、`status`、`contentType`、`body` 和可选 `error`。接收时校验父窗口和来源，按请求 ID 匹配，处理非成功状态、超时、取消和卸载。认证值由宿主加入上游请求，前端使用业务参数即可。

## 后端调用

Wasm 模块使用已经声明的同一代理。

```go
response, err := appkit.ProxyFetch(appkit.ProxyRequest{
    Proxy: "service",
    Method: "GET",
    Path: "/v1/items",
    Query: "limit=20",
})
```

需要多个受限外部 API 且无需管理员配置代理时，可改用 `backend.http.allow` 和 `appkit.HTTPFetch`。按固定主机、路径与方法授权，保持 DNS、重定向、超时和大小限制。宿主地址策略会在连接时校验，认证配置随代理或保密后端配置保存。

## 联调

使用本地临时上游或通用示例服务。核对成功、未配置认证、上游超时、非法路径和缺少应用权限。用户提供真实服务时按已有授权接入，交付包与公共文档只保留占位地址。

详细字段见 [清单参考](https://github.com/xyzphp/desk-store/blob/main/docs/develop/03-manifest.md) 与 [桥接协议](https://github.com/xyzphp/desk-store/blob/main/docs/develop/04-bridge.md)。

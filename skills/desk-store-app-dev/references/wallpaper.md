# 壁纸应用

壁纸使用格式 2 的声明式 `platform.provides.wallpaper`。宿主读取包内媒体，在桌面和锁屏渲染，桌面入口直接选用壁纸。`entry` 提供包内预览页，应用设置由宿主呈现。

## 每日图片

```json
{
  "format": 2,
  "slug": "my-scenery",
  "name": "每日山景",
  "version": "1.0.0",
  "entry": "index.html",
  "icon": "icon.jpg",
  "requires": { "platform": 1 },
  "platform": {
    "provides": {
      "wallpaper": {
        "light": { "poster": "wallpapers/default.jpg" },
        "dark": { "poster": "wallpapers/default.jpg" },
        "rotation": { "provider": "bing" }
      }
    }
  }
}
```

`rotation` 当前只支持 `bing`，light / dark 只使用图片，与 `backgrounds` 互斥。默认图随包提供并记录来源与版权。宿主联网拉取当前地区的必应每日图片，支持每天指定时间和时区、间隔轮换、顺序 / 随机或手动切换，缓存按账号隔离。

该能力需要支持 `provides.wallpaper.rotation` 的目标宿主和校验工具。发布时在应用说明中写明兼容要求。首次失败使用包内封面，后续下载失败保留已有图片，替换前完成预载。

## 视频壁纸

把上例的 wallpaper 部分改为以下结构，移除 rotation。

```json
{
  "light": { "poster": "wallpapers/day.jpg", "video": "wallpapers/day.mp4" },
  "dark": { "poster": "wallpapers/night.jpg", "video": "wallpapers/night.mp4" }
}
```

视频为包内 MP4，静态封面为 JPEG / PNG / WebP。文件名匹配 `wallpapers/[a-z0-9][a-z0-9_-]{0,63}.<扩展名>`。视频按宿主策略静音循环，关闭动画、减少动态效果或加载失败时展示封面。

## 雨窗与自定义背景

在 light / dark 视频和封面之外增加 backgrounds。

```json
{
  "backgrounds": {
    "effect": "rain",
    "overlay": "wallpapers/rain.mp4",
    "density_overlays": {
      "sparse": "wallpapers/rain-sparse.mp4",
      "dense": "wallpapers/rain-dense.mp4"
    },
    "scenes": [{
      "id": "lake",
      "title": "湖畔",
      "title_en": "Lakeside",
      "light": "wallpapers/lake-day.jpg",
      "dark": "wallpapers/lake-night.jpg"
    }]
  }
}
```

overlay 保留玻璃雨滴运动，替换底图时继续播放。density_overlays 需要标准 overlay，可分别提供稀疏与密集视频。宿主提供场景、个人亮暗底图上传、雨滴开关与密度设置。场景最多 8 组，缺少 dark 场景图时由宿主沿用亮图并调暗。

## 水族馆

使用图片和鱼类图集，wallpaper 的 light / dark 保留 poster，backgrounds.effect 为 aquarium。

```json
{
  "backgrounds": {
    "effect": "aquarium",
    "aquarium": {
      "sprites": { "clownfish": "wallpapers/fish-clownfish.webp" }
    },
    "scenes": [{ "id": "lagoon", "title": "浅湾", "light": "wallpapers/lagoon.jpg" }]
  }
}
```

sprites 为每种鱼的横向十帧图集，支持 1–10 种。可选标识为 cardinalfish、chromis、anthias_pink、damselfish、blue_tang、yellow_tang、wrasse、butterflyfish、yellow_goby、clownfish。宿主设置提供鱼类、数量、气泡大小和密度、场景和个人亮暗底图。鱼群运动与指针交互由宿主实现。

## 专属桌面小组件（`wallpaper.control`）

壁纸应用可在 `surfaces.widgets` 声明专属桌面小组件，并在 `platform.uses` 中声明 `wallpaper.control`（需配合支持 `uses.wallpaper.control` 的宿主）。用户安装并授权该壁纸应用后，即可在桌面右键「添加小组件」中看到对应微件，直接在桌面切换场景、开关雨滴、调节鱼群/气泡、一键换图或一键将本应用设为桌面壁纸。

`wallpaper.control` 严格限定为自作用域：只能读写调用者自身 `slug` 的壁纸状态与设置，动态轮换图或个人上传底图由宿主以 `Blob` 形式通过桥接返回（前端用 `URL.createObjectURL` 展示并在更新及 `pagehide` 时释放），避免沙箱页面直接接触带 Cookie 的内部接口。

## 验证与素材

运行 `appcheck check` 与 `summary` 核对媒体路径、大小、格式和扩展点。安装、启用并取得应用权限后，从「外观设置 → 桌面壁纸」选用，用缩略图齿轮进入设置。验收覆盖亮暗主题、桌面、锁屏、减少动态效果、刷新预载及卸载回退。

素材许可与代码许可分别记录在应用 README 和随包版权文件中。完整字段见 [清单参考](https://github.com/xyzphp/desk-store/blob/main/docs/develop/03-manifest.md)。

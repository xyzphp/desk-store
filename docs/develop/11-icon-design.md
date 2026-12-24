# 图标设计规范

商店卡片与详情页给特殊形态的应用在图标右下角叠加类型角标，带界面的普通应用不加，悬停可查看类型名称。节点代表 MCP，星光代表技能，立方体代表 Docker，尖括号代表 CLI，插头代表插件。角标由商店按组件生成，应用包保留原图。

商店中所有应用会在目录卡片、详情页、桌面、程序坞 / 任务栏与窗口标题栏中并排展示。遵循统一的立体精工图标设计规范，可以让你的应用与系统桌面及其他商店应用保持一致的质感、光影和辨识度。

## 1. 视觉风格定位

商店应用默认采用**立体精工圆角风格**：

- **统一底板壳体**：在 `1024 × 1024` 矢量画布内居中绘制 `1000 × 1000` 圆角矩形底板（`x="12" y="12" rx="232"`），采用三段左上至右下质感渐变 + 高光倒角描边（`stroke-width="11"`），叠加**顶部 S 形液态高光波浪**与**底部 S 形深色压底波浪**。
- **真实 3D 物理材质**：避免扁平单色线框，前景由多种有体感的材质分层构成：
  - **拉丝银白 / 陶瓷主材质**：三段渐变（`#FFFFFF → #E1E5EE → #BBC3D2`）配高光倒角描边（`stroke="url(#edge)"`、`stroke-width="10–12"`），表现实体厚度。
  - **内凹型腔（反向渐变）**：屏幕、表盘、卡槽等凹面采用「左上暗 → 右下亮」反向渐变并辅以边缘反光，拉出真实纵深。
  - **双层投影景深**：底层主体配主投影（`#sh`：`stdDeviation="14"`、`dy="16"`），浮层元素（徽章、按键、指针、播放三角等）配次级投影（`#sh2`：`stdDeviation="10"`、`dy="11"`）。

## 2. 技术规格与安全区

| 规格 | 要求 | 说明 |
| --- | --- | --- |
| 文件路径 | `package/icon.svg`（首选） | 清单 `icon` 字段指向包根目录图标，单文件 ≤ 64 KB（建议 3–6 KB）。 |
| 画布坐标系 | `viewBox="0 0 1024 1024"` | 统一坐标系确保描边、倒角与投影比例一致。 |
| 底板矩形 | `x="12" y="12" width="1000" height="1000" rx="232"` | 留 12 单位安全余量防止高光描边被边缘裁切；与宿主 22% 圆角容器无缝衔接。 |
| 主体视觉占比 | `72%`–`84%`（约 `132`–`892` 范围） | 主体饱满居中，轮廓清晰。 |
| 倒角描边 | `10`–`12` 单位 | 勾勒立体边缘高光，缩小后依然立体。 |
| 主结构粗细 | `32`–`64` 单位 | 保证在 16px 窗口标题栏下不发虚、不断线。 |

## 3. 推荐三段底板色系

底板渐变方向建议统一为 `x1="128" y1="32" x2="874" y2="1002"`（`gradientUnits="userSpaceOnUse"`），优先选用明度饱满、对比稳定的色系：

| 色系 | 三段渐变参考 | 常见应用类型 |
| --- | --- | --- |
| 金属钛灰 | `#7D8796 → #4D5666 → #2B3240` | 终端、计算器、系统与硬件工具 |
| 天空蓝 | `#48C4FF → #1E88F8 → #1055CF` | 文件、网络客户端、基础工具 |
| 皇家钴蓝 | `#5C9DFF → #2E69EF → #1A40B8` | 文章、文档阅读、协作与待办 |
| 靛紫 | `#9A7DFF → #6E4EF0 → #4A2EC4` | 开发工具、组件与扩展平台 |
| 青碧 | `#3CE6CA → #16B39A → #0A7C6E` | 时钟、网关代理、打印与设备监控 |
| 翠绿 | `#55E68B → #22C163 → #0D8A46` | 安全认证、通讯、状态健康工具 |
| 琥珀金 | `#FFD154 → #F79A1E → #CF640B` | 收藏、书签、效率清单 |
| 珊瑚红 | `#FF7E6B → #EB4250 → #BD1E32` | 视频、服务监控、诊断与告警 |
| 玫红 | `#FF78AB → #E83878 → #B51853` | 音乐、播客、创作类应用 |
| 深海蓝 | `#4889CC → #255B99 → #133663` | 容器、数据库与后端服务 |

## 4. 壁纸类应用图标

声明了动态壁纸或图片轮换能力的应用，可使用 **1:1 正方形实景封面**（`icon.jpg` 或 `icon.webp`，推荐 `256×256` 至 `512×512`，≤ 64 KB）：

- 选取默认亮色场景中最具辨识度的中心构图，居中裁切为 1:1 正方形。
- 不添加外框、白边或文字水印；商店与桌面宿主会自动以 `object-fit: cover` 和 22% 圆角裁切展示。

## 5. 规范限制

提交到商店或外部仓库登记的应用图标不得包含以下内容：

- `<text>` 标签（依赖系统字体会导致跨平台偏移；符号或字母请转为矢量 `<path>`）。
- 嵌入的 `<image>` 位图、`<script>`、外链资源、SMIL 或 CSS 动画。
- 简陋的细线单色图标直接贴在平色方块上，或极浅发灰底色导致浅色背景边界丢失。
- 应用名称、版本号或促销角标等文字元素。

## 6. SVG 起步模板

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" fill="none">
  <defs>
    <linearGradient id="tile" x1="128" y1="32" x2="874" y2="1002" gradientUnits="userSpaceOnUse">
      <stop stop-color="#5C9DFF"/>
      <stop offset=".48" stop-color="#2E69EF"/>
      <stop offset="1" stop-color="#1A40B8"/>
    </linearGradient>
    <linearGradient id="tile-rim" x1="140" y1="12" x2="884" y2="1012" gradientUnits="userSpaceOnUse">
      <stop stop-color="#C7E0FF" stop-opacity=".88"/>
      <stop offset="1" stop-color="#6B98FF" stop-opacity=".42"/>
    </linearGradient>
    <linearGradient id="tile-gloss" x1="512" y1="12" x2="512" y2="540" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FFF" stop-opacity=".34"/>
      <stop offset="1" stop-color="#FFF" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="metal" x1="220" y1="140" x2="800" y2="884" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FFFFFF"/>
      <stop offset=".52" stop-color="#E1E5EE"/>
      <stop offset="1" stop-color="#BBC3D2"/>
    </linearGradient>
    <linearGradient id="edge" x1="180" y1="140" x2="844" y2="884" gradientUnits="userSpaceOnUse">
      <stop stop-color="#FFF" stop-opacity=".96"/>
      <stop offset="1" stop-color="#C8D0DE" stop-opacity=".72"/>
    </linearGradient>
    <filter id="sh" x="40" y="40" width="944" height="944" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceAlpha" stdDeviation="14"/>
      <feOffset dy="16"/>
      <feComponentTransfer><feFuncA type="linear" slope=".28"/></feComponentTransfer>
      <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <clipPath id="tile-clip"><rect x="12" y="12" width="1000" height="1000" rx="232"/></clipPath>
  </defs>
  <rect x="12" y="12" width="1000" height="1000" rx="232" fill="url(#tile)" stroke="url(#tile-rim)" stroke-width="11"/>
  <g clip-path="url(#tile-clip)">
    <path d="M12 246C235 110 480 118 684 204c136 58 236 56 328 9V12H12v234Z" fill="url(#tile-gloss)"/>
    <path d="M12 752c184 82 378 106 564 46 186-60 322-48 436 8v206H12V752Z" fill="#0A1E6B" fill-opacity=".14"/>
  </g>
  <g filter="url(#sh)">
    <!-- 在约 132–892 区域绘制带立体材质渐变与高光倒角描边的主体图形 -->
  </g>
</svg>
```

## 7. 发布前自检

1. 图标满足清单校验规则（`go run ./cmd/appcheck check` 通过，文件 ≤ 64 KB）。
2. 分别在 `16px`、`56px`、`80px` 下检查立体轮廓辨识度与高光倒角清晰度。
3. 在浅色与深色背景下检查边缘对比度，确认无白边、黑角或变形拉伸。

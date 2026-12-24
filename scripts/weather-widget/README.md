# 天气小组件 WeatherWidget

在 Scripting 主屏幕小组件中显示当前定位的天气、降雨提醒和无地名矢量地图。

支持 **小号 / 中号 / 大号** 三种尺寸，自动跟随系统浅色 / 深色模式。

## 功能

- 天气与体感温度、日期、定位名称、空气质量。
- 降雨提前提示：未来是否下雨、雨停时间及其他天气提醒。
- 以当前定位为中心的无地名矢量地图，基于 OpenStreetMap 数据用 Canvas 自绘；支持彩色 / 浅色两种样式。
- 天气数据源可切换：彩云（需填写 Token）、中国天气、Open-Meteo（后两者免 Key）。
- 自定义昵称、头像（从相册选择并裁剪）和表情。
- 小组件每 5 分钟刷新；右上角提供刷新按钮。

## 使用

1. 导入脚本后在 Scripting 中运行一次，按需填写彩云 Token 或选择其他数据源。
2. 首次使用时允许「定位」权限，以便获取当地天气和地图。
3. 长按主屏幕 → 添加小组件 → 选择「天气位置小组件」，可添加小号、中号或大号。

> 彩云 Token 可选，保存于本机；不填写时可在设置中切换到中国天气或 Open-Meteo。

## 文件

```text
WeatherWidget/
├── script.json       # 元数据、权限与作者信息
├── index.tsx         # App 内设置页（数据源、头像、地图、刷新）
├── widget.tsx        # 小组件入口（小号 / 中号 / 大号）
├── app_intents.tsx   # 小组件刷新 App Intent
├── icon-preview.tsx  # 天气图标预览页
└── lib/
    ├── core.ts       # 天气取数、缓存与提示文案
    ├── vectorMap.ts  # Overpass 矢量地图数据与缓存
    ├── map.ts        # 地图样式与快照
    ├── avatar.ts     # 头像裁剪
    ├── keys.ts       # 本地存储键
    └── weatherIcon.tsx # 琥珀风格 Canvas 矢量天气图标
```

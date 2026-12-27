# Scripting Compilation

A collection of [Scripting](https://scripting.fun) scripts and widgets for iOS.

## Scripts

| Script | Description | Preview | Import |
| --- | --- | --- | --- |
| [WeatherWidget](./scripts/weather-widget) | 天气位置小组件：天气、降雨提醒与无地名矢量地图，小号 / 中号 / 大号。 | ![preview](./scripts/weather-widget/preview.svg) | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2Fxiaowen13d%2Fscripting%2Ftree%2Fmain%2Fscripts%2Fweather-widget%22%5D) |
| [FitnessWidget](./scripts/fitness-widget) | 健身小组件：步数、距离、爬楼层与 7 日趋势，小号 / 中号。 | ![preview](./scripts/fitness-widget/preview.svg) | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2Fxiaowen13d%2Fscripting%2Ftree%2Fmain%2Fscripts%2Ffitness-widget%22%5D) |
| [XuiPulse](./scripts/xuipulse) | 3x-ui 服务器监控小组件：面板 MCP / SSH 直连，五种款式，桌面原地刷新。 | ![preview](./scripts/xuipulse/preview.svg) | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2Fxiaowen13d%2Fscripting%2Ftree%2Fmain%2Fscripts%2Fxuipulse%22%5D) |
| [GoodWidget](./scripts/good-widget) | Good 小组件：问候、三根竖条（天气 / 最高最低 / 时间）、星期日期与电量，中号 / 小号。 | ![preview](./scripts/good-widget/preview.svg) | [Import](https://scripting.fun/import_scripts?urls=%5B%22https%3A%2F%2Fgithub.com%2Fxiaowen13d%2Fscripting%2Ftree%2Fmain%2Fscripts%2Fgood-widget%22%5D) |

## Repository layout

- `scripting-repo.json` — multi-script manifest discovered by the Scripting registry (topic `scripting-script`).
- `scripts/<slug>/` — one self-contained script directory per script (`script.json`, entry file, capability files).
- `.github/workflows/validate-scripts.yml` — validates metadata and builds `.scripting` archives on every push to `main`.

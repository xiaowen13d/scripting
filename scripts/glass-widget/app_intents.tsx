// app_intents.tsx —— 交互式小组件的按钮动作：点击小组件非天气区域时刷新
import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { loadCurrent } from "./lib/weather"

export const RefreshGlassWidget = AppIntentManager.register<void, void>({
  name: "RefreshGlassWidget",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => {
    try {
      await loadCurrent({ force: true, timeout: 3000 })
    } catch {}
    Widget.reloadAll()
  },
})

import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { fetchStatus } from "./core"

// Tap the refresh icon on the widget: fetch fresh status, then reload widgets.
export const RefreshIntent = AppIntentManager.register({
  name: "XuiPulseRefresh",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => {
    try {
      await fetchStatus()
    } catch {}
    Widget.reloadAll()
  },
})

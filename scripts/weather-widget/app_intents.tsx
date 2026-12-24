import { AppIntentManager, AppIntentProtocol, Widget } from "scripting";
import { collectData } from "./lib/core";

export const RefreshWeather = AppIntentManager.register<void, void>({
  name: "RefreshWeather",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => {
    try {
      await collectData({ forceLocation: true, forceWeather: true });
    } finally {
      Widget.reloadAll();
    }
  },
});

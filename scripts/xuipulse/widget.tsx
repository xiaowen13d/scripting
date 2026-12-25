import { Script, Text, VStack, Widget } from "scripting"
import { PanelStatus, fetchStatus, loadCache, loadConfig } from "./core"
import { WidgetView } from "./views"

async function main() {
  const config = loadConfig()
  let status: PanelStatus | null = loadCache()
  let stale = !!status

  const ageMs = status ? Date.now() - status.updatedAt : Infinity
  if (ageMs > config.refreshMinutes * 60 * 1000) {
    try {
      status = await Promise.race([
        fetchStatus(),
        new Promise<PanelStatus>((_, reject) =>
          setTimeout(() => reject(new Error("timeout")), 12000)
        ),
      ])
      stale = false
    } catch {
      stale = !!status
    }
  } else {
    stale = false
  }

  Widget.present(
    <WidgetView
      config={config}
      s={status}
      family={Widget.family}
      stale={stale}
      style={(() => {
        const p = Widget.parameter || ""
        if (/load|负载/i.test(p)) return "load"
        if (/matrix|矩阵/i.test(p)) return "matrix"
        if (/ring|圆环/i.test(p)) return "rings"
        if (/bar|条形/i.test(p)) return "bars"
        if (/curve|曲线/i.test(p)) return "curve"
        return Widget.family === "systemSmall" ? config.smallStyle || "bars" : config.mediumStyle || "curve"
      })()}
    />,
    {
      policy: "after",
      date: new Date(Date.now() + config.refreshMinutes * 60 * 1000),
    }
  )
}

main().catch((e: any) => {
  // Never leave a blank widget: surface the error on the Home Screen.
  Widget.present(
    <VStack padding={14} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <Text font={13} fontWeight="bold">XuiPulse 出错</Text>
      <Text font={11}>{String(e?.message || e)}</Text>
      <Text font={11}>打开 XuiPulse 刷新一次再看</Text>
    </VStack>
  )
  Script.exit()
})

// index.tsx —— App 内运行：触发定位授权 + 刷新小组件
import { Button, Navigation, NavigationStack, Script, Text, VStack, Widget } from "scripting"

function cacheBattery(): string {
  try {
    const level = (globalThis as any).Device?.batteryLevel
    if (typeof level === "number" && level >= 0) {
      const pct = Math.round(level * 100)
      Storage.set("good-widget.battery.v1", pct)
      return `${pct}%`
    }
  } catch {}
  return "读不到"
}

async function run() {
  const battText = cacheBattery()
  await Navigation.present(
    <NavigationStack>
      <VStack spacing={16} padding={20} alignment="leading">
        <Text font={"headline"}>Good 小组件</Text>
        <Text font={"footnote"} foregroundStyle={"secondaryLabel"}>
          中号为主：Good 问候、三根竖条（当前天气 / 最高最低 / 时间）、星期日期、电量。天气来自定位 + Open-Meteo，免 Key。先点下面授权定位，再把小组件加到主屏幕。
        </Text>
        <Text font={"footnote"} foregroundStyle={"secondaryLabel"}>
          {`当前电量：${battText}（已缓存给小组件）`}
        </Text>
        <Button
          title="授权定位并刷新"
          action={async () => {
            try {
              await Location.requestCurrent({ forceRequest: true })
            } catch {}
            cacheBattery()
            Widget.reloadAll()
          }}
        />
        <Button title="刷新主屏幕小组件" action={() => Widget.reloadAll()} />
      </VStack>
    </NavigationStack>
  )
  Script.exit()
}

run()

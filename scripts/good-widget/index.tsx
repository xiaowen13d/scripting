// index.tsx —— App 内配置页：打开即自动扫描连接蓝牙设备 + 缓存手机电量 + 刷新小组件
import { Button, HStack, List, Navigation, NavigationStack, Script, Section, Spacer, Text, TextField, Widget, useEffect, useState } from "scripting"
import { autoScanConnect } from "./ble"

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

function btSummary(): string {
  const buds = Storage.get<any>("good-widget.buds.v1")
  const budsMiss = Storage.get<number>("good-widget.buds-miss.v1")
  const budsOn = !!buds && typeof buds.at === "number" && !(typeof budsMiss === "number" && budsMiss > buds.at)
  const watch = Storage.get<number>("good-widget.watch.v1")
  const watchAt = Storage.get<number>("good-widget.watch-at.v1")
  const watchMiss = Storage.get<number>("good-widget.watch-miss.v1")
  const watchOn =
    typeof watch === "number" &&
    !(typeof watchAt === "number" && typeof watchMiss === "number" && watchMiss > watchAt)
  const budsText = budsOn
    ? `耳机 ${buds.left ?? "--"}/${buds.right ?? "--"}%${buds.case != null ? ` 盒${buds.case}%` : ""}`
    : "耳机 未连接"
  const watchText = watchOn ? `手表 ${watch}%` : "手表 未连接"
  return `${budsText} · ${watchText}`
}

function ConfigPage() {
  const [theme, setTheme] = useState<string>(Storage.get<string>("good-widget.theme.v1") || "auto")
  const [name, setName] = useState<string>(Storage.get<string>("good-widget.name.v1") || "Good")
  const [tick, setTick] = useState(0)
  const [scanning, setScanning] = useState(true)
  const [scanMsg, setScanMsg] = useState("")
  // 打开配置页：自动扫描并连接蓝牙设备（不再需要手动点扫描按钮），同时刷新小组件
  useEffect(() => {
    let cancelled = false
    Widget.reloadAll()
    cacheBattery()
    ;(async () => {
      const res = await autoScanConnect((globalThis as any).BluetoothCentralManager, { scanMs: 8000 })
      if (cancelled) return
      setScanning(false)
      setScanMsg(res.text || (res.ok ? "已连接并刷新" : "没扫到可读电量的设备"))
      setTick((t) => t + 1)
    })()
    return () => { cancelled = true }
  }, [])
  const battText = cacheBattery()
  const btText = btSummary()
  const save = (v: string) => {
    setName(v)
    Storage.set("good-widget.name.v1", v.trim() || "Good")
    Widget.reloadAll()
  }
  return (
    <NavigationStack>
      <List navigationTitle="GoodWidget" navigationBarTitleDisplayMode="large">
        <Section header={<Text>小组件名称</Text>} footer={<Text>显示在小组件左上角，改完自动刷新。留空恢复 Good。</Text>}>
          <TextField title="名称" prompt="Good" value={name} onChanged={save} autocorrectionDisabled={true} />
          <HStack>
            <Text foregroundStyle="secondaryLabel">预览</Text>
            <Spacer />
            <Text fontWeight="bold">{`${name.trim() || "Good"} 夜晚`}</Text>
          </HStack>
        </Section>
        <Section header={<Text>外观</Text>} footer={<Text>自动按天气昼夜切换，也可以手动固定白天或夜间。</Text>}>
          {([["auto", "自动"], ["day", "白天"], ["night", "夜间"]] as any[]).map(([v, label]: any) => (
            <Button
              key={v}
              title={`${theme === v ? "✓ " : ""}${label}`}
              action={() => {
                setTheme(v)
                Storage.set("good-widget.theme.v1", v)
                Widget.reloadAll()
              }}
            />
          ))}
        </Section>
        <Section
          header={<Text>电量</Text>}
          footer={
            <Text>
              {`打开本页会自动扫描并连接蓝牙设备，无需手动操作（塞那 App 正在连接耳机时先退出它）。\n耳机走 AirPods 广播、标准蓝牙电量服务（0x180F）或 sanag（塞那）私有协议；手表只支持能通过蓝牙电量服务读到的手表/手环。Apple Watch 的电量系统不对第三方开放，读不到。`}
            </Text>
          }
        >
          <HStack>
            <Text>手机电量</Text>
            <Spacer />
            <Text foregroundStyle="secondaryLabel">{battText}</Text>
          </HStack>
          <HStack>
            <Text>蓝牙电量</Text>
            <Spacer />
            <Text foregroundStyle="secondaryLabel">{scanning ? "自动扫描连接中…" : btText}</Text>
          </HStack>
          {scanMsg ? (
            <Text font={12} foregroundStyle="secondaryLabel" lineLimit={6}>
              {scanMsg}
            </Text>
          ) : null}
        </Section>
        <Section header={<Text>天气</Text>} footer={<Text>定位 + Open-Meteo，免 Key。授权后把中号小组件加到主屏幕。</Text>}>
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
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  await Navigation.present(<ConfigPage />)
  Script.exit()
}

run()

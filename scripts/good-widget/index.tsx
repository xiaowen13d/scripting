// index.tsx —— App 内运行：触发定位授权 + 刷新小组件
import { Button, HStack, List, Navigation, NavigationStack, Script, Section, Spacer, Text, TextField, VStack, Widget, useState } from "scripting"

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

// AirPods 电量不在标准蓝牙电池服务里，只能解析它广播的 Apple Proximity Pairing 包：
// manufacturerData 以 4C 00 07 开头，字节 8 高/低半字节 = 右/左耳（0-10，×10%），
// 字节 9 高半字节 = 充电盒。扫到就缓存给小组件；扫不到保持旧值。
async function scanBuds(): Promise<string> {
  const BCM = (globalThis as any).BluetoothCentralManager
  if (!BCM) return "此版本不支持蓝牙扫描"
  return await new Promise<string>((resolve) => {
    let done = false
    const finish = (msg: string) => {
      if (done) return
      done = true
      BCM.stopScan().catch(() => {})
      resolve(msg)
    }
    setTimeout(() => finish("没扫到耳机（开盖或戴上再试）"), 8000)
    BCM.startScan((p: any, adv: any) => {
      try {
        const bytes: number[] = adv?.manufacturerData?.toIntArray?.() ?? []
        if (bytes.length < 10 || bytes[0] !== 0x4c || bytes[1] !== 0x00 || bytes[2] !== 0x07) return
        const nib = (v: number) => (v >= 0 && v <= 10 ? v * 10 : null)
        const right = nib(bytes[8] >> 4)
        const left = nib(bytes[8] & 0x0f)
        const casePct = nib(bytes[9] >> 4)
        if (left == null && right == null && casePct == null) return
        Storage.set("good-widget.buds.v1", { left, right, case: casePct, at: Date.now() })
        const ownId = p?.identifier ?? p?.id ?? p?.uuid
        if (ownId) Storage.set("good-widget.buds-id.v1", String(ownId))
        Widget.reloadAll()
        finish(`耳机 左${left ?? "--"}% 右${right ?? "--"}% 盒${casePct ?? "--"}%`)
      } catch {}
    }, { allowDuplicates: true }).catch((e: any) => finish(`扫描失败：${e?.message ?? e}`))
  })
}

function ConfigPage() {
  const [theme, setTheme] = useState<string>(Storage.get<string>("good-widget.theme.v1") || "auto")
  const [name, setName] = useState<string>(Storage.get<string>("good-widget.name.v1") || "Good")
  const battText = cacheBattery()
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
        <Section header={<Text>电量</Text>}>
          <HStack>
            <Text>手机电量</Text>
            <Spacer />
            <Text foregroundStyle="secondaryLabel">{battText}</Text>
          </HStack>
          <Button
            title="扫描耳机电量"
            action={async () => {
              const msg = await scanBuds()
              await Dialog.alert(msg)
            }}
          />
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

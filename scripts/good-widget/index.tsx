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

// 通用蓝牙耳机：标准 Battery Service (0x180F / 0x2A19)
// 覆盖小米/Redmi、华为/荣耀、OPPO/一加、vivo、索尼、Bose、JBL、漫步者、QCY、倍思等
// 支持标准电量服务的型号；私有协议（部分华为/小米双耳分开显示）只能读到整机电量。
async function readGenericBatteryInner(BCM: any, p: any): Promise<number | null> {
  try {
    const conn = BCM.connect ? await BCM.connect(p) : p?.connect ? await p.connect() : null
    const target = conn ?? p
    const services = target?.discoverServices ? await target.discoverServices(["180F"]) : target?.services
    const svc = Array.isArray(services) ? services.find((x: any) => String(x?.uuid ?? x?.identifier ?? "").toUpperCase().includes("180F")) : null
    const chars = svc?.discoverCharacteristics ? await svc.discoverCharacteristics(["2A19"]) : svc?.characteristics
    const ch = Array.isArray(chars) ? chars.find((x: any) => String(x?.uuid ?? x?.identifier ?? "").toUpperCase().includes("2A19")) : null
    const val = ch?.readValue ? await ch.readValue() : ch?.value
    const bytes: number[] = val?.toIntArray?.() ?? (Array.isArray(val) ? val : [])
    try { BCM.disconnect?.(p) } catch {}
    return bytes.length && bytes[0] >= 0 && bytes[0] <= 100 ? bytes[0] : null
  } catch { return null }
}

// 连接/发现服务/读电量任一步挂住都不能拖死整轮扫描：4 秒超时就断开、换下一台
async function readGenericBattery(BCM: any, p: any): Promise<number | null> {
  let timer: any = null
  try {
    return await Promise.race([
      readGenericBatteryInner(BCM, p),
      new Promise<null>((r) => { timer = setTimeout(() => { try { BCM.disconnect?.(p) } catch {}; r(null) }, 4000) }),
    ])
  } catch { return null } finally { if (timer) clearTimeout(timer) }
}

async function scanBuds(): Promise<string> {
  const BCM = (globalThis as any).BluetoothCentralManager
  if (!BCM) return "此版本不支持蓝牙扫描"
  return await new Promise<string>((resolve) => {
    let done = false
    let busy = false
    const seen = new Set<string>()      // 扫到的带名设备（诊断用，连接中也要记）
    const tried = new Set<string>()     // 已试过连不上的，不重复试同一台
    const failed: string[] = []         // 像耳机但连/读失败的
    const namelessIds = new Set<string>() // 无名设备（按 id 去重）：不连，只报数
    let nameless = 0
    const finish = (msg: string) => {
      if (done) return
      done = true
      BCM.stopScan().catch(() => {})
      resolve(msg)
    }
    setTimeout(() => {
      if (failed.length) finish(`看到像耳机的设备但连不上/读不到电量：${failed.slice(0, 4).join("、")}。戴上耳机、确认它在放歌再扫一次，截图发我`)
      else if (seen.size) finish(`没看到像耳机的设备。扫到：${[...seen].slice(0, 8).join("、")}${nameless ? `，另有无名设备 ${nameless} 个（没连）` : ""}。截图发我`)
      else finish(nameless ? `只扫到 ${nameless} 个无名设备，没连任何一台（只连听歌的耳机）。戴上耳机放首歌再扫，截图发我` : "没扫到任何蓝牙设备（确认蓝牙开、耳机戴上、Scripting 蓝牙权限开）")
    }, 15000)
    BCM.startScan(async (p: any, adv: any) => {
      try {
        if (done) return
        const bytes: number[] = adv?.manufacturerData?.toIntArray?.() ?? []
        if (bytes.length < 10 || bytes[0] !== 0x4c || bytes[1] !== 0x00 || bytes[2] !== 0x07) {
          const advName = String(adv?.localName ?? adv?.name ?? p?.name ?? "")
          if (advName) seen.add(advName); else { const nid = String(p?.identifier ?? p?.id ?? p?.uuid ?? ""); if (nid && !namelessIds.has(nid)) { namelessIds.add(nid); nameless++ } else if (!nid) nameless = Math.max(nameless, 1) }
          if (busy) return
          // 只连带名且像耳机的设备：无名广播、手表、键盘、别人的设备都不连
          if (!advName || !/airpods|buds|earbuds|headphone|sennheiser|momentum|森海|小米|redmi|华为|荣耀|oppo|oneplus|一加|vivo|sony|索尼|bose|jbl|漫步者|qcy|倍思|baseus|cx plus|pxc|accentum|freebuds|galaxy buds|pixel buds|linkbuds|wf-|wh-/i.test(advName)) return
          const key = String(p?.identifier ?? p?.id ?? p?.uuid ?? advName)
          if (tried.has(key)) return
          tried.add(key)
          busy = true
          const gp = await readGenericBattery(BCM, p)
          busy = false
          if (done) return
          if (gp == null) { if (!failed.includes(advName)) failed.push(advName); return }
          Storage.set("good-widget.buds.v1", { left: gp, right: gp, case: null, at: Date.now() })
          const gid = p?.identifier ?? p?.id ?? p?.uuid
          if (gid) Storage.set("good-widget.buds-id.v1", String(gid))
          Widget.reloadAll()
          finish(`耳机 ${gp}%`)
          return
        }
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

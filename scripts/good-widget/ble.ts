// ble.ts —— 蓝牙电量读取公共逻辑（App 配置页 + 小组件共用）
//
// 重要：Scripting 的 discoverServices() / discoverCharacteristics() 返回的是 Promise<void>，
// 结果不是返回值，而是回调 onDiscoverServices / onDiscoverCharacteristics，或等回调后读
// peripheral.services / service.characteristics。以前代码 `await discoverServices()` 拿到 undefined，
// 所以所有走标准 Battery Service (0x180F / 0x2A19) 的蓝牙设备都读不到电量。
// 另外读取要用 peripheral.readValue(characteristic)，不是 characteristic.readValue()。
import { Widget } from "scripting"

export type AirPodsAdv = { left: number | null; right: number | null; case: number | null }
export type BatteryParts = { left: number | null; right: number | null; case: number | null }

export function shortUuid(u: any): string {
  const s = String(u ?? "").toUpperCase()
  const m = /^0000([0-9A-F]{4})-0000-1000-8000-00805F9B34FB$/.exec(s)
  if (m) return m[1]
  return s
}

// Sanag（塞那）私有协议：标准 180F 之外单独支持
// service FAA0，写 FAA1（writeWithoutResponse），通知 FAA2
// 查询帧：AA <cmd> 01 00 <checksum>（末字节 = 前面字节相加的低 8 位）
// 回复帧：A5 <cmd> 01 XX <checksum>（XX = 0-100 电量）
// 实测 sanag S7S Ultra-LE（对照官方 App）：0x33 = 左耳、0x32 = 右耳、0x34 = 充电仓
// 有的机型（S5S）订阅 FAA2 后直接推送，有的（S7S）要写查询帧才回。
async function readSanagBattery(p: any, faa0: any): Promise<BatteryParts | null> {
  const chars = await discoverCharacteristics(p, faa0, 2000)
  const w = chars.find((c: any) => shortUuid(c?.uuid) === "FAA1")
  const n = chars.find((c: any) => shortUuid(c?.uuid) === "FAA2")
  if (!w || !n) return null

  const vals: Record<number, number> = {}
  try {
    await p.subscribe(n, (err: any, data: any) => {
      if (err) return
      const b: number[] = data?.toIntArray?.() ?? []
      if (b.length < 5 || b[0] !== 0xa5) return
      const cmd = b[1]
      if (cmd !== 0x32 && cmd !== 0x33 && cmd !== 0x34) return
      if (((b[0] + b[1] + b[2] + b[3]) & 0xff) !== b[4]) return
      if (b[3] < 0 || b[3] > 100) return
      vals[cmd] = b[3]
    })
  } catch {
    return null
  }

  const sleep = (ms: number) => new Promise<void>((r) => { setTimeout(() => r(), ms) })
  const sendQuery = async (cmd: number) => {
    const frame = [0xaa, cmd, 0x01, 0x00]
    frame.push(frame.reduce((a, x) => (a + x) & 0xff, 0))
    const data = (globalThis as any).Data?.fromIntArray?.(frame)
    if (!data) return
    try {
      await p.writeValue(w, data, "withoutResponse")
    } catch {
      try { await p.writeValue(w, data, "withResponse") } catch {}
    }
  }

  try {
    // 先等推送（有的机型订阅后立即推）
    await sleep(400)
    if (vals[0x33] == null) {
      await sendQuery(0x33)
      await sleep(700)
    }
    // 补齐右耳 / 充电仓（有的机型只回 0x33）
    if (vals[0x32] == null || vals[0x34] == null) {
      await sendQuery(0x32)
      await sendQuery(0x34)
      await sleep(700)
    }
    const left = vals[0x33] ?? null
    const right = vals[0x32] ?? null
    const casePct = vals[0x34] ?? null
    if (left == null && right == null && casePct == null) return null
    return { left: left ?? right, right: right ?? left, case: casePct }
  } finally {
    try { await p.unsubscribe(n) } catch {}
  }
}

export function isAppleProximityPair(bytes: number[]): boolean {
  return bytes.length >= 10 && bytes[0] === 0x4c && bytes[1] === 0x00 && bytes[2] === 0x07
}

export function parseAirPodsAdv(bytes: number[]): AirPodsAdv | null {
  if (!isAppleProximityPair(bytes)) return null
  const nib = (v: number) => (v >= 0 && v <= 10 ? v * 10 : null)
  const right = nib(bytes[8] >> 4)
  const left = nib(bytes[8] & 0x0f)
  const casePct = nib(bytes[9] >> 4)
  if (left == null && right == null && casePct == null) return null
  return { left, right, case: casePct }
}

export function isBudsName(name: string): boolean {
  return /airpods|buds|earbuds|earphone|headphone|headset|sennheiser|momentum|森海|小米|redmi|华为|荣耀|oppo|oneplus|一加|vivo|sony|索尼|bose|jbl|漫步者|qcy|倍思|baseus|cx plus|pxc|accentum|freebuds|galaxy buds|pixel buds|linkbuds|wf-|wh-|sanag|塞那|塞纳|soundcore|anker|earfun|edifier|漫步者|haylou|realme|nothing ear|shokz|韶音|cleer|mifo|beats|skullcandy|jaybird|philips|飞利浦|lenovo|bass|bc1/i.test(
    name,
  )
}

export function isWatchName(name: string): boolean {
  return /watch|手表|手环|smart ?band|mi band|小米手环|galaxy watch|apple watch|garmin|佳明|amazfit|华米|coros|高驰|withings|fitbit|dido|wearable/i.test(
    name,
  )
}

export function advertisesBatteryService(adv: any): boolean {
  const list: any[] = adv?.serviceUUIDs ?? []
  return list.some((u) => shortUuid(u) === "180F")
}

// 用回调式 API 取服务列表（带超时兜底）
function discoverServices(p: any, ms: number): Promise<any[]> {
  return new Promise((resolve) => {
    let done = false
    const finish = (v: any) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(Array.isArray(v) ? v : [])
    }
    const timer = setTimeout(() => finish(p?.services ?? []), ms)
    try {
      p.onDiscoverServices = (err: any, services: any) => finish(err ? [] : services ?? p?.services ?? [])
      const r = p.discoverServices?.()
      if (r && typeof r.then === "function") {
        r.then(() => {
          // Promise 只代表调用完成；结果在回调或 p.services 里，属性已就绪才提前结束
          const list = p?.services
          if (Array.isArray(list) && list.length) finish(list)
        }).catch(() => finish([]))
      }
    } catch {
      finish([])
    }
  })
}

function discoverCharacteristics(p: any, svc: any, ms: number): Promise<any[]> {
  return new Promise((resolve) => {
    let done = false
    const finish = (v: any) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(Array.isArray(v) ? v : [])
    }
    const timer = setTimeout(() => finish(svc?.characteristics ?? []), ms)
    try {
      p.onDiscoverCharacteristics = (err: any, chars: any) => finish(err ? [] : chars ?? svc?.characteristics ?? [])
      const r = p.discoverCharacteristics?.(svc)
      if (r && typeof r.then === "function") {
        r.then(() => {
          const list = svc?.characteristics
          if (Array.isArray(list) && list.length) finish(list)
        }).catch(() => finish([]))
      }
    } catch {
      finish([])
    }
  })
}

async function readGattBattery(p: any): Promise<BatteryParts | null> {
  const services = await discoverServices(p, 3000)
  // 1) 标准 Battery Service 180F / 2A19
  const svc = services.find((s: any) => shortUuid(s?.uuid) === "180F")
  if (svc) {
    const chars = await discoverCharacteristics(p, svc, 2000)
    const ch = chars.find((c: any) => shortUuid(c?.uuid) === "2A19")
    if (ch) {
      const val = await p.readValue(ch)
      const bytes: number[] = val?.toIntArray?.() ?? []
      if (bytes.length && bytes[0] >= 0 && bytes[0] <= 100) return { left: bytes[0], right: bytes[0], case: null }
    }
  }
  // 2) 第三方私有协议：sanag（塞那）FAA0
  const faa0 = services.find((s: any) => shortUuid(s?.uuid) === "FAA0")
  if (faa0) {
    const parts = await readSanagBattery(p, faa0)
    if (parts) return parts
  }
  return null
}

// 连接 → 读电量（180F/2A19 或 sanag FAA0）→ 断开。整体超时，避免连上挂住拖死整轮扫描。
// 只有我们自己发起的连接才断开，本来就连着的设备不动它。
export async function readGenericBattery(BCM: any, p: any, timeoutMs = 8000): Promise<BatteryParts | null> {
  const wasConnected = !!p?.isConnected
  let timer: any = null
  let timedOut = false
  const job = (async () => {
    try {
      if (!wasConnected) await BCM.connect(p)
    } catch (e) {
      if (!p?.isConnected) return null
    }
    try {
      return await readGattBattery(p)
    } finally {
      if (!wasConnected && !timedOut) { try { await BCM.disconnect?.(p) } catch {} }
    }
  })()
  try {
    return await Promise.race([
      job,
      new Promise<BatteryParts | null>((r) => { timer = setTimeout(() => { timedOut = true; r(null) }, timeoutMs) }),
    ])
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
    if (timedOut && !wasConnected) { try { await BCM.disconnect?.(p) } catch {} }
  }
}

// 自动扫描并连接：扫一轮候选设备（AirPods 广播直接解析；其他设备连接后读 180F/2A19 或 sanag FAA0），
// 读到就保存绑定和电量。配置页打开时自动调用；小组件在还没绑定设备时也调用它完成自动绑定。
// 返回 text 给配置页显示，ok 表示本轮有没有读到任何设备电量。
export async function autoScanConnect(
  BCM: any,
  opts?: { scanMs?: number; maxCandidates?: number; perTimeout?: number; reload?: boolean },
): Promise<{ ok: boolean; text: string }> {
  const scanMs = opts?.scanMs ?? 8000
  const maxCandidates = opts?.maxCandidates ?? 6
  const perTimeout = opts?.perTimeout ?? 9000
  const doReload = opts?.reload !== false
  if (!BCM) return { ok: false, text: "此版本不支持蓝牙扫描" }

  return await new Promise<{ ok: boolean; text: string }>((resolve) => {
    let done = false
    const seen = new Set<string>() // 扫到的带名设备（诊断用）
    const namelessIds = new Set<string>() // 无名设备按 id 去重
    let nameless = 0
    let sawWatch = false
    const candidates = new Map<string, { p: any; name: string; kind: "buds" | "watch"; rssi: number }>()
    // 未绑定时先记下的 AirPods 广播候选：等扫满窗口、带名耳机没读到才用它，
    // 免得附近别人的 AirPods 抢在森海等带名耳机前面把绑定顶掉。
    let airpodsCandidate: { pid: string; parsed: AirPodsAdv } | null = null
    const finish = (ok: boolean, text: string) => {
      if (done) return
      done = true
      try { BCM.stopScan().catch(() => {}) } catch {}
      if (doReload) { try { Widget.reloadAll() } catch {} }
      resolve({ ok, text })
    }

    const onDiscover = (p: any, adv: any, rssi: number) => {
      try {
        if (done) return
        const pid = String(p?.identifier ?? p?.id ?? p?.uuid ?? "")
        const name = String(adv?.localName ?? adv?.name ?? p?.name ?? "")
        const bytes: number[] = adv?.manufacturerData?.toIntArray?.() ?? []

        // AirPods 近距配对广播：直接解析，不用连；解析不出（没在放歌/盒里没开盖）就跳过。
        // 广播没有名字可核对归属：已绑定别的耳机时直接忽略、绝不改绑；
        // 绑定的就是它才立刻采用；未绑定时先记候选，等扫满窗口再定（见下方超时处理）。
        if (isAppleProximityPair(bytes)) {
          const parsed = parseAirPodsAdv(bytes)
          if (parsed) {
            const boundId = Storage.get<string>("good-widget.buds-id.v1")
            if (boundId && boundId !== pid) return
            if (boundId && boundId === pid) {
              Storage.set("good-widget.buds.v1", { ...parsed, at: Date.now() })
              Storage.remove("good-widget.buds-miss.v1")
              finish(true, `耳机（AirPods 广播）左${parsed.left ?? "--"}% 右${parsed.right ?? "--"}% 盒${parsed.case ?? "--"}%`)
              return
            }
            if (!airpodsCandidate) airpodsCandidate = { pid, parsed }
          }
          return
        }

        if (!name) {
          if (pid && !namelessIds.has(pid)) { namelessIds.add(pid); nameless++ }
          return
        }
        seen.add(name)
        if (!pid || candidates.has(pid)) return
        // 手表优先判断：名字里带“华为/小米”等也会被耳机正则命中
        let kind: "watch" | "buds" | null = isWatchName(name) ? "watch" : isBudsName(name) ? "buds" : null
        // 广播里直接带 180F 的也算候选（名字不典型也能读）
        if (!kind && advertisesBatteryService(adv)) kind = "buds"
        if (!kind) return
        if (kind === "watch") sawWatch = true
        candidates.set(pid, { p, name, kind, rssi: typeof rssi === "number" ? rssi : -127 })
      } catch {}
    }

    // 同一进程里可能上一轮扫描（小组件刷新/上次扫描）还没停，先 stopScan 再开，
    // 否则会报 "the BluetoothCentralManager is scanning"。
    const begin = async (retry = true): Promise<void> => {
      try { await BCM.stopScan() } catch {}
      try {
        await BCM.startScan(onDiscover, { allowDuplicates: true })
      } catch (e: any) {
        if (retry) {
          try { await BCM.stopScan() } catch {}
          await new Promise<void>((r) => { setTimeout(() => r(), 400) })
          await begin(false)
          return
        }
        finish(false, `扫描失败：${e?.message ?? e}`)
      }
    }
    begin()

    // 扫满 scanMs 收集候选，停扫后按优先级逐个连接读电量
    setTimeout(async () => {
      if (done) return
      try { await BCM.stopScan() } catch {}
      const list = [...candidates.values()].sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === "watch" ? -1 : 1
        return (b.rssi ?? -127) - (a.rssi ?? -127)
      })
      const skipped = Math.max(0, list.length - maxCandidates)
      const readBuds: string[] = []
      const readWatch: string[] = []
      const failed: string[] = []
      let savedBuds = false
      let savedWatch = false
      for (const c of list.slice(0, maxCandidates)) {
        if (done) return
        if (c.kind === "watch" ? savedWatch : savedBuds) continue
        const parts = await readGenericBattery(BCM, c.p, perTimeout)
        if (parts == null) { failed.push(c.name); continue }
        const pid = c.p?.identifier ?? c.p?.id ?? c.p?.uuid
        if (c.kind === "watch") {
          const pct = parts.left ?? parts.right ?? parts.case
          if (pct == null) { failed.push(c.name); continue }
          Storage.set("good-widget.watch.v1", pct)
          Storage.set("good-widget.watch-at.v1", Date.now())
          Storage.remove("good-widget.watch-miss.v1")
          if (pid) Storage.set("good-widget.watch-id.v1", String(pid))
          readWatch.push(`${c.name} ${pct}%`)
          savedWatch = true
        } else {
          Storage.set("good-widget.buds.v1", { left: parts.left, right: parts.right, case: parts.case, at: Date.now() })
          Storage.remove("good-widget.buds-miss.v1")
          if (pid) Storage.set("good-widget.buds-id.v1", String(pid))
          const detail = `${parts.left ?? "--"}/${parts.right ?? "--"}%${parts.case != null ? ` 盒${parts.case}%` : ""}`
          readBuds.push(`${c.name} ${detail}`)
          savedBuds = true
        }
      }
      // 带名耳机没读到、且本轮没出现过带名耳机候选（出现过却读失败时报诊断，
      // 不拿匿名 AirPods 顶替），才采用先记下的 AirPods 广播候选。
      if (!savedBuds && airpodsCandidate && !list.some((c) => c.kind === "buds")) {
        const { pid, parsed } = airpodsCandidate
        Storage.set("good-widget.buds.v1", { ...parsed, at: Date.now() })
        if (pid) Storage.set("good-widget.buds-id.v1", pid)
        Storage.remove("good-widget.buds-miss.v1")
        readBuds.push(`AirPods 广播 左${parsed.left ?? "--"}% 右${parsed.right ?? "--"}% 盒${parsed.case ?? "--"}%`)
        savedBuds = true
      }
      const budsBound = Storage.get<string>("good-widget.buds-id.v1")
      const watchBound = Storage.get<string>("good-widget.watch-id.v1")
      if (budsBound && !savedBuds) Storage.set("good-widget.buds-miss.v1", Date.now())
      if (watchBound && !savedWatch) Storage.set("good-widget.watch-miss.v1", Date.now())
      const lines: string[] = []
      const ok: string[] = []
      if (readBuds.length) ok.push(`耳机 ${readBuds.join("、")}`)
      if (readWatch.length) ok.push(`手表 ${readWatch.join("、")}`)
      if (ok.length) lines.push(`已保存：${ok.join("；")}`)
      if (failed.length) lines.push(`看到但读不到电量（不支持标准 180F/2A19 或 sanag FAA0 协议）：${failed.slice(0, 6).join("、")}`)
      if (skipped) lines.push(`另有 ${skipped} 台候选没来得及试`)
      if (!readWatch.length && !sawWatch) lines.push("没看到手表/手环在广播（Apple Watch 不对外广播，第三方读不到它的电量）")
      if (!ok.length && !failed.length) {
        if (seen.size) {
          lines.push(`没看到像耳机/手表的设备。扫到：${[...seen].slice(0, 8).join("、")}${nameless ? `，另有无名设备 ${nameless} 个` : ""}。戴上耳机/手表、放歌或亮屏后会自动再扫`)
        } else {
          lines.push(nameless ? `只扫到 ${nameless} 个无名设备（不连）。戴上耳机/手表后会自动再扫` : "没扫到任何蓝牙设备（确认蓝牙开、Scripting 蓝牙权限开）")
        }
      }
      finish(ok.length > 0, lines.join("\n"))
    }, scanMs)
  })
}

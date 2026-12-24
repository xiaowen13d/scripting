/**
 * fitness.ts —— 数据层
 *
 * 从 Apple「健康」读取近 7 天的步数 / 步行距离 / 爬楼楼层，按天聚合后
 * 交给小组件渲染。Health / HealthUnit / Storage 为 Scripting 全局 API，
 * 无需 import；Script 需要显式 import。
 *
 * 兜底策略：
 *   1. 健康 App 有数据        -> source = "health"
 *   2. 授权被拒或当天无数据   -> 用上次成功写入的缓存 -> source = "cache"
 *   3. 连缓存都没有           -> 用示例数据占位   -> source = "sample"
 */

import { Script } from "scripting"

export const DAYS = 7

const CACHE_KEY = "fitness-widget.cache.v1"

/** 单日记录 */
export type DayRecord = {
  /** 当天 00:00 */
  date: Date
  /** 步数（步） */
  steps: number
  /** 步行+跑步距离（米） */
  distance: number
  /** 已爬楼层（层） */
  flights: number
}

export type DataSource = "health" | "cache" | "sample"

export type FitnessData = {
  days: DayRecord[]
  source: DataSource
  updatedAt: number
}

/* ------------------------------------------------------------------ *
 * 日期工具
 * ------------------------------------------------------------------ */

export function startOfDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

export function addDays(date: Date, count: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + count)
  return d
}

export function dayKey(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, "0")
  const day = `${date.getDate()}`.padStart(2, "0")
  return `${date.getFullYear()}-${month}-${day}`
}

/** 最近 n 天的日期序列（升序，最后一项是今天） */
export function recentDates(days: number = DAYS): Date[] {
  const today = startOfDay(new Date())
  return Array.from({ length: days }, (_, i) => addDays(today, i - days + 1))
}

/* ------------------------------------------------------------------ *
 * 聚合
 * ------------------------------------------------------------------ */

/**
 * 把 HealthKit 样本按天分桶求和。
 *
 * HealthKit 的样本可能跨越午夜（例如一个 22:00 - 07:00 的步数样本），
 * 这里按「样本与该天的重叠时长比例」把数值分摊到每一天，
 * 避免长样本被整块记到某一天。
 */
function bucketSamples(
  samples: any[],
  unit: any,
  windows: { start: number; end: number }[],
): number[] {
  const buckets = windows.map(() => 0)

  for (const sample of samples) {
    const start = sample.startDate.getTime()
    const end = Math.max(sample.endDate.getTime(), start + 1)
    const total = end - start
    const value = sample.quantityValue(unit)
    if (!Number.isFinite(value)) continue

    for (let i = 0; i < windows.length; i++) {
      const overlap = Math.min(end, windows[i].end) - Math.max(start, windows[i].start)
      if (overlap > 0) buckets[i] += value * (overlap / total)
    }
  }

  return buckets
}

/* ------------------------------------------------------------------ *
 * 缓存
 * ------------------------------------------------------------------ */

function writeCache(records: DayRecord[]): void {
  try {
    Storage.set(
      CACHE_KEY,
      JSON.stringify({
        updatedAt: Date.now(),
        days: records.map((r) => ({
          t: r.date.getTime(),
          steps: r.steps,
          distance: r.distance,
          flights: r.flights,
        })),
      }),
    )
  } catch (error) {
    console.log("fitness: 写入缓存失败 ->", String(error))
  }
}

function readCache(days: number): FitnessData | null {
  try {
    const raw: any = Storage.get(CACHE_KEY)
    if (!raw) return null
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw
    if (!parsed || !Array.isArray(parsed.days)) return null

    const map = new Map<string, any>()
    for (const item of parsed.days) map.set(dayKey(new Date(item.t)), item)

    const records = recentDates(days).map((date) => {
      const hit = map.get(dayKey(date))
      return {
        date,
        steps: hit?.steps ?? 0,
        distance: hit?.distance ?? 0,
        flights: hit?.flights ?? 0,
      }
    })

    const hasData = records.some((r) => r.steps > 0 || r.distance > 0 || r.flights > 0)
    if (!hasData) return null

    return { days: records, source: "cache", updatedAt: parsed.updatedAt ?? Date.now() }
  } catch (error) {
    console.log("fitness: 读取缓存失败 ->", String(error))
    return null
  }
}

/* ------------------------------------------------------------------ *
 * 示例数据（未授权 / 无历史数据时占位）
 * ------------------------------------------------------------------ */

const SAMPLE_STEPS = [3722, 6273, 9253, 3650, 3544, 10991, 2]
const SAMPLE_FLIGHTS = [3, 5, 8, 2, 4, 12, 0]

function sampleData(dates: Date[]): FitnessData {
  const days = dates.map((date, i) => {
    const steps = SAMPLE_STEPS[i] ?? 0
    return {
      date,
      steps,
      distance: Math.round(steps * 0.72 * 10) / 10,
      flights: SAMPLE_FLIGHTS[i] ?? 0,
    }
  })
  return { days, source: "sample", updatedAt: Date.now() }
}

/* ------------------------------------------------------------------ *
 * 主入口
 * ------------------------------------------------------------------ */

export async function loadFitnessData(days: number = DAYS): Promise<FitnessData> {
  const dates = recentDates(days)

  // 没有 Scripting PRO 全量权限时，健康 API 会弹升级弹窗并报错。
  // 这里直接跳过健康查询，静默回退到缓存 / 示例数据。
  if (!Script.hasFullAccess()) {
    return readCache(days) ?? sampleData(dates)
  }

  const windows = dates.map((d) => ({ start: d.getTime(), end: addDays(d, 1).getTime() }))
  const startDate = new Date(windows[0].start)
  const endDate = new Date()

  try {
    // 三个查询并发发起，Scripting 会把 HealthKit 授权合并成一次弹窗
    const [stepSamples, distanceSamples, flightSamples] = await Promise.all([
      Health.queryQuantitySamples("stepCount", { startDate, endDate }),
      Health.queryQuantitySamples("distanceWalkingRunning", { startDate, endDate }),
      Health.queryQuantitySamples("flightsClimbed", { startDate, endDate }),
    ])

    const hasAny = stepSamples.length + distanceSamples.length + flightSamples.length > 0

    if (hasAny) {
      const steps = bucketSamples(stepSamples, HealthUnit.count(), windows)
      const distance = bucketSamples(distanceSamples, HealthUnit.meter(), windows)
      const flights = bucketSamples(flightSamples, HealthUnit.count(), windows)

      const records: DayRecord[] = dates.map((date, i) => ({
        date,
        steps: steps[i],
        distance: distance[i],
        flights: flights[i],
      }))

      writeCache(records)
      return { days: records, source: "health", updatedAt: Date.now() }
    }
  } catch (error) {
    console.log("fitness: 查询健康数据失败 ->", String(error))
  }

  // 未授权时 HealthKit 不会报错，只返回空数组
  const cached = readCache(days)
  if (cached) return cached

  return sampleData(dates)
}

/* ------------------------------------------------------------------ *
 * 展示格式化
 * ------------------------------------------------------------------ */

/** 距离：小于 1 公里用米，否则用公里 */
export function formatDistance(meters: number): { value: string; unit: string } {
  const safe = Number.isFinite(meters) ? Math.max(0, meters) : 0
  if (safe >= 1000) return { value: (safe / 1000).toFixed(2), unit: "km" }
  if (safe >= 100) return { value: safe.toFixed(0), unit: "m" }
  return { value: safe.toFixed(1), unit: "m" }
}

/** 整数千分位 */
export function formatInt(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0
  return safe.toLocaleString("en-US")
}

/**
 * 时间轴标签：最近两天显示「昨天 / 今天」，其余显示 M.D
 */
export function axisLabels(days: DayRecord[]): string[] {
  return days.map((record, index) => {
    const fromEnd = days.length - 1 - index
    if (fromEnd === 0) return "今天"
    if (fromEnd === 1) return "昨天"
    const month = record.date.getMonth() + 1
    const day = record.date.getDate()
    return `${month}.${day}`
  })
}

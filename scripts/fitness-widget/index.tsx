/**
 * index.tsx —— 在 Scripting App 内运行
 *
 * 用途：
 *   1. 首次运行时触发「健康」授权（小组件在后台刷新时无法弹授权框，
 *      所以必须先在 App 里授权一次）；
 *   2. 预览小组件效果；
 *   3. 手动刷新主屏幕上的小组件。
 */


import { Button, Navigation, NavigationStack, Script, Text, VStack, Widget, useState } from "scripting"

import { FitnessWidget, FitnessSmallWidget } from "./lib/views"
import type { FitnessData } from "./lib/core"
import { DAYS, loadFitnessData } from "./lib/core"

const SOURCE_LABEL: Record<string, string> = {
  health: "健康 App 实时数据",
  cache: "本地缓存（未授权或暂无新数据）",
  sample: "示例数据（请先授权健康数据）",
}

async function requestHealthPermission() {
  if (!Script.hasFullAccess()) {
    await Dialog.alert("需要 Scripting PRO 才能读取「健康」数据")
    return
  }
  // Scripting 会在首次调用需要受保护数据的 API 时自动弹出 HealthKit 授权框
  await Health.queryQuantitySamples("stepCount", { limit: 1 })
  await Health.queryQuantitySamples("distanceWalkingRunning", { limit: 1 })
  await Health.queryQuantitySamples("flightsClimbed", { limit: 1 })
}

function PreviewPage(props: { initial: FitnessData }) {
  const [data, setData] = useState<FitnessData>(props.initial)
  const [busy, setBusy] = useState(false)
  const hasAccess = Script.hasFullAccess()

  async function reload() {
    setBusy(true)
    try {
      // 先重新读取（健康数据 → 缓存 → 示例），再刷新主屏幕上的小组件
      const next = await loadFitnessData(DAYS)
      setData(next)
      Widget.reloadAll()
    } finally {
      setBusy(false)
    }
  }

  return (
    <VStack spacing={16} padding={20}>
      <Text font={"headline"}>健身 · 中号预览</Text>

      <FitnessWidget data={data} />

      <Text font={"headline"}>健身 · 小号预览</Text>

      <FitnessSmallWidget data={data} />

      <Text font={"footnote"} foregroundStyle={"secondaryLabel"}>
        数据来源：{SOURCE_LABEL[data.source] ?? data.source}
      </Text>

      {hasAccess ? null : (
        <Text font={"footnote"} foregroundStyle={"secondaryLabel"}>
          当前未开启 Scripting PRO，无法读取健康数据，已使用缓存 / 示例数据。
        </Text>
      )}

      <Button title="授权「健康」数据" action={requestHealthPermission} />
      <Button title={busy ? "正在重新加载…" : "重新加载数据"} action={reload} />
      <Button
        title="刷新主屏幕小组件"
        action={() => {
          Widget.reloadAll()
        }}
      />
    </VStack>
  )
}

async function run() {
  const initial = await loadFitnessData(DAYS)

  await Navigation.present(
    <NavigationStack>
      <PreviewPage initial={initial} />
    </NavigationStack>,
  )

  Script.exit()
}

run()

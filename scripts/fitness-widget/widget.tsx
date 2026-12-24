/**
 * widget.tsx —— 小组件入口
 *
 * Scripting 会把本文件作为 iOS 主屏幕小组件的渲染入口。
 * 只提供两个尺寸：systemSmall（小号）和 systemMedium（中号）；
 * 大号及其他尺寸一律按中号布局渲染。
 *
 * 注意：Widget.present() 之后执行上下文会立即销毁，
 * 所以所有数据读取都必须在 present 之前完成。
 */

import { Text, VStack, Widget } from "scripting"

import { FitnessWidget, FitnessSmallWidget } from "./lib/views"
import type { FitnessData } from "./lib/core"
import { DAYS, loadFitnessData } from "./lib/core"

/** 与设计稿一致的深色底 */
const BG = "#161618"

function fallbackView(message: string) {
  return (
    <VStack padding={16} alignment="leading" spacing={6} widgetBackground={BG}>
      <Text font={16} bold foregroundStyle="#FFFFFF">
        健身小组件
      </Text>
      <Text font={12} foregroundStyle="rgba(255,255,255,0.85)" lineLimit={3}>
        {message}
      </Text>
    </VStack>
  )
}

async function main() {
  let data: FitnessData | null = null
  let loadError = ""

  try {
    data = await loadFitnessData(DAYS)
  } catch (error: any) {
    loadError = String(error?.message ?? error)
    console.log("fitness widget: 数据加载失败 ->", loadError)
  }

  if (!data) {
    Widget.present(fallbackView(`数据加载失败：${loadError}`))
    return
  }

  // Prepare all data before present(); the widget context ends immediately after it.
  const view =
    Widget.family === "systemSmall" ? (
      <FitnessSmallWidget data={data} />
    ) : (
      <FitnessWidget data={data} />
    )

  Widget.present(view, {
    // 30 分钟后自动刷新一次；也可在 App 内调用 Widget.reloadAll() 手动刷新
    policy: "after",
    date: new Date(Date.now() + 1000 * 60 * 30),
  })
}

main().catch((error: any) => {
  const message = String(error?.message ?? error)
  console.log("fitness widget: 渲染失败 ->", message)
  Widget.present(fallbackView(`渲染失败：${message}`))
})

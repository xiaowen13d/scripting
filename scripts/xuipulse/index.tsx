import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  Picker,
  Script,
  ScrollView,
  SecureField,
  Section,
  Spacer,
  Text,
  TextField,
  VStack,
  Widget,
  useEffect,
  useState,
} from "scripting"
import {
  PanelStatus,
  fetchStatus,
  fmtBytes,
  fmtRate,
  fmtUptime,
  loadCache,
  loadConfig,
  loadSshSecret,
  loadToken,
  pct,
  saveConfig,
  saveSshSecret,
  saveToken,
} from "./core"
import { Bar, C, WidgetView, levelColor, quietLine } from "./views"

const STYLE_LIST = [
  { key: "curve", name: "曲线" },
  { key: "matrix", name: "矩阵" },
  { key: "rings", name: "圆环" },
  { key: "bars", name: "条形" },
  { key: "load", name: "负载" },
]
const STYLE_NAMES: Record<string, string> = {
  curve: "曲线",
  matrix: "矩阵",
  rings: "圆环",
  bars: "条形",
  load: "负载",
}


function StylePicker({
  title,
  family,
  current,
  config,
  status,
}: {
  title: string
  family: string
  current: string
  config: any
  status: PanelStatus
}) {
  const dismiss = Navigation.useDismiss()
  const small = family === "systemSmall"
  const card = (st: { key: string; name: string }) => (
    <VStack spacing={8} alignment="leading" onTapGesture={() => dismiss(st.key)}>
      <HStack spacing={6}>
        <Text
          font={15}
          fontWeight="semibold"
          foregroundStyle={current === st.key ? C.accent : C.text}
        >
          {st.name}
        </Text>
        {current === st.key ? (
          <Text font={13} fontWeight="bold" foregroundStyle={C.accent}>✓</Text>
        ) : null}
      </HStack>
      <VStack
        padding={current === st.key ? 3 : 0}
        background={current === st.key ? C.accent : "rgba(0,0,0,0)"}
        clipShape={{ type: "rect", cornerRadius: 27 }}
      >
        <VStack
          frame={small ? { width: 158, height: 158 } : { height: 160 }}
          clipShape={{ type: "rect", cornerRadius: 24 }}
        >
          <WidgetView config={config} s={status} family={family} style={st.key} />
        </VStack>
      </VStack>
    </VStack>
  )
  const pairs: { key: string; name: string }[][] = []
  for (let k = 0; k < STYLE_LIST.length; k += 2) pairs.push(STYLE_LIST.slice(k, k + 2))
  return (
    <ScrollView>
      <VStack spacing={16} padding={16} alignment="leading">
        <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
          <Text font={22} fontWeight="bold" foregroundStyle={C.text}>{title}</Text>
          <Spacer />
          <Text
            font={15}
            fontWeight="semibold"
            foregroundStyle={C.accent}
            onTapGesture={() => dismiss(undefined)}
          >
            取消
          </Text>
        </HStack>
        <Text font={13} foregroundStyle={C.muted}>点任意一张示意图即可选用</Text>
        {small
          ? pairs.map((pair) => (
              <HStack spacing={16} alignment="top">
                {pair.map((st) => card(st))}
              </HStack>
            ))
          : STYLE_LIST.map((st) => card(st))}
      </VStack>
    </ScrollView>
  )
}

function IconChip({ symbol, color }: { symbol: string; color: string }) {
  return (
    <VStack
      frame={{ width: 30, height: 30 }}
      background={color}
      clipShape={{ type: "rect", cornerRadius: 8 }}
    >
      <Image systemName={symbol} font={{ name: "system", size: 15 }} foregroundStyle="#FFFFFF" />
    </VStack>
  )
}

function FieldRow({ label, children }: { label: string; children: any }) {
  return (
    <HStack spacing={12}>
      <Text font={15} foregroundStyle={C.text} frame={{ width: 84, alignment: "leading" }}>
        {label}
      </Text>
      {children}
    </HStack>
  )
}

function SecretField({
  title,
  value,
  onChanged,
}: {
  title: string
  value: string
  onChanged: (v: string) => void
}) {
  const [visible, setVisible] = useState(false)
  return (
    <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
      {visible ? (
        <TextField title={title} value={value} onChanged={onChanged} />
      ) : (
        <SecureField title={title} value={value} onChanged={onChanged} />
      )}
      <Spacer />
      <Image
        systemName={visible ? "eye.fill" : "eye.slash.fill"}
        font={{ name: "system", size: 17 }}
        foregroundStyle={visible ? C.accent : C.muted}
        onTapGesture={() => setVisible(!visible)}
      />
    </HStack>
  )
}

function App() {
  const config = loadConfig()
  const [name, setName] = useState(config.name)
  const [baseUrl, setBaseUrl] = useState(config.baseUrl)
  const [refreshMinutes, setRefreshMinutes] = useState(String(config.refreshMinutes))
  const [smallStyle, setSmallStyle] = useState(config.smallStyle || "bars")
  const [mediumStyle, setMediumStyle] = useState(config.mediumStyle || "curve")
  const [token, setToken] = useState("")
  const [transport, setTransport] = useState(config.transport || "panel")
  const [sshHost, setSshHost] = useState(config.sshHost || "")
  const [sshPort, setSshPort] = useState(String(config.sshPort || 22))
  const [sshUser, setSshUser] = useState(config.sshUser || "root")
  const [sshAuth, setSshAuth] = useState(config.sshAuth || "password")
  const [sshSecret, setSshSecret] = useState("")
  const [status, setStatus] = useState<PanelStatus | null>(loadCache())
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(
    ""
  )

  const refresh = async () => {
    setBusy(true)
    try {
      const s = await fetchStatus()
      setStatus(s)
      setMessage("已更新")
      Widget.reloadAll()
    } catch (e: any) {
      setMessage("刷新失败：" + String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }

  // Tapping the Home Screen widget opens this page: refresh immediately
  // (panel or SSH) and push the fresh data back to the widget.
  useEffect(() => {
    refresh()
  }, [])

  const saveAndTest = async () => {
    saveConfig({
      name: name.trim() || "我的服务器",
      baseUrl: baseUrl.trim(),
      refreshMinutes: parseInt(refreshMinutes) || 15,
      smallStyle,
      mediumStyle,
      transport,
      sshHost: sshHost.trim(),
      sshPort: parseInt(sshPort) || 22,
      sshUser: sshUser.trim() || "root",
      sshAuth,
    })
    if (token.trim()) saveToken(token.trim())
    if (sshSecret.trim()) saveSshSecret(sshSecret.trim())
    setToken("")
    setSshSecret("")
    await refresh()
  }


  const previewStatus: PanelStatus =
    status ||
    ({
      cpuPct: 2, cores: 1, memUsed: 512 * 1048576, memTotal: 1024 * 1048576,
      swapUsed: 200 * 1048576, swapTotal: 1024 * 1048576,
      diskUsed: 5 * 1073741824, diskTotal: 20 * 1073741824,
      load1: 0.08, load5: 0.03, load15: 0.01, uptimeSec: 48 * 86400,
      tcpCount: 49, udpCount: 3, netUpRate: 3200, netDownRate: 1600,
      netSent: 230 * 1073741824, netRecv: 206 * 1073741824,
      xrayState: "running", xrayVersion: "", panelVersion: "", publicIp: "",
      inbounds: [], latencyMs: 0, updatedAt: Date.now(),
      history: Array.from({ length: 18 }, (_, k) => ({
        t: Date.now() - (17 - k) * 300000,
        cpu: 2 + Math.abs(Math.sin(k * 1.3)) * 14,
        mem: 48 + Math.sin(k * 0.7) * 5,
        disk: 26,
      })),
    } as PanelStatus)
  const previewConfig = { ...loadConfig(), name, smallStyle, mediumStyle }
  const memPct = status ? pct(status.memUsed, status.memTotal) : 0
  const diskPct = status ? pct(status.diskUsed, status.diskTotal) : 0

  return (
    <List navigationTitle="XuiPulse">
      <Section header={<Text>状态</Text>}>
        <Text font={15} foregroundStyle={C.text}>
          {status ? quietLine(status) : "还没有数据，保存连接后自动刷新"}
        </Text>
        <Text font={12} foregroundStyle={C.muted}>
          {status
            ? "Xray " + (status.xrayState === "running" ? "在线" : status.xrayState) +
              " · 连接 " + (status.tcpCount + status.udpCount) +
              " · 累计 ↙" + fmtBytes(status.netRecv) + " ↗" + fmtBytes(status.netSent)
            : "正常时这里只说一句，不打扰。"}
        </Text>
      </Section>
      <Section header={<Text>小组件款式</Text>}>
        {[
          { key: "small", title: "小号组件", family: "systemSmall", current: smallStyle, symbol: "square.grid.2x2.fill", color: "#0A84FF" },
          { key: "medium", title: "中号组件", family: "systemMedium", current: mediumStyle, symbol: "rectangle.grid.1x2.fill", color: "#0A84FF" },
        ].map((group) => (
          <HStack
            spacing={6}
            frame={{ maxWidth: "infinity" }}
            onTapGesture={async () => {
              const picked = await Navigation.present({
                element: (
                  <StylePicker
                    title={group.title}
                    family={group.family}
                    current={group.current}
                    config={previewConfig}
                    status={previewStatus}
                  />
                ),
              })
              if (!picked) return
              if (group.key === "small") {
                setSmallStyle(picked)
                saveConfig({ ...loadConfig(), smallStyle: picked })
              } else {
                setMediumStyle(picked)
                saveConfig({ ...loadConfig(), mediumStyle: picked })
              }
              Widget.reloadAll()
            }}
          >
            <IconChip symbol={group.symbol} color={group.color} />
            <Text font={16} foregroundStyle={C.text}>{group.title}</Text>
            <Spacer />
            <Text font={14} foregroundStyle={C.muted}>
              {STYLE_NAMES[group.current] || group.current}
            </Text>
            <Text font={13} foregroundStyle={C.muted}>›</Text>
          </HStack>
        ))}
        <Text font={12} foregroundStyle={C.muted}>
          点「小号组件」或「中号组件」弹出选择窗口，点示意图即选用，桌面同步刷新。大号固定为矩阵+入站列表。
        </Text>
      </Section>

      <Section header={<Text>连接设置</Text>}>
        <FieldRow label="名称">
          <TextField title="我的服务器" value={name} onChanged={setName} />
        </FieldRow>
        <Picker title="连接方式" value={transport} onChanged={(v: string) => setTransport(v)}>
          <Text tag={"panel" as any}>面板 MCP</Text>
          <Text tag={"ssh" as any}>SSH 直连</Text>
        </Picker>
        {transport === "ssh" ? (
          <>
            <FieldRow label="SSH 主机">
              <TextField title="IP 或域名" value={sshHost} onChanged={setSshHost} />
            </FieldRow>
            <FieldRow label="SSH 端口">
              <TextField title="22" value={sshPort} onChanged={setSshPort} />
            </FieldRow>
            <FieldRow label="用户名">
              <TextField title="root" value={sshUser} onChanged={setSshUser} />
            </FieldRow>
            <Picker title="认证方式" value={sshAuth} onChanged={(v: string) => setSshAuth(v)}>
              <Text tag={"password" as any}>密码</Text>
              <Text tag={"key" as any}>私钥</Text>
            </Picker>
            <FieldRow label={sshAuth === "key" ? "私钥" : "SSH 密码"}>
              <SecretField
                title={
                  loadSshSecret()
                    ? "已保存，留空不改"
                    : sshAuth === "key"
                      ? "粘贴 OpenSSH 私钥"
                      : "输入密码"
                }
                value={sshSecret}
                onChanged={setSshSecret}
              />
            </FieldRow>
            <Text font={12} foregroundStyle={C.muted}>
              SSH 直连采集 CPU/内存/磁盘/负载/带宽/连接数，不显示入站列表。无 PRO 时自动用内置 shell ssh；小组件里 shell 可能不可用，此时显示缓存，在 App 里刷新一次即可。密码/私钥只存本机钥匙串。
            </Text>
          </>
        ) : (
          <>
            <FieldRow label="面板地址">
              <TextField title="https://…" value={baseUrl} onChanged={setBaseUrl} />
            </FieldRow>
            <FieldRow label="API 令牌">
              <SecretField
                title={loadToken() ? "已保存，留空不改" : "粘贴令牌"}
                value={token}
                onChanged={setToken}
              />
            </FieldRow>
          </>
        )}
        <Picker title="小组件刷新间隔" value={refreshMinutes} onChanged={(v: string) => setRefreshMinutes(v)}>
          <Text tag={"5" as any}>5 分钟</Text>
          <Text tag={"15" as any}>15 分钟</Text>
          <Text tag={"30" as any}>30 分钟</Text>
          <Text tag={"60" as any}>60 分钟</Text>
        </Picker>
        <Button title={busy ? "保存中…" : "保存并测试连接"} buttonStyle="glassProminent" action={saveAndTest} />
        {message ? <Text font={12} foregroundStyle={C.muted}>{message}</Text> : null}
      </Section>

      <Section header={<Text>添加小组件</Text>}>
        <Text font={12} foregroundStyle={C.muted}>
          长按桌面空白处 → 添加小组件 → Scripting → 选择 XuiPulse，可添加多个。款式在上方「小组件款式」里选，小号中号分开设置。全部跟随系统深浅色。令牌只保存在本机钥匙串，不随脚本包分发。
        </Text>
      </Section>
    </List>
  )
}

async function main() {
  await Navigation.present({ element: <App /> })
  Script.exit()
}

main()

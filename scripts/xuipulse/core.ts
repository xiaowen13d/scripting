// XuiPulse core: talks to the 3x-ui panel built-in MCP server.
// Panel base URL lives in shared Storage so the widget can read it.
// The API token lives in the per-script Keychain, never in the package.

export interface PanelConfig {
  baseUrl: string
  name: string
  refreshMinutes: number
  smallStyle?: string
  mediumStyle?: string
  transport?: string
  sshHost?: string
  sshPort?: number
  sshUser?: string
  sshAuth?: string
}

export interface InboundInfo {
  id: number
  remark: string
  protocol: string
  port: number
  enable: boolean
  up: number
  down: number
}

export interface PanelStatus {
  cpuPct: number
  cores: number
  memUsed: number
  memTotal: number
  swapUsed: number
  swapTotal: number
  diskUsed: number
  diskTotal: number
  load1: number
  load5: number
  load15: number
  uptimeSec: number
  tcpCount: number
  udpCount: number
  netUpRate: number
  netDownRate: number
  netSent: number
  netRecv: number
  xrayState: string
  xrayVersion: string
  panelVersion: string
  publicIp: string
  inbounds: InboundInfo[]
  latencyMs: number
  updatedAt: number
  history?: { t: number; cpu: number; mem: number; disk: number }[]
}

const CONFIG_KEY = "xuipulse_config_v1"
const CACHE_KEY = "xuipulse_cache_v1"
const TOKEN_KEY = "xuipulse_api_token"
const SSH_SECRET_KEY = "xuipulse_ssh_secret"

export const DEFAULT_BASE_URL = "https://your-panel.example.com:8080"

export function loadConfig(): PanelConfig {
  const raw = Storage.get<PanelConfig>(CONFIG_KEY, { shared: true })
  return {
    baseUrl: raw?.baseUrl || DEFAULT_BASE_URL,
    name: raw?.name || "我的服务器",
    refreshMinutes: raw?.refreshMinutes || 15,
    smallStyle: raw?.smallStyle || "bars",
    mediumStyle: raw?.mediumStyle || "curve",
    transport: raw?.transport || "panel",
    sshHost: raw?.sshHost || "",
    sshPort: raw?.sshPort || 22,
    sshUser: raw?.sshUser || "root",
    sshAuth: raw?.sshAuth || "password",
  }
}

export function saveConfig(config: PanelConfig) {
  Storage.set(CONFIG_KEY, config, { shared: true })
}

export function saveToken(token: string) {
  if (token) Keychain.set(TOKEN_KEY, token)
}

export function loadToken(): string {
  return Keychain.get(TOKEN_KEY) || ""
}

export function saveSshSecret(secret: string) {
  if (secret) Keychain.set(SSH_SECRET_KEY, secret)
}

export function loadSshSecret(): string {
  return Keychain.get(SSH_SECRET_KEY) || ""
}

export function loadCache(): PanelStatus | null {
  return Storage.get<PanelStatus>(CACHE_KEY, { shared: true }) || null
}

function saveCache(status: PanelStatus) {
  Storage.set(CACHE_KEY, status, { shared: true })
}

export function pct(used: number, total: number): number {
  if (!total) return 0
  return Math.min(100, Math.max(0, (used / total) * 100))
}

export function fmtBytes(n: number): string {
  if (!n) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB", "PB"]
  let v = n
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return (v >= 100 ? Math.round(v) : v.toFixed(1)) + " " + units[i]
}

export function fmtRate(n: number): string {
  return fmtBytes(n) + "/s"
}

export function fmtUptime(sec: number): string {
  const d = Math.floor(sec / 86400)
  const h = Math.floor((sec % 86400) / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (d > 0) return d + "天" + h + "小时"
  if (h > 0) return h + "小时" + m + "分"
  return m + "分钟"
}

export function fmtClock(ts: number): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, "0")
  const mm = String(d.getMinutes()).padStart(2, "0")
  return hh + ":" + mm
}

// Minimal MCP Streamable HTTP client: initialize, initialized, tools/call.
class McpClient {
  private session = ""
  private seq = 0
  constructor(private endpoint: string, private token: string) {}

  private async send(method: string, params: any, notification = false): Promise<any> {
    this.seq += 1
    const id = notification ? undefined : this.seq
    const body: any = { jsonrpc: "2.0", method, params }
    if (id !== undefined) body.id = id
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
      Authorization: "Bearer " + this.token,
    }
    if (this.session) headers["Mcp-Session-Id"] = this.session
    const response = await fetch(this.endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      timeout: 20,
    } as any)
    try {
      const sid =
        response.headers?.get?.("mcp-session-id") ||
        response.headers?.get?.("Mcp-Session-Id") ||
        ""
      if (sid) this.session = sid
    } catch {}
    if (notification) return null
    const text = await response.text()
    if (!response.ok) {
      const hint =
        response.status === 403
          ? "令牌权限范围不足，请在面板重建令牌并勾选服务器状态/入站等只读权限（或全选只读）"
          : response.status === 404
            ? "确认 MCP 已启用且令牌有效"
            : "请稍后重试"
      throw new Error(
        "面板返回 HTTP " + response.status + "（" + method + "）：" + hint +
          (text ? " · " + text.slice(0, 120) : "")
      )
    }
    // Response is either plain JSON or an SSE stream of data: lines.
    let payload: any = null
    try {
      payload = JSON.parse(text)
    } catch {
      for (const line of text.split("\n")) {
        if (line.startsWith("data:")) {
          try {
            const msg = JSON.parse(line.slice(5).trim())
            if (msg.id === id) payload = msg
          } catch {}
        }
      }
    }
    if (!payload) throw new Error("面板响应无法解析")
    if (payload.error) throw new Error("MCP 错误：" + (payload.error.message || "未知"))
    return payload.result
  }

  async callTool(name: string, args: any = {}): Promise<any> {
    const result = await this.send("tools/call", { name, arguments: args })
    if (result?.isError) {
      throw new Error(result.content?.[0]?.text || "工具调用失败")
    }
    const text = result?.content?.[0]?.text || ""
    try {
      return JSON.parse(text)
    } catch {
      return text
    }
  }

  async init() {
    await this.send("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "XuiPulse", version: "1.0.0" },
    })
    await this.send("notifications/initialized", {}, true)
  }
}


// ---- SSH transport (optional alternative to panel MCP) ----
// Official SSH API needs PRO; falls back to built-in shell ssh (askpass/key file).
const SSH_COMMAND = [
  "read_cpu() { awk '/^cpu /{print $2,$3,$4,$5,$6,$7,$8,$9}' /proc/stat; }",
  "read_net() { awk -F'[: ]+' '$2!=\"lo\" && NF>10 {rx+=$3; tx+=$11} END{print rx+0, tx+0}' /proc/net/dev; }",
  "set -- $(read_cpu); u1=$1; n1=$2; s1=$3; i1=$4; w1=$5; q1=$6; sq1=$7; st1=$8",
  "set -- $(read_net); rx1=$1; tx1=$2",
  "sleep 1",
  "set -- $(read_cpu); u2=$1; n2=$2; s2=$3; i2=$4; w2=$5; q2=$6; sq2=$7; st2=$8",
  "set -- $(read_net); rx2=$1; tx2=$2",
  "awk -v u1=$u1 -v n1=$n1 -v s1=$s1 -v i1=$i1 -v w1=$w1 -v q1=$q1 -v sq1=$sq1 -v st1=$st1 -v u2=$u2 -v n2=$n2 -v s2=$s2 -v i2=$i2 -v w2=$w2 -v q2=$q2 -v sq2=$sq2 -v st2=$st2 -v rx1=$rx1 -v tx1=$tx1 -v rx2=$rx2 -v tx2=$tx2 'BEGIN{total=(u2+n2+s2+i2+w2+q2+sq2+st2)-(u1+n1+s1+i1+w1+q1+sq1+st1); if(total<=0) total=1; printf \"cpu_pct=%.1f\\n\",100*(1-(i2-i1)/total); printf \"net_rx_rate=%d\\n\",rx2-rx1; printf \"net_tx_rate=%d\\n\",tx2-tx1; printf \"net_rx_total=%d\\n\",rx2; printf \"net_tx_total=%d\\n\",tx2}'",
  "awk '/^MemTotal:/{mt=$2} /^MemAvailable:/{ma=$2} /^SwapTotal:/{st=$2} /^SwapFree:/{sf=$2} END{printf \"mem_total_kb=%d\\nmem_used_kb=%d\\nswap_total_kb=%d\\nswap_used_kb=%d\\n\",mt,mt-ma,st,st-sf}' /proc/meminfo",
  "awk '{printf \"load1=%s\\nload5=%s\\nload15=%s\\n\",$1,$2,$3}' /proc/loadavg",
  "df -Pk / | awk 'NR==2{printf \"disk_total_kb=%d\\ndisk_used_kb=%d\\n\",$2,$3}'",
  "awk '{printf \"uptime_sec=%d\\n\",$1}' /proc/uptime",
  "echo \"cores=$(nproc 2>/dev/null || grep -c ^processor /proc/cpuinfo)\"",
  "echo \"tcp_count=$(ss -tn state established 2>/dev/null | tail -n +2 | wc -l)\"",
  "echo \"udp_count=$(ss -un 2>/dev/null | tail -n +2 | wc -l)\"",
  "pgrep -x xray >/dev/null && echo \"xray_state=running\" || echo \"xray_state=stopped\"",
].join("\n")

function shellQuote(text: string): string {
  return "'" + text.replace(/'/g, "'\\''") + "'"
}

async function shellSshExec(config: PanelConfig, command: string): Promise<string> {
  const secret = loadSshSecret()
  if (!secret) throw new Error("尚未保存 SSH 密码或私钥")
  const dir = FileManager.documentsDirectory + "/xuipulse"
  try { FileManager.createDirectorySync(dir, true) } catch {}
  const base =
    "ssh -p " + (config.sshPort || 22) +
    " -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null" +
    " -o ConnectTimeout=10 -o ServerAliveInterval=5 "
  const target = shellQuote((config.sshUser || "root") + "@" + (config.sshHost || ""))
  const remote = shellQuote(command)
  let cmd: string
  let env: Record<string, string> = {}
  if (config.sshAuth !== "key") {
    const askpass = dir + "/askpass.sh"
    FileManager.writeAsStringSync(askpass, "#!/bin/sh\nprintf %s \"$XP_PASS\"\n")
    await Shell.run("chmod 700 " + shellQuote(askpass), { timeout: 10 })
    cmd = base + "-o PreferredAuthentications=password,keyboard-interactive -o PubkeyAuthentication=no " + target + " " + remote
    env = { XP_PASS: secret, SSH_ASKPASS: askpass, SSH_ASKPASS_REQUIRE: "force", DISPLAY: ":0" }
  } else {
    const keyPath = dir + "/key"
    FileManager.writeAsStringSync(keyPath, secret.endsWith("\n") ? secret : secret + "\n")
    await Shell.run("chmod 600 " + shellQuote(keyPath), { timeout: 10 })
    cmd = base + "-o BatchMode=yes -i " + shellQuote(keyPath) + " " + target + " " + remote
  }
  const result = await Shell.run(cmd, { timeout: 45, env })
  if (result.timedOut) throw new Error("SSH 连接超时，检查主机/端口/防火墙")
  const output = String(result.output || "")
  if (result.exitCode !== 0 && !output.includes("mem_total_kb=")) {
    throw new Error("SSH 失败（exit " + result.exitCode + "）：" + output.slice(-300))
  }
  return output
}

async function sshApiExec(config: PanelConfig, command: string): Promise<string> {
  const secret = loadSshSecret()
  if (!secret) throw new Error("尚未保存 SSH 密码或私钥")
  const user = config.sshUser || "root"
  let method: any
  if (config.sshAuth !== "key") {
    method = SSHAuthenticationMethod.passwordBased(user, secret)
  } else {
    const keyData = Data.fromString(secret)
    if (!keyData) throw new Error("私钥内容无法解析")
    method =
      SSHAuthenticationMethod.ed25519(user, keyData) ||
      SSHAuthenticationMethod.rsa(user, keyData)
    if (!method) throw new Error("私钥格式不支持，请确认是未加密的 OpenSSH 私钥")
  }
  const ssh = await SSHClient.connect({
    host: config.sshHost || "",
    port: config.sshPort || 22,
    authenticationMethod: method,
    reconnect: "never",
  })
  try {
    const out = await ssh.executeCommand(command, {
      inShell: true,
      includeStderr: true,
      maxResponseSize: 262144,
    })
    return String(out)
  } finally {
    await ssh.close().catch(() => {})
  }
}

async function fetchViaSsh(config: PanelConfig): Promise<PanelStatus> {
  if (!config.sshHost) throw new Error("尚未填写 SSH 主机")
  const started = Date.now()
  let text: string
  try {
    text = await sshApiExec(config, SSH_COMMAND)
  } catch (e: any) {
    try {
      text = await shellSshExec(config, SSH_COMMAND)
    } catch {
      throw e
    }
  }
  const kv: Record<string, string> = {}
  for (const line of text.split("\n")) {
    const idx = line.indexOf("=")
    if (idx > 0) kv[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
  }
  const num = (key: string) => {
    const v = parseFloat(kv[key] || "0")
    return isNaN(v) ? 0 : v
  }
  if (!kv["mem_total_kb"]) throw new Error("采集输出不完整，主机可能不是 Linux")
  return {
    cpuPct: num("cpu_pct"),
    cores: num("cores") || 1,
    memUsed: num("mem_used_kb") * 1024,
    memTotal: num("mem_total_kb") * 1024,
    swapUsed: num("swap_used_kb") * 1024,
    swapTotal: num("swap_total_kb") * 1024,
    diskUsed: num("disk_used_kb") * 1024,
    diskTotal: num("disk_total_kb") * 1024,
    load1: num("load1"),
    load5: num("load5"),
    load15: num("load15"),
    uptimeSec: num("uptime_sec"),
    tcpCount: num("tcp_count"),
    udpCount: num("udp_count"),
    netUpRate: num("net_tx_rate"),
    netDownRate: num("net_rx_rate"),
    netSent: num("net_tx_total"),
    netRecv: num("net_rx_total"),
    xrayState: kv["xray_state"] || "unknown",
    xrayVersion: "",
    panelVersion: "",
    publicIp: config.sshHost || "",
    inbounds: [],
    latencyMs: Date.now() - started,
    updatedAt: Date.now(),
  }
}

function appendHistory(status: PanelStatus) {
  const prev = loadCache()
  const hist = (prev?.history || []).filter((h) => status.updatedAt - h.t < 6 * 3600 * 1000)
  const last = hist[hist.length - 1]
  if (!last || status.updatedAt - last.t >= 60 * 1000) {
    hist.push({
      t: status.updatedAt,
      cpu: status.cpuPct,
      mem: pct(status.memUsed, status.memTotal),
      disk: pct(status.diskUsed, status.diskTotal),
    })
  }
  status.history = hist.slice(-36)
}

export async function fetchStatus(): Promise<PanelStatus> {
  const config = loadConfig()
  if (config.transport === "ssh") {
    const status = await fetchViaSsh(config)
    appendHistory(status)
    saveCache(status)
    return status
  }
  const token = loadToken()
  if (!token) throw new Error("尚未保存 API 令牌，打开 XuiPulse 填写")
  const base = config.baseUrl.replace(/\/+$/, "")
  const client = new McpClient(base + "/panel/api/mcp", token)
  const started = Date.now()
  await client.init()
  const s = await client.callTool("get_server_status")
  let inbounds: InboundInfo[] = []
  try {
    const list = await client.callTool("list_inbounds")
    const items = Array.isArray(list) ? list : list?.obj || []
    inbounds = items.map((it: any) => ({
      id: it.id,
      remark: it.remark || "",
      protocol: it.protocol || "",
      port: it.port || 0,
      enable: !!it.enable,
      up: it.up || 0,
      down: it.down || 0,
    }))
  } catch {}
  const status: PanelStatus = {
    cpuPct: s.cpu || 0,
    cores: s.cpuCores || 1,
    memUsed: s.mem?.current || 0,
    memTotal: s.mem?.total || 0,
    swapUsed: s.swap?.current || 0,
    swapTotal: s.swap?.total || 0,
    diskUsed: s.disk?.current || 0,
    diskTotal: s.disk?.total || 0,
    load1: s.loads?.[0] || 0,
    load5: s.loads?.[1] || 0,
    load15: s.loads?.[2] || 0,
    uptimeSec: s.uptime || 0,
    tcpCount: s.tcpCount || 0,
    udpCount: s.udpCount || 0,
    netUpRate: s.netIO?.up || 0,
    netDownRate: s.netIO?.down || 0,
    netSent: s.netTraffic?.sent || 0,
    netRecv: s.netTraffic?.recv || 0,
    xrayState: s.xray?.state || "unknown",
    xrayVersion: s.xray?.version || "",
    panelVersion: s.panelVersion || "",
    publicIp: s.publicIP?.ipv4 || "",
    inbounds,
    latencyMs: Date.now() - started,
    updatedAt: Date.now(),
  }
  appendHistory(status)
  saveCache(status)
  return status
}

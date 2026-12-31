import {
  Button,
  Circle,
  HStack,
  Image,
  Link,
  Label,
  List,
  Navigation,
  NavigationStack,
  Path,
  Picker,
  Rectangle,
  Script,
  Section,
  Slider,
  Spacer,
  Text,
  Toggle,
  TextField,
  VStack,
  WebView,
  Widget,
  useMemo,
  useState,
  ZStack,
} from "scripting";
import { KEYS } from "./lib/keys";
import { MapStyle } from "./lib/map";
import { StreetMap } from "./lib/streetLayer";
import { cleanupLegacyMapCache, loadVectorMap, readCached } from "./lib/vectorMap";
import {
  DEFAULT_EMOJI,
  DEFAULT_NAME,
  Weather,
  WEATHER_SOURCES,
  WeatherSource,
  collectData,
  formatClock,
  loadSettings,
  rainNote,
  skyInfo,
  sourceLabel,
  verifySource,
} from "./lib/core";
import {
  CROP_BOX,
  CropRect,
  clampOffset,
  coverSize,
  cropRectFromTransform,
  renderCroppedAvatar,
} from "./lib/avatar";

type CropSession = {
  sourcePath: string;
  width: number;
  height: number;
  result: CropRect | null;
};

// 裁剪页通过模块级会话回传结果，避免跨页面传递回调
let cropSession: CropSession | null = null;
let cropDragBase = { x: 0, y: 0, active: false };
// 把地图来源转成一句话，方便在设置页「状态」里确认当前用的是哪种地图
// 把地图判断结果转成一句话，显示在设置页「状态」里
// 地图现在由 OpenStreetMap 矢量数据自绘，这里只在「状态」里显示样式与更新时间
function mapSourceNote(): string {
  const style = Storage.get<string>(KEYS.mapStyle) || "color";
  const styleName = style === "gray" ? "浅色地图" : "彩色地图";
  const meta = Storage.get<{ fetchedAt: number }>(KEYS.vectorMap);
  if (!meta) return ` · 地图：矢量地图（${styleName}），小组件刷新后生成`;
  return ` · 地图：矢量地图（${styleName}）· 数据 ${formatClock(meta.fetchedAt)}`;
}

function AvatarPreview({ path, emoji }: { path: string | null; emoji: string }) {
  return (
    <ZStack
      frame={{ width: 40, height: 40 }}
      background="secondarySystemGroupedBackground"
      clipShape="capsule"
    >
      {path ? (
        <Image
          filePath={path}
          resizable
          scaleToFill
          frame={{ width: 40, height: 40 }}
        />
      ) : (
        <Text font={20}>{emoji}</Text>
      )}
    </ZStack>
  );
}

// 头像裁剪页：作为 fullScreenCover 弹出，拖动图片 + 滑块/按钮缩放，圆内即最终头像
function AvatarCropper({ onClose }: { onClose: () => void }) {
  const session = cropSession;
  const imgW = session?.width ?? 1;
  const imgH = session?.height ?? 1;
  const { dispW, dispH } = coverSize(imgW, imgH);
  const [scale, setScale] = useState<number>(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  function applyScale(next: number) {
    const s = Math.min(4, Math.max(1, next));
    setScale(s);
    setOffset(clampOffset(s, offset.x, offset.y, dispW, dispH));
  }

  function applyOffset(x: number, y: number) {
    setOffset(clampOffset(scale, x, y, dispW, dispH));
  }

  function reset() {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }

  function confirm() {
    if (session) {
      session.result = cropRectFromTransform(imgW, imgH, {
        scale,
        offsetX: offset.x,
        offsetY: offset.y,
      });
    }
    onClose();
  }

  function cancel() {
    if (session) session.result = null;
    onClose();
  }

  const radius = CROP_BOX / 2 - 4;
  const maskOuter = CROP_BOX / Math.SQRT2 + 12;
  const maskWidth = maskOuter - radius;
  const maskDiameter = radius * 2 + maskWidth;
  const third = CROP_BOX / 3;

  return (
    <VStack
      spacing={0}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      background="systemBackground"
    >
      <HStack
        spacing={8}
        padding={{ top: 14, bottom: 10, leading: 16, trailing: 16 }}
      >
        <Button title="取消" action={cancel} />
        <Spacer />
        <Text fontWeight="semibold">选取头像区域</Text>
        <Spacer />
        <Button
          action={confirm}
          disabled={!session}
        >
          <Text fontWeight="semibold">使用</Text>
        </Button>
      </HStack>

      <Spacer />

      <Text
        font="footnote"
        foregroundStyle="secondaryLabel"
        padding={{ leading: 20, trailing: 20, bottom: 12 }}
      >
        拖动图片选择位置，用下方滑块或按钮放大，圆形范围内即为头像
      </Text>

      <ZStack
        alignment="center"
        frame={{ width: CROP_BOX, height: CROP_BOX }}
        background="#000000"
        clipShape={{ type: "rect", cornerRadius: 0 }}
        onDragGesture={{
          minDistance: 2,
          onChanged: (d) => {
            if (!cropDragBase.active) {
              cropDragBase = { x: offset.x, y: offset.y, active: true };
            }
            applyOffset(
              cropDragBase.x + d.translation.width,
              cropDragBase.y + d.translation.height
            );
          },
          onEnded: () => {
            cropDragBase.active = false;
          },
        }}
      >
        <ZStack
          alignment="center"
          frame={{ width: CROP_BOX, height: CROP_BOX }}
          offset={{ x: offset.x, y: offset.y }}
        >
          <ZStack
            alignment="center"
            scaleEffect={scale}
            frame={{ width: dispW, height: dispH }}
          >
            {session ? (
              <Image
                filePath={session.sourcePath}
                resizable
                scaleToFill
                frame={{ width: dispW, height: dispH }}
              />
            ) : null}
          </ZStack>
        </ZStack>

        {/* 圆外压暗 + 白色圆形选区边框 */}
        <Circle
          stroke={{ shapeStyle: "rgba(0,0,0,0.48)", strokeStyle: { lineWidth: maskWidth } }}
          frame={{ width: maskDiameter, height: maskDiameter }}
        />
        <Circle
          stroke={{ shapeStyle: "rgba(255,255,255,0.92)", strokeStyle: { lineWidth: 2 } }}
          frame={{ width: radius * 2, height: radius * 2 }}
        />
        {/* 九宫格参考线 */}
        <Rectangle
          fill="rgba(255,255,255,0.28)"
          frame={{ width: 1, height: CROP_BOX }}
          offset={{ x: third - CROP_BOX / 2, y: 0 }}
        />
        <Rectangle
          fill="rgba(255,255,255,0.28)"
          frame={{ width: 1, height: CROP_BOX }}
          offset={{ x: third * 2 - CROP_BOX / 2, y: 0 }}
        />
        <Rectangle
          fill="rgba(255,255,255,0.28)"
          frame={{ width: CROP_BOX, height: 1 }}
          offset={{ x: 0, y: third - CROP_BOX / 2 }}
        />
        <Rectangle
          fill="rgba(255,255,255,0.28)"
          frame={{ width: CROP_BOX, height: 1 }}
          offset={{ x: 0, y: third * 2 - CROP_BOX / 2 }}
        />
      </ZStack>

      <VStack alignment="leading" spacing={12} padding={{ top: 20, leading: 20, trailing: 20 }}>
        <HStack spacing={10}>
          <Text font="caption" foregroundStyle="secondaryLabel">
            缩放
          </Text>
          <Slider min={1} max={4} step={0.01} value={scale} onChanged={applyScale} />
        </HStack>
        <HStack spacing={10}>
          <Button
            title="缩小"
            systemImage="minus.magnifyingglass"
            buttonStyle="bordered"
            action={() => applyScale(scale / 1.3)}
          />
          <Button
            title="放大"
            systemImage="plus.magnifyingglass"
            buttonStyle="bordered"
            action={() => applyScale(scale * 1.3)}
          />
          <Button
            title="重置"
            buttonStyle="bordered"
            action={reset}
          />
        </HStack>
        <Button
          title="使用此区域"
          systemImage="checkmark"
          buttonStyle="borderedProminent"
          action={confirm}
        />
      </VStack>
      <Spacer />
    </VStack>
  );
}


const CAIYUN_URL = "https://platform.caiyunapp.com/";

// Picker 的 tag 在类型上标为 number，运行时实际是字符串；这里统一包一层以满足类型检查
const pickTag = (value: string) => value as unknown as number;

// 内嵌网页登录页：不依赖 Safari 模块与弹窗，旧版 Scripting 也能显示
function WebLogin({ onClose }: { onClose: () => void }) {
  const controller = useMemo(() => {
    try {
      const Ctor: any = WebViewController;
      if (typeof Ctor !== "function") return null;
      const c = new Ctor();
      if (typeof c?.loadURL === "function") void c.loadURL(CAIYUN_URL);
      return c;
    } catch (e) {
      return null;
    }
  }, []);

  function close() {
    try {
      controller?.dispose?.();
    } catch (e) {
      // 忽略释放失败
    }
    onClose();
  }

  function reload() {
    try {
      controller?.reload?.();
    } catch (e) {
      // 忽略刷新失败
    }
  }

  const canEmbed = !!controller && typeof WebView !== "undefined";

  return (
    <VStack
      spacing={0}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      background="systemBackground"
    >
      <HStack
        spacing={10}
        padding={{ top: 14, bottom: 10, leading: 16, trailing: 16 }}
      >
        <Button action={close}>
          <Text>完成</Text>
        </Button>
        <Spacer />
        <Text fontWeight="semibold" lineLimit={1}>
          彩云开放平台
        </Text>
        <Spacer />
        {canEmbed ? (
          <Button action={reload}>
            <Image systemName="arrow.clockwise" />
          </Button>
        ) : (
          <Text> </Text>
        )}
      </HStack>

      {canEmbed ? (
        <WebView
          controller={controller}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        />
      ) : (
        <VStack alignment="leading" spacing={14} padding={{ top: 24, leading: 20, trailing: 20 }}>
          <Text font="headline">在浏览器中打开彩云开放平台</Text>
          <Text font="footnote" foregroundStyle="secondaryLabel">
            当前 Scripting 版本不支持内嵌网页。点下方链接用系统浏览器打开；注册 / 登录并完成个人认证后，复制「Token 管理」里的 Token 返回本脚本粘贴。
          </Text>
          {typeof Link !== "undefined" ? (
            <Link url={CAIYUN_URL}>
              <Text fontWeight="semibold">打开 platform.caiyunapp.com</Text>
            </Link>
          ) : null}
          <Text font="footnote" foregroundStyle="secondaryLabel">
            如链接也无法点击，请在 Safari 地址栏手动输入：
          </Text>
          <Text font="body" fontWeight="semibold">{CAIYUN_URL}</Text>
          <Button title="返回设置页" buttonStyle="bordered" action={close} />
        </VStack>
      )}
    </VStack>
  );
}

function SettingsView() {
  const dismiss = Navigation.useDismiss();
  const initial = loadSettings();

  const [token, setToken] = useState<string>(initial.token);
  const [name, setName] = useState<string>(initial.name);
  const [emoji, setEmoji] = useState<string>(initial.emoji);
  const [streets,setStreets]=useState(initial.streets);
  const [zoom,setZoom]=useState(initial.zoom);
  const [mapData,setMapData]=useState(()=>readCached());
  const point=Storage.get<{latitude:number;longitude:number}>(KEYS.location);
  const [mapStyle, setMapStyle] = useState<MapStyle>(initial.mapStyle);
  const [source, setSource] = useState<WeatherSource>(initial.source);
  const [chinaCityCode, setChinaCityCode] = useState<string>(initial.chinaCityCode);
  const [avatarPath, setAvatarPath] = useState<string | null>(initial.avatarPath);
  const [busy, setBusy] = useState<boolean>(false);
  const [authChecked, setAuthChecked] = useState<boolean>(!!initial.token);
  const [cropOpen, setCropOpen] = useState<boolean>(false);
  const [webOpen, setWebOpen] = useState<boolean>(false);
  const [status, setStatus] = useState<string>(() => {
    const cached = Storage.get<Weather>(KEYS.weather);
    const mapNote = mapSourceNote();
    if (!cached) {
      return `尚未刷新，选择数据源并点击「保存并刷新」。${mapNote}`;
    }
    return `上次天气：${cached.temperature}° ${skyInfo(cached.skycon).text} · ${formatClock(cached.updatedAt)}${mapNote}`;
  });

  // 手动检测一次：本机是否支持 MapKit 实时地图（仅作参考，小组件为保证清晰度统一用在线高清底图）
  async function refreshMap() {
    if (busy) return;
    setBusy(true);
    setStatus("正在重新下载地图数据…");
    try {
      const cached = Storage.get<any>(KEYS.location);
      const lat = typeof cached?.latitude === "number" ? cached.latitude : 39.9042;
      const lon = typeof cached?.longitude === "number" ? cached.longitude : 116.4074;
      if (!cached) { setStatus("请先保存并刷新天气与位置。"); return; }
      const data = await loadVectorMap(lat, lon, 380, 100, true, 4/zoom);
      if(data) setMapData(data);
      if (data) {
        setStatus(`✅ 地图数据已更新（周边 ${data.f.length} 条道路 / 水系 / 绿地），小组件已刷新。`);
        Widget.reloadAll();
      } else {
        setStatus("⚠️ 地图数据下载失败，小组件会继续使用上一次缓存的地图。");
      }
    } catch (e: any) {
      setStatus(`地图刷新失败：${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  function persist() {
    Storage.set(KEYS.token, token.trim());
    Storage.set(KEYS.name, name.trim() || DEFAULT_NAME);
    Storage.set(KEYS.emoji, emoji.trim() || DEFAULT_EMOJI);
    Storage.set(KEYS.mapStyle, mapStyle);
    Storage.set(KEYS.streets, streets);
    Storage.set(KEYS.zoom, zoom);
    Storage.set(KEYS.source, source);
    Storage.set(KEYS.chinaCityCode, chinaCityCode.trim() || "101010100");
  }

  async function refresh() {
    if (busy) return;
    persist();
    setBusy(true);
    setStatus("正在获取位置与天气…");
    try {
      const result = await collectData({ forceLocation: true, forceWeather: true });
      Widget.reloadAll();
      if (result.weather) {
        const extra = result.weatherError ? `（${result.weatherError}）` : "";
        const note = result.rain ? ` · ${result.rain.text}` : "";
        setStatus(
          `已更新：${result.place.name} · ${result.weather.temperature}° ${skyInfo(result.weather.skycon).text} · 空气${result.weather.aqiLabel}${note}${extra}`
        );
      } else {
        setStatus(result.weatherError || "刷新失败");
      }
    } catch (e: any) {
      setStatus(`刷新失败：${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  function openCaiyunLogin() {
    setStatus("正在脚本内打开彩云开放平台…登录后在「Token 管理」复制 Token，点右上「完成」返回粘贴。");
    setWebOpen(true);
  }

  async function testSource() {
    if (busy) return;
    persist();
    setBusy(true);
    setStatus(`正在测试「${sourceLabel(source)}」连接…`);
    try {
      const cached = Storage.get<any>(KEYS.location);
      const lat = typeof cached?.latitude === "number" ? cached.latitude : 39.9042;
      const lon = typeof cached?.longitude === "number" ? cached.longitude : 116.4074;
      const result = await verifySource(loadSettings(), lat, lon);
      if (result.ok) {
        setAuthChecked(true);
        const caps =
          source === "caiyun"
            ? [
                result.minutely ? "分钟级降水已开通" : "分钟级降水未开通（用逐小时估算）",
                result.alert ? "气象预警已开通" : "",
              ]
                .filter(Boolean)
                .join(" · ")
            : "";
        setStatus(`✅ ${result.message}${caps ? `；${caps}` : ""}`);
        Widget.reloadAll();
      } else {
        setAuthChecked(false);
        setStatus(`❌ ${result.message}`);
      }
    } catch (e: any) {
      setStatus(`测试失败：${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  function closeCropper() {
    setCropOpen(false);
    void finishCrop();
  }

  async function finishCrop() {
    const session = cropSession;
    const rect = session?.result ?? null;
    cropSession = null;
    if (!session || !rect) {
      setStatus("已取消头像裁剪。");
      return;
    }

    setStatus("正在生成圆形头像…");
    const png = renderCroppedAvatar(session.sourcePath, rect, 256);
    if (!png) {
      setStatus("裁剪失败，请换一张图片重试。");
      return;
    }

    const path = Path.join(FileManager.appGroupDocumentsDirectory, "weather-avatar.png");
    await FileManager.writeAsData(path, png);
    try {
      if (FileManager.existsSync(session.sourcePath)) await FileManager.remove(session.sourcePath);
    } catch (e) {
      // 忽略临时文件删除失败
    }
    Storage.set(KEYS.avatarPath, path);
    setAvatarPath(path);
    Widget.reloadAll();
    setStatus("头像已按所选圆形区域更新。");
  }

  async function pickAvatar() {
    try {
      setStatus("正在打开相册…");
      const images = await Photos.pickPhotos(1);
      const picked = images && images.length > 0 ? images[0] : null;
      if (!picked) {
        setStatus("已取消选择照片。");
        return;
      }

      // 超大原图先等比缩放到 1600px 以内，兼顾裁剪精度与处理速度
      const ratio = Math.min(1, 1600 / Math.max(1, picked.width, picked.height));
      const source =
        ratio < 1
          ? picked.preparingThumbnail({
              width: Math.round(picked.width * ratio),
              height: Math.round(picked.height * ratio),
            }) ?? picked
          : picked;
      const sourceData = source.toPNGData();
      if (!sourceData) {
        setStatus("无法读取所选图片，请换一张试试。");
        return;
      }

      const sourcePath = Path.join(
        FileManager.appGroupDocumentsDirectory,
        "weather-avatar-source.png"
      );
      await FileManager.writeAsData(sourcePath, sourceData);

      cropSession = {
        sourcePath,
        width: source.width,
        height: source.height,
        result: null,
      };
      cropDragBase = { x: 0, y: 0, active: false };
      setStatus("已选照片，正在打开裁剪页…");
      // 等系统相册完全退场后再弹出裁剪页
      await new Promise<void>((resolve) => setTimeout(resolve, 300));
      setCropOpen(true);
    } catch (e: any) {
      setStatus(`选择头像失败：${e?.message ?? e}`);
    }
  }

  async function clearAvatar() {
    const old = avatarPath;
    Storage.remove(KEYS.avatarPath);
    setAvatarPath(null);
    if (old) {
      try {
        if (FileManager.existsSync(old)) await FileManager.remove(old);
      } catch (e) {
        // 忽略删除失败
      }
    }
    Widget.reloadAll();
    setStatus("已恢复默认 Emoji 头像。");
  }

  async function preview(family: "systemSmall" | "systemMedium" | "systemLarge") {
    persist();
    Widget.reloadAll();
    try {
      await Widget.preview({ family });
      setMapData(readCached());
    } catch (e: any) {
      setStatus(`预览失败：${e?.message ?? e}`);
    }
  }

  function saveAndClose() {
    persist();
    Widget.reloadAll();
    dismiss();
  }

  return (
    <NavigationStack>
      {cropOpen ? (
        <AvatarCropper onClose={closeCropper} />
      ) : webOpen ? (
        <WebLogin
          onClose={() => {
            setWebOpen(false);
            setStatus("已返回设置页：把「Token 管理」里的 Token 粘贴到下方，再点「验证并绑定 Token」。");
          }}
        />
      ) : (
      <List
        listStyle="insetGroup"
        navigationTitle="天气位置小组件"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          topBarTrailing: [
            <Button action={saveAndClose}>
              <Text fontWeight="semibold">完成</Text>
            </Button>,
          ],
        }}
      >
        <Section
          header={<Text>天气数据源</Text>}
          footer={
            <Text>
              {source === "caiyun"
                ? "Token 仅保存在本机。分钟级降水和预警取决于接口权限。"
                : source === "china"
                  ? "无需密钥。天气和预警按所填城市查询。"
                  : "无需密钥。按当前位置查询天气，不提供气象预警。"}
            </Text>
          }
        >
          <Picker
            title="数据来源"
            pickerStyle="menu"
            value={source as unknown as number}
            onChanged={(v: number) => {
              setSource(String(v) as WeatherSource);
              setAuthChecked(false);
            }}
          >
            <Text tag={pickTag("caiyun")}>彩云天气</Text>
            <Text tag={pickTag("china")}>中国天气</Text>
            <Text tag={pickTag("openmeteo")}>Open-Meteo</Text>
          </Picker>
          {source === "caiyun" ? (
            <>
              <TextField
                title="彩云天气 Token"
                prompt="输入 Token"
                value={token}
                onChanged={(v: string) => { setToken(v); setAuthChecked(false); }}
                textInputAutocapitalization="never"
                autocorrectionDisabled={true}
              />
              <Button action={openCaiyunLogin}>
                <Label title="打开彩云开放平台" systemImage="safari" />
              </Button>
            </>
          ) : null}
          {source === "china" ? (
            <TextField
              title="中国天气城市代码"
              value={chinaCityCode}
              prompt="9 位代码，如北京 101010100"
              onChanged={(value: string) => { setChinaCityCode(value); setAuthChecked(false); }}
            />
          ) : null}
          <Button action={testSource} disabled={busy}>
            <Label title={busy ? "请稍候…" : "测试数据源连接"} systemImage={authChecked ? "checkmark.circle" : "network"} />
          </Button>
        </Section>

        <Section header={<Text>个人资料</Text>}>
          <HStack spacing={12}>
            <AvatarPreview path={avatarPath} emoji={emoji.trim() || DEFAULT_EMOJI} />
            <VStack alignment="leading" spacing={2}>
              <Text fontWeight="semibold">{name.trim() || "不显示昵称"}</Text>
              <Text font="footnote" foregroundStyle="secondaryLabel">
                用于桌面小组件
              </Text>
            </VStack>
            <Spacer />
          </HStack>

          <Button action={pickAvatar}>
            <Label title="选择并裁剪头像" systemImage="photo.on.rectangle" />
          </Button>
          {avatarPath ? (
            <Button action={clearAvatar}>
              <Label title="恢复默认头像" systemImage="arrow.uturn.backward" />
            </Button>
          ) : null}
          <HStack spacing={12}>
            <Text>昵称</Text>
            <Spacer />
            <TextField title="昵称" prompt="选填" value={name} onChanged={setName} />
          </HStack>
          <HStack spacing={12}>
            <Text>默认表情</Text>
            <Spacer />
            <TextField title="默认表情" prompt={DEFAULT_EMOJI} value={emoji} onChanged={setEmoji} autocorrectionDisabled={true} />
          </HStack>
        </Section>

        <Section
          header={<Text>小组件</Text>}
          footer={
            <Text>
              点击「完成」保存设置。自动刷新时间由系统安排。
            </Text>
          }
        >
          <Button action={refresh} disabled={busy}>
            <Label title={busy ? "请稍候…" : "保存并刷新天气与位置"} systemImage="arrow.clockwise" />
          </Button>
          <Picker
            title="地图样式"
            pickerStyle="menu"
            value={mapStyle as unknown as number}
            onChanged={(value: number) => setMapStyle(String(value) as MapStyle)}
          >
            <Text tag={pickTag("color")}>彩色地图</Text>
            <Text tag={pickTag("gray")}>浅色地图</Text>
          </Picker>
          <Toggle title="显示街道名称" value={streets} onChanged={setStreets} />
          <Button action={refreshMap} disabled={busy}>
            <Label title="重新下载地图数据" systemImage="map" />
          </Button>
        </Section>

        <Section header={<Text>小组件预览</Text>} footer={<Text>缩放适用于全部尺寸。首次开启路名或缩小后地图不完整时，请重新下载地图数据。</Text>}>
          <VStack spacing={10} frame={{maxWidth:"infinity"}}>
            {mapData && point ? <ZStack clipShape={{type:"rect",cornerRadius:12}}>
              <StreetMap w={264} h={110} lat={point.latitude} lon={point.longitude} vector={mapData} style={mapStyle} streets={streets} mpp={4/zoom} top={3} />
              <Circle fill="#FFFFFF" frame={{width:15,height:15}} />
              <Circle fill="#0A84FF" frame={{width:10,height:10}} />
            </ZStack> : <Text font="footnote" foregroundStyle="secondaryLabel">刷新位置并下载地图后可实时预览缩放。</Text>}
            <HStack><Text>地图缩放</Text><Spacer/><Text>{Math.round(zoom*100)}%</Text>
              <Button buttonStyle="borderless" title="重置" action={()=>setZoom(1)} />
            </HStack>
            <HStack spacing={10}>
              <Button buttonStyle="borderless" title="缩小" disabled={zoom<=0.5} action={()=>setZoom(Math.max(0.5,zoom-0.25))} />
              <Slider min={0.5} max={2} step={0.25} value={zoom} onChanged={setZoom} />
              <Button buttonStyle="borderless" title="放大" disabled={zoom>=2} action={()=>setZoom(Math.min(2,zoom+0.25))} />
            </HStack>
          </VStack>
          <Button action={() => preview("systemSmall")}>
            <Label title="小号" systemImage="square" />
          </Button>
          <Button action={() => preview("systemMedium")}>
            <Label title="中号" systemImage="rectangle" />
          </Button>
          <Button action={() => preview("systemLarge")}>
            <Label title="大号" systemImage="square.grid.2x2" />
          </Button>
        </Section>

        <Section header={<Text>状态</Text>}>
          <Text font="footnote" foregroundStyle="secondaryLabel">
            {status}
          </Text>
        </Section>

        <Section header={<Text>使用说明</Text>}>
          <VStack alignment="leading" spacing={8}>
            <Text font="footnote">长按主屏幕空白处，添加「Scripting」小组件，再选择「天气位置小组件」。</Text>
            <Text font="footnote" foregroundStyle="secondaryLabel">气象预警显示在小组件内。地图数据来自 OpenStreetMap。</Text>
          </VStack>
        </Section>
      </List>
      )}
    </NavigationStack>
  );
}

async function main() {
  // 旧版位图底图遗留的 PNG 缓存（十几 MB）和失效 Storage 键，启动时顺手清一次
  cleanupLegacyMapCache();
  await Navigation.present({ element: <SettingsView /> });
  Script.exit();
}

main().catch((e) => {
  console.log(e?.message ?? e);
  Script.exit();
});

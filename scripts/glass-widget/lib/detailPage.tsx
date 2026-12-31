import { Button, HStack, Image, NavigationStack, ProgressView, Rectangle, RoundedRectangle, ScrollView, Text, VStack, Widget, ZStack, useEffect, useState, type Color } from 'scripting'
import { KEYS, loadDetail, skyInfo, sourceLabel, type WeatherDetail } from './weather'

const soft = '#DCEBFA'
const ice = '#A6E9FF'
const panel = <RoundedRectangle cornerRadius={19} fill="rgba(12,27,56,0.36)" stroke="rgba(255,255,255,0.14)" />
const deg = (n?: number | null) => n == null ? '—' : `${n}°`
const unit = (n: number | null, u: string) => n == null ? '' : `${n}${u}`
function fmtTime(t: number) {
  const d = new Date(t)
  const pad = (v:number) => String(v).padStart(2,'0')
  return `${d.getMonth()+1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
function Sky({sky, size}: {sky:string; size:number}) {
  const s = skyInfo(sky)
  return <Image systemName={s.icon} font={size} foregroundStyle={s.wet ? ice : sky === 'CLEAR_DAY' ? '#FFDB7C' : 'white'} />
}
function Title({icon, text}: {icon:string; text:string}) {
  return <HStack spacing={6} font={13} foregroundStyle={soft}>
    <Image systemName={icon}/><Text fontWeight="medium">{text}</Text>
  </HStack>
}
function Forecast({d}: {d:WeatherDetail}) {
  const days = d.daily.slice(0,7)
  const temps = days.flatMap(x=>[x.tmin,x.tmax]).filter((t):t is number=>t!=null)
  const low = Math.min(...temps), span = Math.max(1,Math.max(...temps)-low)
  const c = d.current
  const metrics = [
    ['thermometer.medium','体感',unit(c.feels,'°')], ['humidity.fill','湿度',unit(c.humidity,'%')],
    ['wind','风',c.wind], ['gauge.medium','气压',unit(c.pressure,' hPa')],
    ['cloud.fill','云量',unit(c.cloud,'%')], ['drop.fill','降水',unit(c.precip,' mm')],
    ['eye.fill','能见度',unit(c.visibility,' km')], ['aqi.medium','空气质量',c.aqi == null ? c.aqiLabel : `${c.aqi} ${c.aqiLabel ?? ''}`],
    ['sun.max.fill','紫外线',c.uvText || unit(c.uv,'')], ['sunrise.fill','日出 / 日落',c.sunrise || c.sunset ? `${c.sunrise || '—'} / ${c.sunset || '—'}` : '']
  ].filter(m=>m[2])
  return <VStack spacing={12}>
    {c.alert ? <HStack spacing={9} padding={15} background={panel}>
      <Image systemName="exclamationmark.triangle.fill" foregroundStyle="#FFD180"/><Text font={15}>{c.alert}</Text>
    </HStack> : null}
    <VStack alignment="leading" spacing={7} frame={{maxWidth:'infinity',alignment:'leading'}} padding={15} background={panel}>
      <HStack spacing={8}>
        <Image systemName={d.rain.icon} foregroundStyle={ice}/>
        <Text font={17} fontWeight="semibold" foregroundStyle={['soon','raining'].includes(d.rain.kind)?ice:'white'}>{d.rain.title}</Text>
      </HStack>
      {d.rain.detail ? <Text font={14} foregroundStyle={soft}>{d.rain.detail}</Text>:null}
      {d.note ? <Text font={12} foregroundStyle={soft}>{d.note}</Text>:null}
    </VStack>
    <VStack alignment="leading" spacing={13} frame={{maxWidth:'infinity',alignment:'leading'}} padding={14} background={panel}>
      <Title icon="clock" text="逐小时预报"/>
      {!d.hourly.length ? <Text font={14}>当前数据源暂无逐小时预报</Text> :
      <ScrollView axes="horizontal">
        <HStack spacing={6} alignment="top">
          {d.hourly.map(h=><VStack key={h.time} spacing={8} frame={{width:50}}>
            <Text font={14}>{`${new Date(h.time).getHours()}时`}</Text>
            <HStack frame={{height:26}}><Sky sky={h.sky} size={20}/></HStack>
            <Text font={17} fontWeight="medium">{deg(h.temp)}</Text>
            <Text font={11} foregroundStyle={ice}>{h.prob!=null ? `${h.prob}%` : h.precip!=null && h.precip>=0.1 ? `${h.precip.toFixed(1)}mm` : ' '}</Text>
          </VStack>)}
        </HStack>
      </ScrollView>}
    </VStack>
    {days.length ? <VStack alignment="leading" spacing={11} padding={14} background={panel}>
      <Title icon="calendar" text={`${days.length} 天预报`}/>
      {days.map(day=>{
        const ok = day.tmin!=null && day.tmax!=null
        const start = ok ? 58*(day.tmin!-low)/span : 0
        const width = ok ? 6+58*(day.tmax!-day.tmin!)/span : 0
        return <VStack key={day.time} spacing={10}>
          <Rectangle fill="rgba(255,255,255,0.14)" frame={{height:0.5}}/>
          <HStack spacing={5}>
            <VStack alignment="leading" spacing={2} frame={{width:44,alignment:'leading'}}>
              <Text font={15}>{day.label}</Text><Text font={11} foregroundStyle={soft}>{day.dateText}</Text>
            </VStack>
            <VStack spacing={2} frame={{width:36}}><Sky sky={day.sky} size={17}/>
              {day.prob!=null && day.prob>=30 ? <Text font={11} foregroundStyle={ice}>{`${day.prob}%`}</Text>:null}
            </VStack>
            <Text font={12} frame={{maxWidth:'infinity',alignment:'leading'}}>{day.text}</Text>
            <Text font={14} foregroundStyle={soft} frame={{width:36,alignment:'trailing'}}>{deg(day.tmin)}</Text>
            <ZStack alignment="leading" frame={{width:64,height:6}}>
              <RoundedRectangle cornerRadius={3} fill="rgba(0,0,0,0.22)"/>
              {ok ? <RoundedRectangle cornerRadius={3} fill={{colors:['#75DFEB','#FFE07E','#FFA05E'],startPoint:'leading',endPoint:'trailing'}} frame={{width,height:6}} offset={{x:start,y:0}}/>:null}
            </ZStack>
            <Text font={15} fontWeight="medium" frame={{width:36,alignment:'trailing'}}>{deg(day.tmax)}</Text>
          </HStack>
        </VStack>
      })}
    </VStack>:null}
    {metrics.map((m,i)=>i%2 ? null : <HStack key={m[0]!} spacing={12} alignment="top">
      {metrics.slice(i,i+2).map(([icon,label,value])=><VStack key={label!} alignment="leading" spacing={8} frame={{maxWidth:'infinity',alignment:'leading'}} padding={14} background={panel}>
        <Title icon={icon!} text={label!}/><Text font={18} fontWeight="medium" minScaleFactor={0.75} lineLimit={2}>{value}</Text>
      </VStack>)}
    </HStack>)}
  </VStack>
}

export function WeatherDetailPage() {
  const [d,setDetail] = useState<WeatherDetail|null>(()=>Storage.get<WeatherDetail>(KEYS.detail) ?? null)
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState('')
  const refresh = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await loadDetail({force:true})
      if(res.detail) setDetail(res.detail)
      if(!res.detail || res.fromCache) setError(res.error || '天气暂时无法更新')
      Widget.reloadAll()
    } catch(e:any) { setError(String(e?.message ?? e)) }
    finally {setLoading(false)}
  }
  useEffect(()=>{refresh()},[])
  const c = d?.current, today = d?.daily[0]
  const wet = c && skyInfo(c.sky).wet
  const colors:Color[] = !c?.isDay ? wet ? ['#112337','#314C64','#202940'] : ['#152747','#53517A','#302D50'] : wet ? ['#37566D','#55778A','#273E59'] : c.sky.startsWith('CLEAR') ? ['#1267A7','#4087B5','#214971'] : ['#355F86','#67849D','#394E70']
  return <NavigationStack>
    <ZStack navigationBarTitleDisplayMode="inline">
      <Rectangle fill={{colors,startPoint:'top',endPoint:'bottom'}} ignoresSafeArea allowsHitTesting={false}/>
      <ScrollView>
        <VStack spacing={14} padding={16} foregroundStyle="white">
          {c && d ? <VStack spacing={4} padding={{vertical:10}}>
            <Text font={27} fontWeight="medium" lineLimit={2} minScaleFactor={0.7}>{d.city || '当地天气'}</Text>
            <Text font={84} fontWeight="thin">{deg(c.temp)}</Text>
            <HStack spacing={7}><Sky sky={c.sky} size={19}/><Text font={19}>{c.text}</Text></HStack>
            {today ? <Text font={16}>{`最高 ${deg(today.tmax)}    最低 ${deg(today.tmin)}`}</Text>:null}
          </VStack>:null}
          {loading ? <HStack spacing={8}><ProgressView/><Text font={13}>{d?'正在更新天气…':'正在获取天气…'}</Text></HStack>:null}
          {error ? <VStack spacing={5} padding={13} background={panel}>
            <Text fontWeight="semibold">{d?'更新失败，正在显示上次缓存':'获取天气失败'}</Text>
            <Text font={13} lineLimit={3}>{error}</Text>
          </VStack>:null}
          {d ? <Text font={12} foregroundStyle={soft}>{`${sourceLabel(d.source)} · ${fmtTime(d.updatedAt)} 更新`}</Text>:null}
          {d && c ? <Forecast d={d}/>:null}
          <Button disabled={loading} action={refresh}>
            <HStack spacing={7} padding={12} background={panel}><Image systemName="arrow.clockwise"/><Text>{loading?'正在刷新…':error?'重新尝试':'刷新天气'}</Text></HStack>
          </Button>
        </VStack>
      </ScrollView>
    </ZStack>
  </NavigationStack>
}
export default WeatherDetailPage

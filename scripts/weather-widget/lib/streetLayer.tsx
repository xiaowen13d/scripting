import { Canvas, Device, Text, ZStack } from "scripting";
import { VectorMapData, drawVectorMap, mapPalette } from "./vectorMap";
import type { MapStyle } from "./map";

type Props = { w:number; h:number; lat:number; lon:number; vector:VectorMapData; style:MapStyle; mpp:number; streets:boolean; top:number };
function labels({ w,h,lat,lon,vector,mpp,top }: Props) {
  const large=h>150, small=w<210, font=large?10:small?8:9;
  const sx=111320*Math.cos(lat*Math.PI/180)/mpp, sy=111132/mpp;
  const result: {name:string;x:number;y:number;angle:number;font:number}[]=[];
  const boxes=[[w/2,h/2,large?16:12,large?16:12],[0,h,small?60:101,large?34:26]];
  if(large) boxes.push([w,h,105,34]);
  const seen=new Set<string>();
  const roads=vector.f.filter(r=>r.k==="road" && r.n && r.n.length<=18).sort((a,b)=>b.c-a.c);
  for(const r of roads){
    const name=r.n!, p=r.p;
    if(seen.has(name)) continue;
    const len=Array.from(name).reduce((s,ch)=>s+(ch.charCodeAt(0)<128?0.65:1),0)*font+4;
    let placed=false;
    for(let i=2;i<p.length && !placed;i+=2){
      const x0=(p[i-1]-lon)*sx+w/2,y0=(lat-p[i-2])*sy+h/2;
      const dx=(p[i+1]-p[i-1])*sx,dy=(p[i-2]-p[i])*sy,d=Math.hypot(dx,dy);
      if(d<2 || Math.max(x0,x0+dx)<0 || Math.min(x0,x0+dx)>w || Math.max(y0,y0+dy)<top || Math.min(y0,y0+dy)>h) continue;
      const a=Math.atan2(dx<0?-dy:dy,Math.abs(dx));
      const rx=(len*Math.abs(dx)+12*Math.abs(dy))/(2*d),ry=(len*Math.abs(dy)+12*Math.abs(dx))/(2*d);
      const t0=Math.max(0,Math.min(1,((w/2-x0)*dx+(h/2-y0)*dy)/(d*d)));
      for(const delta of [0,32,-32,58,-58,98,-98,142,-142]){
        const t=Math.max(0,Math.min(1,t0+delta/d)),x=x0+dx*t,y=y0+dy*t;
        if(x<rx+5 || x>w-rx-5 || y<top+ry || y>h-ry-5) continue;
        if(boxes.some(([u,v,b,c])=>Math.abs(x-u)<rx+b+4 && Math.abs(y-v)<ry+c+4)) continue;
        boxes.push([x,y,rx,ry]); seen.add(name);
        result.push({name,x:x-w/2,y:y-h/2,font,angle:a*180/Math.PI}); placed=true; break;
      }
    }
    if(result.length>=(small?3:large?12:6)) break;
  }
  return result;
}
export function StreetMap(p:Props){
  const {w,h,lat,lon,vector,style,mpp}=p;
  const dark=Device.colorScheme==="dark";
  const pal=mapPalette(style,dark?"dark":"light");
  return <ZStack frame={{width:w,height:h}} clipShape="rect">
    <Canvas opaque frame={{width:w,height:h}} draw={(ctx,size)=>drawVectorMap(ctx,size,lat,lon,vector,pal,mpp)} />
    {p.streets ? labels(p).map(l=><ZStack rotationEffect={l.angle} offset={{x:l.x,y:l.y}}>
      <Text font={l.font} fontWeight="medium" foregroundStyle={dark?"#F5F6F8":"#34363A"} lineLimit={1} background={dark?"rgba(30,33,38,0.72)":"rgba(255,255,255,0.74)"} clipShape="capsule">{l.name}</Text>
    </ZStack>):null}
  </ZStack>;
}

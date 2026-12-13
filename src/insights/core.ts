import { decoded, timestamp } from "../model.ts";
import { isObject, type Json, type Origin, type Source } from "./fields.ts";

export type Cell = string | number | null;
export type Line = { cells: Cell[]; ref?: Origin; media?: number; room?: string };
export type Table = {
  title:string;
  headers:string[];
  rows:Line[];
  note?:string;
  bar?:number;
  private?:boolean;
};
export type Topic = {
  id:string;
  title:string;
  group:string;
  files:number[];
  notes:string[];
  metrics:[string,Cell,string][];
  tables:Table[];
};
export type Data = { source: Source; items: Json[] };
export type Obj = Record<string, any>;
export type Label = { key:string; context:string; text:string; url:string; time:number; node:Obj };

export const fmt = (n:number) => n.toLocaleString("ko-KR",{maximumFractionDigits:2});
export const normalized = (s:string) => s.normalize().trim().toLowerCase();
export const text = (v:unknown) => typeof v === "string" ? v.trim() :
  typeof v === "boolean" ? (v ? "참" : "거짓") : typeof v === "number" ? String(v) : "";
export const array = (v: unknown): Obj[] => Array.isArray(v) ? v.filter(isObject) : [];
export const sum = (a:number[]) => a.reduce((s,v)=>s+v,0);
export const mean = (a:number[]) => a.length ? sum(a)/a.length : null;
export const median = (a:number[]) => {
  if (!a.length) return null;
  const ordered = a.slice().sort((x,y)=>x-y), mid = Math.floor(a.length/2);
  return (ordered[mid]+ordered[(a.length-1)>>1])/2;
};
export const ratio = (a:number|null,b:number|null) => a!==null && b!==null && b>0 ? a/b : null;
export const pct = (a:number|null,b:number|null) => {
  const fraction=ratio(a,b);
  return fraction===null ? null : 100*fraction;
};
export function numeric(v:unknown):number|null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string" || !/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?%?$/.test(v.trim())) return null;
  const n = Number(v.trim().replaceAll(",","").replace(/%$/,""));
  return Number.isFinite(n) ? n : null;
}
export function time(t:number, length=19) {
  const date = new Date(t+32400000);
  return t>0 && Number.isFinite(date.getTime()) ? date.toISOString().slice(0,length).replace("T"," ") : "";
}
export const day = (t:number) => time(t,10);
export const month = (t:number) => time(t,7);
export const hour = (t:number) => time(t,13).slice(11);
export const seconds = (v:unknown) => {
  const n=numeric(v);
  return n && n>0 && n<8640000000000 ? n*1000 : NaN;
};
export function span(dates:number[]) {
  const valid=dates.filter(t=>t>0 && Number.isFinite(t)).sort((a,b)=>a-b);
  return [day(valid[0]),day(valid.at(-1)!)];
}
export function url(v:string) {
  if (!/^https?:\/\//i.test(v)) return null;
  try { return new URL(v); } catch { return null; }
}
export const host = (v:string) => url(v)?.hostname.replace(/^www\./,"") || "";
export const handle = (s:string) => /^@?[a-z0-9._]{1,30}$/i.test(s) ? normalized(s.replace(/^@/,"")) : "";
export const words = (s:string) => normalized(s).replace(/https?:\/\/\S+/gi," ").match(/[\p{L}\p{M}]{2,}/gu) || [];
export const lengths = (v:string) => Array.from(v).length;

export function groups<T>(values:T[], id:(v:T)=>string) {
  const result = new Map<string,T[]>();
  for (const v of values) {
    const k=id(v);
    const row=result.get(k);
    if (row) row.push(v); else result.set(k,[v]);
  }
  return result;
}
export function freq(values:string[]) {
  const m = new Map<string,number>();
  for (const v of values) if (v) m.set(v,(m.get(v)||0)+1);
  return Array.from(m).sort((a,b)=>b[1]-a[1]);
}
export function line(cells:Cell[], ref?:Origin):Line { return {cells,ref}; }
export function table(t:Topic,title:string,headers:string[],rows:Line[],note="",bar?:number,hidden=false) {
  if (rows.length) t.tables.push({title,headers,rows,note,bar,private:hidden});
}
export function dist(t:Topic,title:string,header:string,values:string[],note="",hidden=false) {
  const bins=freq(values), total=sum(bins.map(b=>b[1]));
  table(t,title,[header,"횟수","비중(%)"],bins.map(([v,n])=>line([v,n,pct(n,total)])),note,1,hidden);
}
export function metric(t:Topic,name:string,value:Cell,unit="") { t.metrics.push([name,value,unit]); }
export function topic(id:string,title:string,group:string,data:Data[]):Topic {
  return {id,title,group,files:data.map(d=>d.source.file),metrics:[],tables:[],notes:[]};
}

// Normalise only for domain analyses. The original file and the field index
// retain every occurrence separately, including differently encoded keys.
function clean(v:Json):any {
  if (typeof v==="string") return decoded(v);
  if (Array.isArray(v)) return v.map(clean);
  if (!isObject(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([k,x])=>[decoded(k),clean(x)]));
}
function labels(raw:Obj) {
  const fields:Label[]=[];
  function walk(nodes:Obj[], context:string) {
    for (const node of nodes) {
      const key=text(node.label) || text(node.title);
      if (key || "value" in node || "href" in node || "timestamp_value" in node)
        fields.push({key,context,text:text(node.value),url:text(node.href),time:seconds(node.timestamp_value),node});
      const nested=[context,key].filter(Boolean).join(" / ");
      walk(array(node.dict),nested);
      walk(array(node.vec),nested);
    }
  }
  walk(array(raw.label_values),"");
  return fields;
}
export class Fact {
  source:Source;
  ref:Origin;
  raw:Obj;
  fields:Label[];
  time:number;
  key:string;
  name:string;
  kind:string;
  constructor(data:Data,v:Json,i:number) {
    this.source=data.source;
    this.ref=[this.source.file,i];
    this.key=this.source.key;
    this.kind=this.source.kind;
    this.name=this.source.name;
    this.raw=isObject(v) ? clean(v) : {value:clean(v)};
    this.fields=labels(this.raw);
    this.time=timestamp(this.raw);
  }
  field(...names:string[]) {
    return this.fields.find(f=>names.includes(f.key) && !f.context) || this.fields.find(f=>names.includes(f.key));
  }
  value(...keys:string[]) {
    for (const key of keys) {
      const v=text(this.raw.string_map_data?.[key]?.value) || this.field(key)?.text;
      if (v) return v;
    }
    return "";
  }
  date(key:string) { return this.field(key)?.time || seconds(this.raw.string_map_data?.[key]?.timestamp); }
  link() {
    const field=this.field("URL","Link","링크");
    return field?.url || field?.text || text(this.raw.string_map_data?.URL?.href) ||
      text(this.raw.string_list_data?.[0]?.href);
  }
  owner() {
    const nested=this.fields.find(f=>/^(소유자|owner)$/i.test(f.context.split(" / ").at(-1) || "") &&
      /^(사용자 이름|username)$/i.test(f.key));
    const story=this.link().match(/^https?:\/\/(?:www\.)?instagram\.com\/stories\/([\w.]+)\/\d+/i);
    return handle(nested?.text || this.value("Media Owner","미디어 소유자","게시물 소유자","Author") ||
      story?.[1] || (["likes","saved_posts"].includes(this.key) ? text(this.raw.title) : ""));
  }
  account() {
    return handle(this.value("사용자 이름","Username") || text(this.raw.string_list_data?.[0]?.value) ||
      text(this.raw.title) || this.link().match(/instagram\.com\/(?:_u\/)?([\w.]+)\/?$/i)?.[1] || "");
  }
  tags() {
    const tags=this.fields.filter(f=>/해시태그|hashtag/i.test(f.context) && /^(이름|name)$/i.test(f.key))
      .map(f=>f.text).filter(Boolean);
    return Array.from(new Set((tags.length ? tags : this.value("캡션","Caption").match(/#[\p{L}\p{N}_]+/gu)||[])
      .map(s=>normalized(s.replace(/^#/,"")))));
  }
}
export function facts(data:Data[]) {
  return data.flatMap(d=>d.items.map((v,i)=>new Fact(d,v,i)));
}
export function dateSummary(t:Topic,rows:Fact[],title="기록 기간과 활동일") {
  const lines = Array.from(groups(rows,r=>r.name),([name,items])=>{
    const times=items.map(r=>r.time).filter(n=>time(n));
    return line([name,...span(times),new Set(times.map(day)).size,items.length-times.length,
      freq(times.map(hour)).filter(([,n],_,a)=>n===a[0][1]).map(([k])=>k+"시").join(" · ")],items[0].ref);
  });
  table(t,title,["기록","첫날","마지막 날","기록일","시각 없음","가장 잦은 시간대"],lines,
    "한국 시간 기준입니다. 날짜가 없는 기록은 시간 비교에서 제외합니다.");
}
export function mapped(r:Fact) {
  return Object.entries(r.raw.string_map_data || {}).map(([key,v])=>({key,value:text((v as Obj)?.value),time:seconds((v as Obj)?.timestamp)}));
}
export function leafLabels(r:Fact) {
  return r.fields.filter(f=>"value" in f.node || "timestamp_value" in f.node || "href" in f.node)
    .map(f=>({key:[f.context,f.key].filter(Boolean).join(" / "),value:f.text || f.url,time:f.time}));
}
export function settingRows(t:Topic,rows:Fact[],title:string,hidden=true) {
  const out=rows.flatMap(r=>[...mapped(r),...leafLabels(r)].map(f=>
    line([r.name,f.key,f.value || null,time(f.time) || null],r.ref)));
  table(t,title,["기록","항목","내보낸 값","항목 시각"],out,"빈 값과 시각 미제공은 —로 표시합니다.",undefined,hidden);
}

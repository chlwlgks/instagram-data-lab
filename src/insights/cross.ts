import type { Item } from "../model.ts";
import { day, groups, line, median, numeric, table, text, type Fact, type Topic } from "./core.ts";
import { isObject } from "./fields.ts";

export function photoComparison(t:Topic,rows:Fact[],fileIndex:Map<string,number>,files:Item[]) {
  const pairs=rows.flatMap(r=>{
    const picture=Object.values(r.raw.media_map_data||{}).find(isObject);
    const index=fileIndex.get(text(picture?.uri));
    if (index===undefined || files[index].type!=="사진") return [];
    const detail=files[index].detail;
    const reach=numeric(r.value("도달한 계정","Accounts reached"));
    if (reach===null || detail?.brightness===undefined) return [];
    return [{r,index,brightness:detail.brightness,reach,contrast:detail.contrast}];
  });
  if (!pairs.length) return;
  const mid=median(pairs.map(v=>v.brightness))!;
  const split=Array.from(groups(pairs,v=>v.brightness<mid?"중앙값 미만":"중앙값 이상"),([k,values])=>{
    const dates=values.map(v=>day(v.r.time)).filter(Boolean).sort();
    return line([k,values.length,median(values.map(v=>v.brightness)),median(values.map(v=>v.reach)),dates[0]||null,dates.at(-1)||null]);
  }).sort((a,b)=>Number(a.cells[2])-Number(b.cells[2]));
  table(t,"사진 밝기와 도달",["밝기 구간","표본","밝기 중앙값(%)","도달 중앙값","첫날","마지막 날"],split,
    "사진 파일 경로가 일치하고 도달 값이 있는 스토리만 모아 표본 밝기 중앙값으로 나눴습니다. 게시 시기와 팔로워 수가 달라 인과관계는 알 수 없습니다.",3);
  table(t,"사진과 성과 원본",["게시일","밝기(%)","대비(%)","도달"],
    pairs.map(v=>({...line([day(v.r.time),v.brightness,v.contrast??null,v.reach],v.r.ref),media:v.index})),
    "전체 화면을 48×48로 축소한 표본입니다.",3);
}

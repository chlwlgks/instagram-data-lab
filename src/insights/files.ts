import { referenceSummary } from "./distribution.ts";
import type { Item } from "../model.ts";
import type { Source } from "./fields.ts";
import { fmt, type Fact, type Topic, type Line, table, line, mean, median, sum, dist, metric, topic, groups, time, day, text, normalized, freq, numeric, array, span, pct, dateSummary, settingRows } from "./core.ts";

const album=(path:string)=>/(^|\/)messages\//i.test(path)?"DM":/(^|\/)stories\//i.test(path)?"스토리":
  /(^|\/)posts\//i.test(path)?"게시물":/(^|\/)reels\//i.test(path)?"릴스":"기타";
function technical(files:Item[],sources:Source[]) {
  const t=topic("media","사진·영상·음성","첨부파일",[]);
  const entries=files.map((f,i)=>({f,i,meta:f.detail!,title:f.path.split("/").at(-1)!,area:album(f.path)}))
    .filter(x=>x.meta && x.f.type!=="문서");
  t.files=entries.map(e=>e.i);
  const images=entries.filter(e=>e.f.type==="사진"),videos=entries.filter(e=>e.f.type==="영상");
  const audio=entries.filter(e=>e.f.type==="음성");
  const times=(items:typeof entries)=>items.map(e=>e.meta.duration).filter(n=>n!==undefined);
  const hashed=entries.filter(e=>e.meta.sha);
  const duplicates=Array.from(groups(hashed,e=>e.meta.sha!).values()).filter(v=>v.length>1);
  const same=duplicates.reduce((n,g)=>n+(g.length-1)*g[0].f.size,0);
  const known=new Map<number,number>();
  duplicates.forEach((v,i)=>v.forEach(e=>known.set(e.i,i+1)));
  if (entries.length) t.notes.push("미디어 "+fmt(entries.length)+"개 중 영상 "+videos.length+"개가 전체 미디어 용량의 "+fmt(pct(sum(videos.map(e=>e.f.size)),sum(entries.map(e=>e.f.size)))||0)+"%를 차지합니다. 내용이 같은 파일은 해시가 일치한 "+duplicates.length+"묶음입니다.");
  metric(t,"사진",images.length,"장");
  metric(t,"영상 재생 길이",times(videos).length?sum(times(videos))/60:null,"분");
  metric(t,"음성 재생 길이",times(audio).length?sum(times(audio)):null,"초");
  if (hashed.length) metric(t,"중복 파일 추가 용량",same/1e6,"MB");
  const dimensions=(x:typeof entries[number])=>x.meta.width&&x.meta.height ? x.meta.width+" × "+x.meta.height : "";
  const orient=(x:typeof entries[number])=>!dimensions(x)?"미확인":x.meta.width===x.meta.height?"정사각형":x.meta.width!>x.meta.height!?"가로":"세로";
  table(t,"파일 종류별 특성",["종류","개수","합계(MB)","중앙값(KB)","세로","가로","정사각형","시간 확인","재생 합계(초)","재생 중앙값(초)"],
    Array.from(groups(entries,e=>e.f.type),([k,v])=>{
      const sizes=v.map(e=>e.f.size),dur=times(v);
      return line([k,v.length,sum(sizes)/1e6,median(sizes)!/1000,...["세로","가로","정사각형"].map(s=>v.filter(e=>orient(e)===s).length),
        dur.length,dur.length?sum(dur):null,median(dur)]);
    }),"파일 내부의 형식·크기·재생 정보를 사용합니다. 동영상과 음성의 길이는 미디어 자체의 길이입니다.",2);
  table(t,"출처별 용량",["폴더","내부 형식","개수","합계(MB)","가장 큼(MB)","연결된 시각 있음"],
    Array.from(groups(entries,e=>JSON.stringify([e.area,e.meta.format])),([key,v])=>{
      const top=v.slice().sort((a,b)=>b.f.size-a.f.size)[0];
      return {...line([...JSON.parse(key),v.length,sum(v.map(e=>e.f.size))/1e6,top.f.size/1e6,v.filter(e=>e.f.recordTime).length]),media:top.i};
    }).sort((a,b)=>Number(b.cells[3])-Number(a.cells[3])),"각 행에서 가장 큰 파일을 열 수 있습니다.",3);
  const types:Record<string,string>={jpg:"JPEG",jpeg:"JPEG",heic:"HEIC",png:"PNG",webp:"WebP",gif:"GIF",mp4:"MP4",ogg:"Ogg",m4a:"M4A"};
  table(t,"확장자와 내부 형식",["확장자","내부 형식","개수","판정"],Array.from(groups(entries,e=>JSON.stringify([
    e.title.match(/\.([a-z\d]+)$/i)?.[1].toLowerCase()||"없음",e.meta.format])),([key,items])=>{
      const [ext,format]=JSON.parse(key);
      return line([ext,format,items.length,ext==="없음"?"내부 식별":ext==="aac" && format==="M4A"?"MP4 컨테이너":!Object.hasOwn(types,ext)?"대조 제외":types[ext]===format?"일치":"다름"]);
    }),"MP4에 음성 트랙만 있으면 음성으로 분류합니다. 확장자와 내부 형식이 달라도 원본 파일명은 유지됩니다.",2);
  const sampled=images.filter(e=>e.meta.brightness!==undefined);
  if (sampled.length) {
    const brightness=sampled.map(v=>v.meta.brightness!);
    t.notes.push("사진 "+fmt(images.length)+"장 중 "+fmt(sampled.length)+"장의 픽셀을 분석했습니다. 사진별 평균 밝기의 중앙값은 "+fmt(median(brightness)!)+"%입니다.");
  }
  table(t,"사진의 색과 밝기",["폴더","사진","픽셀 표본","평균 밝기(%)","밝기 중앙값(%)","평균 대비(%)"],
    Array.from(groups(images,e=>e.area),([area,v])=>{
      const vals=v.map(s=>s.meta.brightness).filter(n=>n!==undefined);
      return line([area,v.length,vals.length,mean(vals),median(vals),mean(v.map(s=>s.meta.contrast).filter(n=>n!==undefined))]);
    }),"사진 "+fmt(images.length)+"장 중 "+fmt(sampled.length)+"장의 전체 화면을 48×48로 축소해 투명도를 반영했습니다. 밝기는 RGB 가중 평균, 대비는 밝기 표준편차를 255로 나눈 값입니다. 애니메이션은 첫 프레임만 사용합니다.",3);
  table(t,"사진별 분석",["파일","출처","시각","해상도","방향","평균색","밝기(%)","대비(%)","크기(KB)","중복 그룹"],
    images.map(e=>({...line([e.title,e.area,time(e.f.recordTime!),dimensions(e),orient(e),e.meta.color||null,
      e.meta.brightness??null,e.meta.contrast??null,e.f.size/1000,known.get(e.i)??null]),media:e.i})));
  const playables=[...videos,...audio];
  table(t,"재생 정보",["파일","유형","시간(초)","해상도","영상 코덱","평균 fps","프레임","음성 코덱","샘플링(Hz)","채널","평균 kbps"],
    playables.map(({i,title,meta:m,f})=>({...line([title,f.type,m.duration??null,m.video && m.width && m.height ? m.width+" × "+m.height:null,
      m.video||null,m.fps??null,m.frames??null,m.audio||null,m.sampleRate??null,m.channels??null,m.duration?f.size*8/m.duration/1000:null]),media:i})),
    "파일 전체의 평균 비트레이트입니다. MP4 트랙의 프레임 수와 시간으로 평균 fps를 계산합니다. 채널 수는 컨테이너에 적힌 값입니다.",2);
  table(t,"내용이 같은 첨부",["그룹","파일","출처","용량(KB)","시각"],
    duplicates.flatMap((v,i)=>v.map(e=>({...line([i+1,e.title,e.area,e.f.size/1000,time(e.f.recordTime!)]),media:e.i}))),
    "파일 전체의 SHA-256 해시가 같은 항목만 묶었습니다. 같은 사진을 다시 압축한 경우 별개로 남습니다.");
  const pathIndex=new Map(files.map((f,i)=>[f.path,i]));
  const refs:Line[]=[];
  const referenceCounts=new Map<number,number>();
  for (const s of sources) for (const col of s.columns) if (col.key==="uri") {
    col.values.forEach((v,j)=>{
      if (typeof v!=="string"||!v) return;
      const target=pathIndex.get(v);
      const state=target!==undefined?"파일 있음":/^https?:/i.test(v)?"외부 주소":"ZIP에 없음";
      if (target!==undefined) referenceCounts.set(target,(referenceCounts.get(target)||0)+1);
      refs.push({...line([state,s.name,col.name,v],[s.file,col.rows[j]]),media:target});
    });
  }
  table(t,"첨부 경로와 원본 대조",["상태","기록","필드","경로"],refs.sort((a,b)=>Number(a.media!==undefined)-Number(b.media!==undefined)),
    referenceSummary(refs)+" 같은 경로가 여러 기록에 있을 수 있습니다.");
  table(t,"참조를 찾지 못한 첨부",["파일","폴더","내부 형식","크기(KB)"],
    entries.filter(e=>!referenceCounts.has(e.i)).map(e=>({...line([e.title,e.area,e.meta.format,e.f.size/1000]),media:e.i})),
    "JSON의 uri와 정확히 일치하는 경로가 없습니다. 파일 자체는 열어 볼 수 있습니다.");
  return t;
}
function documents(files:Item[]) {
  const t=topic("documents","문서와 스프레드시트","첨부파일",[]);
  const docs=files.map((f,i)=>({i,title:f.path.split("/").at(-1)!,f,doc:f.detail?.document})).filter(e=>e.f.type==="문서");
  t.files=docs.map(e=>e.i);
  const sheets=docs.flatMap(e=>e.doc?.sheets||[]);
  const pages=docs.filter(e=>e.f.detail?.format==="PDF").flatMap(e=>e.doc?.sections||[]);
  if (docs.length) t.notes.push("문서 "+docs.length+"개 중 "+docs.filter(d=>d.doc).length+"개의 내부를 읽었습니다. "+(sheets.some(s=>s.filled)?"시트의 값 또는 수식이 있는 셀 중 "+fmt(pct(sum(sheets.map(s=>s.formulas)),sum(sheets.map(s=>s.filled)))||0)+"%가 수식입니다. ":"")+"수식과 매크로는 실행하지 않습니다.");
  metric(t,"PDF 페이지",pages.length,"쪽");
  metric(t,"스프레드시트",sheets.length,"시트");
  metric(t,"내용·수식이 있는 셀",sum(sheets.map(s=>s.filled)),"개");
  metric(t,"수식 셀",sum(sheets.map(s=>s.formulas)),"개");
  table(t,"문서 구성과 텍스트",["파일","형식","단위","구간","글자","단어 종류","반복 최다 단어"],
    docs.map(({title,i,f,doc})=>({...line([title,f.detail?.format||null,f.detail?.format==="XLSX"?"시트":f.detail?.format==="PDF"?"쪽":"문단",
      doc?.sections.length??null,doc?sum(doc.sections.map(s=>s.chars)):null,doc?.words.length??null,
      doc?.words.slice(0,4).map(([k,n])=>k+" × "+n).join(" · ")||null]),media:i})),
    "공백을 뺀 글자와 두 글자 이상 이어진 단어를 분석합니다. PDF는 내장 텍스트, HWPX는 본문 문단, 엑셀은 셀에 저장된 값 기준입니다. 이미지 속 글자 인식은 포함하지 않습니다.");
  table(t,"시트별 구성",["파일","시트","데이터 행","데이터 열","값·수식 셀","수식 비중(%)"],
    docs.flatMap(e=>e.doc?.sheets.map(s=>({...line([e.title,s.name,s.rows,s.columns,s.filled,pct(s.formulas,s.filled)]),media:e.i}))||[]),
    "셀 서식만 있고 값과 수식이 모두 비어 있으면 제외합니다.",4);
  table(t,"열별 값과 수식",["파일","시트","열","값 있음","고유 값","수식","숫자","최소","중앙값","평균","최대"],
    docs.flatMap(e=>e.doc?.columns.map(s=>({...line([e.title,s.sheet,s.column,s.present,s.unique,s.formulas,s.numbers,s.low,s.median,s.mean,s.high]),media:e.i}))||[]),
    "숫자 셀의 저장값만 비교합니다. 날짜의 일련번호나 번호 열도 포함될 수 있습니다. 수식·매크로는 실행하지 않습니다.");
  table(t,"셀별 저장값과 수식",["파일","시트","셀","값","저장된 수식"],
    docs.flatMap(e=>e.doc?.sheets.flatMap(s=>s.cells.map(c=>({...line([e.title,s.name,...c]),media:e.i})))||[]),
    "계산 결과는 문서에 저장된 마지막 값입니다.",undefined,true);
  table(t,"페이지와 문단별 본문",["파일","위치","글자","단어","본문"],docs.filter(e=>e.f.detail?.format!=="XLSX")
    .flatMap(e=>e.doc?.sections.map(s=>({...line([e.title,s.name,s.chars,s.tokens,s.text]),media:e.i}))||[]),"",2,true);
  table(t,"문서별 단어 분포",["파일","단어","사용 횟수"],
    docs.flatMap(e=>e.doc?.words.map(([k,n])=>({...line([e.title,k,n]),media:e.i}))||[]),"",2,true);
  return t;
}
export function fileTopics(files:Item[],sources:Source[]) {
  return [technical(files,sources),documents(files)].filter(t=>t.files.length || t.tables.length);
}

export function captures(t:Topic,rows:Fact[],pathIndex:Map<string,number>) {
  const media=rows.flatMap(r=>{
    const list=[...(r.raw.uri?[r.raw]:[]),...array(r.raw.media),...r.fields.flatMap(f=>array(f.node.media))];
    return list.map(m=>{
      const data=m.media_metadata||{},kind=data.video_metadata?"영상":data.photo_metadata?"사진":"기타";
      const exif=array((data.video_metadata||data.photo_metadata)?.exif_data);
      return {r,m,kind,exif,path:text(m.uri),file:pathIndex.get(text(m.uri)),when:Number(m.creation_timestamp)*1000 || r.time};
    });
  });
  const details=media.flatMap(m=>m.exif.map(v=>({m,v})));
  if (media.length) t.notes.push("미디어 "+media.length+"개 중 EXIF가 남은 항목은 "+media.filter(m=>m.exif.length).length+"개입니다. 렌즈나 카메라별 분포는 촬영 정보가 남은 파일만 설명합니다.");
  metric(t,"콘텐츠 미디어",media.length,"개");
  metric(t,"실제 파일 연결",media.filter(m=>m.file!==undefined).length,"개");
  metric(t,"EXIF 항목",details.length,"개");
  metric(t,"렌즈 모델",new Set(details.map(s=>text(s.v.lens_model)).filter(Boolean)).size,"종");
  table(t,"게시·삭제·기타 미디어",["분류","미디어","EXIF 있음","파일 연결","제목 있음","첫날","마지막 날"],
    Array.from(groups(media,m=>m.r.name),([k,v])=>line([k,v.length,v.filter(m=>m.exif.length).length,
      v.filter(m=>m.file!==undefined).length,v.filter(m=>text(m.m.title)).length,...span(v.map(m=>m.when))],v[0].r.ref)),
    "같은 사진이 스토리 인사이트에도 있는 경우 게시 미디어에 다시 더하지 않습니다.",1);
  dist(t,"카메라 방향과 출처","방향 · 출처",details.map(s=>[s.v.camera_position,s.v.source_type].filter(Boolean).join(" · ")));
  dist(t,"공유한 앱","앱",media.map(s=>text(s.m.cross_post_source?.source_app)));
  table(t,"렌즈별 촬영 설정",["렌즈","표본","ISO 중앙값","초점 거리 중앙값","조리개 기록 중앙값","셔터 기록 중앙값","소프트웨어 종류"],
    Array.from(groups(details.filter(s=>s.v.lens_model),s=>text(s.v.lens_model)),([key,v])=>
      line([key,v.length,...["iso","focal_length","aperture","shutter_speed"].map(k=>median(v.map(s=>numeric(s.v[k])).filter(n=>n!==null))),
        new Set(v.map(s=>s.v.software).filter(Boolean)).size],v[0].m.r.ref)),
    "EXIF에 값이 있는 항목만 계산합니다. 단위가 명시되지 않은 조리개·셔터 값은 원본 수치이며 f값이나 초로 변환하지 않습니다.",1);
  table(t,"촬영 정보와 게시 시각",["종류","게시·생성 시각","촬영 시각 원문","출처","렌즈","ISO","초점 거리","소프트웨어","카메라 방향"],
    media.flatMap(m=>(m.exif.length?m.exif:[{}]).map(v=>({...line([m.r.name,time(m.when),text(v.date_time_original),text(v.source_type),
      text(v.lens_model),numeric(v.iso),numeric(v.focal_length),text(v.software),text(v.camera_position)],m.r.ref),media:m.file}))),
    "촬영 시각의 시간대는 원문에 없을 수 있어 게시까지 걸린 시간을 추정하지 않습니다.");
  const extra=rows.filter(r=>["recently_deleted_content","other_content"].includes(r.key));
  table(t,"삭제 및 기타 콘텐츠의 상태",["분류","생성","갱신","만료","게시 모드","임시 저장본","음소거","광고","AI 표시"],
    extra.map(r=>line([r.name,time(r.date("생성 시간")),time(r.date("업데이트 시간")),time(r.date("만료 시간")),r.value("게시 모드"),
      r.value("임시 저장본"),r.value("오디오 소리 꺼짐"),r.value("광고임"),r.value("AI로 생성한 것으로 표시함")],r.ref)));
  dateSummary(t,rows);
}

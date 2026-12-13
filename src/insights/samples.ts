import type { Item } from "../model.ts";
import { pixelStats } from "./pixels.ts";
import { fmt, line, mean, median, pct, sum, table, type Topic } from "./core.ts";

export function soundStats(channels:Float32Array[],sampleRate:number) {
  const length=channels[0]?.length;
  if (!length || !(sampleRate>0) || channels.some(v=>v.length!==length)) return;
  const width=Math.max(1,Math.round(sampleRate/20));
  let total=0,quiet=0,peak=0;
  for (let start=0;start<length;start+=width) {
    const end=Math.min(length,start+width);
    let energy=0;
    for (const ch of channels) for (let i=start;i<end;i++) {
      const v=ch[i];
      energy+=v*v;
      peak=Math.max(peak,Math.abs(v));
    }
    total+=energy;
    // -40 dBFS corresponds to RMS amplitude 0.01 on a full-scale normalized signal.
    if (energy<0.0001*(end-start)*channels.length) quiet+=end-start;
  }
  return {seconds:length/sampleRate,quiet:quiet/sampleRate,peak:100*peak,
    rms:100*Math.sqrt(total/(length*channels.length))};
}
export function frameStats(frames:Uint8ClampedArray[]) {
  if (!frames.length || !frames[0].length || frames.some(a=>a.length!==frames[0].length)) return;
  const brightness=frames.map(f=>pixelStats(f).brightness).filter(v=>v!==undefined);
  if (!brightness.length) return;
  const steps=frames.slice(1).map((f,i)=>{
    let total=0;
    for (let j=0;j<f.length;j++) if (j%4!==3) total+=Math.abs(f[j]-frames[i][j]);
    return total/(f.length/4*3*255)*100;
  });
  return {count:frames.length,brightness:mean(brightness)!,change:mean(steps),range:Math.max(...brightness)-Math.min(...brightness)};
}
type Sample={file:Item;index:number;picture?:ReturnType<typeof frameStats>;sound?:ReturnType<typeof soundStats>;soundExpected:boolean};
async function framesFrom(blob:Blob,signal:AbortSignal) {
  const target=document.createElement("video");
  target.muted=true;
  target.playsInline=true;
  target.preload="auto";
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=48;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if (!ctx) return;
  const url=URL.createObjectURL(blob);
  function wait(event:"loadeddata"|"seeked",apply:()=>void) {
    return new Promise<void>((resolve,reject)=>{
      if (signal.aborted) {reject();return;}
      function clean() {
        clearTimeout(timer);
        target.removeEventListener(event,ready);
        target.removeEventListener("error",fail);
        signal.removeEventListener("abort",fail);
      }
      function ready() {clean();resolve();}
      function fail() {clean();reject();}
      const timer=setTimeout(fail,5000);
      target.addEventListener(event,ready);
      target.addEventListener("error",fail);
      signal.addEventListener("abort",fail);
      try { apply(); } catch { fail(); }
    });
  }
  try {
    await wait("loadeddata",()=>{target.src=url;});
    if (!Number.isFinite(target.duration) || target.duration<=0) return;
    const samples:Uint8ClampedArray[]=[];
    for (const fraction of [.1,.3,.5,.7,.9]) {
      await wait("seeked",()=>{target.currentTime=target.duration*fraction;});
      ctx.drawImage(target,0,0,48,48);
      samples.push(ctx.getImageData(0,0,48,48).data);
    }
    return frameStats(samples);
  } finally {
    target.removeAttribute("src");
    target.load();
    URL.revokeObjectURL(url);
  }
}

export function addSamples(t:Topic,results:Sample[]) {
  const videos=results.filter(r=>r.file.type==="영상");
  const measured=videos.flatMap(r=>r.picture?[r.picture]:[]);
  const audio=results.filter(r=>r.soundExpected);
  if (videos.length) {
    const changes=measured.map(v=>v.change).filter(v=>v!==null);
    t.notes.push("영상 "+fmt(videos.length)+"개 중 "+fmt(measured.length)+"개에서 재생 구간별로 화면을 다섯 번 읽었습니다."+
      (changes.length?" 연속 표본 사이의 평균 색상 차이 중앙값은 "+fmt(median(changes)!)+"%입니다. 카메라 움직임이나 조명 변화도 반영됩니다.":""));
    table(t,"영상 화면의 밝기와 변화",["파일","길이(초)","표본","평균 밝기(%)","밝기 범위(%p)","화면 차이(%)","측정"],
      videos.map(({file,index,picture:p})=>({...line([file.path.split("/").at(-1)!,file.detail?.duration??null,p?.count??null,
        p?.brightness??null,p?.range??null,p?.change??null,p?"완료":"측정 불가"]),media:index})),
      "재생 시간의 10·30·50·70·90% 지점에서 전체 화면을 48×48로 줄였습니다. 화면 차이는 이웃한 표본 간 RGB 채널별 절대 차이를 최대치 255로 나눠 평균한 값입니다. 짧은 장면은 누락될 수 있으며 편집 횟수와 다릅니다.",5);
  }
  if (audio.length) {
    for (const type of ["음성","영상"]) {
      const subset=audio.filter(v=>v.file.type===type);
      if (!subset.length) continue;
      const signals=subset.flatMap(r=>r.sound?[r.sound]:[]);
      const total=sum(signals.map(v=>v.seconds)),quiet=sum(signals.map(v=>v.quiet));
      t.notes.push((type==="영상"?"소리 트랙이 확인된 영상":"음성 파일")+" "+fmt(subset.length)+"개 중 "+fmt(signals.length)+"개의 소리를 분석했습니다."+
        (total?" 전체 "+fmt(total)+"초 중 소리 크기가 낮은 구간은 "+fmt(quiet)+"초("+fmt(pct(quiet,total)!)+"%)입니다.":""));
    }
    table(t,"음성과 영상의 소리 크기",["파일","종류","분석한 길이(초)","실효값(%)","최고 진폭(%)","작은 소리(초)","작은 소리(%)","측정"],
      audio.map(({file,index,sound:s})=>({...line([file.path.split("/").at(-1)!,file.type,s?.seconds??null,s?.rms??null,s?.peak??null,s?.quiet??null,
        s?pct(s.quiet,s.seconds):null,s?"완료":"측정 불가"]),media:index})),
      "24 kHz로 디코딩한 신호입니다. 50ms마다 모든 채널의 진폭 실효값(RMS)이 최대 진폭의 1% 미만인 구간을 작은 소리로 셉니다. 무음·발화 여부나 감정은 판단하지 않습니다.",6);
  }
}
export function playableFiles(files:Item[]):Sample[] {
  return files.flatMap((file,index)=>file.type==="영상"||file.type==="음성"?
    [{file,index,soundExpected:file.type==="음성"||!!file.detail?.audio}]:[]);
}
export async function sampleMedia(items:Sample[],read:(path:string)=>Promise<Blob>,signal:AbortSignal,progress:(n:number)=>void) {
  let index=0,done=0;
  let audio:OfflineAudioContext|undefined;
  try {audio=new OfflineAudioContext(1,1,24000);} catch { /* Decoder unavailable on this device. */ }
  async function next() {
    while (!signal.aborted && index<items.length) {
      const item=items[index++];
      try {
        const blob=await read(item.file.path);
        if (signal.aborted) return;
        if (item.file.type==="영상") {
          try { item.picture=await framesFrom(blob,signal); } catch { /* Preserve audio analysis independently. */ }
        }
        if (!signal.aborted && item.soundExpected && audio) {
          const buffer=await audio.decodeAudioData(await blob.arrayBuffer());
          item.sound=soundStats(Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i)),buffer.sampleRate);
        }
      } catch { /* Keep unsupported formats as unmeasured rows. */ }
      if (!signal.aborted) progress(++done);
    }
  }
  await Promise.all([next(),next()]);
  return items;
}

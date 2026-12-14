import type { Item } from "../model.ts";
import { pixelStats } from "./pixels.ts";
import { line, mean, pct, table, type Topic } from "./core.ts";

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
export type Sample={file:Item;index:number;picture?:ReturnType<typeof frameStats>;sound?:ReturnType<typeof soundStats>;soundExpected:boolean};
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
  const audio=results.filter(r=>r.soundExpected);
  if (videos.length) {
    table(t,"영상 화면의 밝기와 변화",["파일","길이(초)","표본","평균 밝기(%)","밝기 범위(%p)","화면 차이(%)"],
      videos.map(({file,index,picture:p})=>({...line([file.path.split("/").at(-1)!,file.detail?.duration??null,p?.count??null,
        p?.brightness??null,p?.range??null,p?.change??null]),media:index})),
      "영상에서 다섯 장면을 골라 인접한 장면의 색상 차이를 비교합니다. 조명이나 카메라 움직임에 따라 달라집니다.",5);
  }
  if (audio.length) {
    table(t,"음성과 영상의 소리 크기",["파일","종류","길이(초)","실효값(%)","최고 진폭(%)","작은 소리(초)","작은 소리(%)"],
      audio.map(({file,index,sound:s})=>({...line([file.path.split("/").at(-1)!,file.type,s?.seconds??null,s?.rms??null,s?.peak??null,s?.quiet??null,
        s?pct(s.quiet,s.seconds):null]),media:index})),
      "0.05초 단위로 소리의 실효값이 최대 진폭의 1% 미만인 구간을 셉니다.",6);
  }
}
export function mediaSample(file:Item,index:number):Sample {
  return {file,index,soundExpected:file.type==="음성"||!!file.detail?.audio};
}
export function playableFiles(files:Item[]):Sample[] {
  return files.flatMap((file,index)=>file.type==="영상"||file.type==="음성"?
    [mediaSample(file,index)]:[]);
}
export function createSampler(signal:AbortSignal) {
  let audio:OfflineAudioContext|undefined;
  return async (item:Sample,blob?:Blob)=>{
    if (!blob || signal.aborted) return;
    if (item.file.type==="영상") {
      try { item.picture=await framesFrom(blob,signal); } catch { /* Audio can still work. */ }
    }
    if (!signal.aborted && item.soundExpected) {
      try {
        audio ??= new OfflineAudioContext(1,1,24000);
        const buffer=await audio.decodeAudioData(await blob.arrayBuffer());
        item.sound=soundStats(Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i)),buffer.sampleRate);
      } catch { /* Keep unsupported tracks as unmeasured rows. */ }
    }
  };
}

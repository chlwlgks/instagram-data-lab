import { pixelStats } from "./pixels.ts";
export { pixelStats } from "./pixels.ts";
import { type DocumentData, readDocument } from "./documents.ts";

export type FileDetails = {
  format: string;
  sha?:string;
  width?:number;
  height?:number;
  duration?:number;
  video?:string;
  audio?:string;
  fps?:number;
  sampleRate?:number;
  channels?:number;
  brightness?:number;
  contrast?:number;
  color?:string;
  frames?:number;
  document?:DocumentData;
  note?:string;
};
const ascii=(b:Uint8Array,i:number,n:number)=>String.fromCharCode(...b.subarray(i,i+n));

// MP4/M4A track headers are big endian. Walk container sizes, never scan encoded frames for text.
function movie(data:Uint8Array,d:DataView) {
  const result:FileDetails={format:"MP4"};
  const u32=(p:number)=>d.getUint32(p);
  function boxes(start:number,end:number) {
    const out:{kind:string; body:number; end:number}[]=[];
    let p=start;
    while (p+8<=end) {
      const sz=u32(p),kind=ascii(data,p+4,4);
      const length=sz===1 && p+16<=end ? Number(d.getBigUint64(p+8)) : sz || end-p;
      const skip=sz===1?16:8;
      if (length<skip || p+length>end) break;
      out.push({kind,body:p+skip,end:p+length});
      p+=length;
    }
    return out;
  }
  type Box=ReturnType<typeof boxes>[number];
  const children=(b:Box)=>boxes(b.body,b.end);
  const get=(b:Box|undefined,k:string)=>b && children(b).find(s=>s.kind===k);
  const moov=boxes(0,data.length).find(b=>b.kind==="moov");
  if (!moov) return {...result,note:"재생 정보를 찾을 수 없음"};
  function seconds(b:Box|undefined) {
    if (!b) return;
    const wide=data[b.body]===1,p=b.body+(wide?20:12);
    if (p+(wide?12:8)>b.end) return;
    const rate=u32(p),n=wide?Number(d.getBigUint64(p+4)):u32(p+4);
    if (rate && n>0 && n!==0xffffffff && Number.isSafeInteger(n)) return n/rate;
  }
  result.duration=seconds(get(moov,"mvhd"));
  for (const track of children(moov).filter(b=>b.kind==="trak")) {
    const media=get(track,"mdia"),hdlr=get(media,"hdlr"),tkhd=get(track,"tkhd");
    if (!hdlr || hdlr.body+12>hdlr.end) continue;
    const type=ascii(data,hdlr.body+8,4);
    const stbl=get(get(media,"minf"),"stbl"),stsd=get(stbl,"stsd");
    const codec=stsd && stsd.body+16<=stsd.end ? ascii(data,stsd.body+12,4) : "미확인";
    const length=seconds(get(media,"mdhd")) || result.duration;
    result.duration??=length;
    if (type==="vide") {
      result.video=codec;
      if (tkhd && tkhd.end-tkhd.body>=44) {
        const w=u32(tkhd.end-8)/65536,h=u32(tkhd.end-4)/65536;
        const rotated=d.getInt32(tkhd.end-44)===0 && d.getInt32(tkhd.end-40)!==0;
        result.width=rotated?h:w;
        result.height=rotated?w:h;
      }
      const sz=get(stbl,"stsz");
      if (sz && sz.body+12<=sz.end && length) {
        result.frames=u32(sz.body+8);
        result.fps=result.frames/length;
      }
    } else if (type==="soun") {
      result.audio=codec;
      if (stsd && stsd.body+44<=stsd.end) {
        result.channels=d.getUint16(stsd.body+32);
        result.sampleRate=d.getUint16(stsd.body+40);
      }
    }
  }
  if (result.audio && !result.video) result.format="M4A";
  if (!result.duration) result.note="재생 시간 미확인";
  return result;
}
export function inspectBinary(b:Uint8Array):FileDetails {
  const d=new DataView(b.buffer,b.byteOffset,b.byteLength);
  const str=(i:number,n:number)=>ascii(b,i,n);
  if (b[0]===255 && b[1]===216) {
    let i=2;
    while (i+9<=b.length && b[i]===255) {
      if (b[i+1]===255) {i++;continue;}
      const marker=b[i+1],len=d.getUint16(i+2);
      if (len<2 || len+i+2>b.length || marker===218) break;
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker))
        return {format:"JPEG",height:d.getUint16(i+5),width:d.getUint16(i+7)};
      i+=2+len;
    }
    return {format:"JPEG",note:"크기 미확인"};
  }
  if (b.length>=24 && str(1,3)==="PNG" && str(12,4)==="IHDR")
    return {format:"PNG",width:d.getUint32(16),height:d.getUint32(20)};
  if (b.length>=10 && str(0,4)==="GIF8")
    return {format:"GIF",width:d.getUint16(6,true),height:d.getUint16(8,true)};
  if (b.length>=30 && str(8,4)==="WEBP") {
    const kind=str(12,4);
    if (kind==="VP8X") return {format:"WebP",width:1+(d.getUint32(24,true)&0xffffff),height:1+(d.getUint32(26,true)>>>8)};
    if (kind==="VP8L") return {format:"WebP",width:1+(d.getUint32(21,true)&16383),height:1+((d.getUint32(21,true)>>>14)&16383)};
    if (kind==="VP8 ") return {format:"WebP",width:d.getUint16(26,true)&16383,height:d.getUint16(28,true)&16383};
  }
  if (str(0,4)==="OggS") {
    const head=str(0,Math.min(128,b.length)).indexOf("OpusHead");
    if (head>=0 && head+16<=b.length) {
      const skip=d.getUint16(head+10,true);
      for (let i=b.length-27;i>=0;i--) if (b[i]===79 && str(i,4)==="OggS") {
        const total=Number(d.getBigUint64(i+6,true));
        if (total>skip && Number.isSafeInteger(total)) return {format:"Ogg",audio:"Opus",channels:b[head+9],
          sampleRate:48000,duration:(total-skip)/48000};
      }
    }
    return {format:"Ogg",note:"오디오 형식 미확인"};
  }
  if (str(4,4)==="ftyp") {
    if (/^(heic|heif|mif1|avif)/.test(str(8,4))) return {format:str(8,4).toUpperCase()};
    return movie(b,d);
  }
  if (str(0,4)==="%PDF") return {format:"PDF"};
  return {format:""};
}
async function photoStats(bytes:Uint8Array<ArrayBuffer>,info:FileDetails) {
  if (typeof createImageBitmap!=="function" || typeof OffscreenCanvas==="undefined") return;
  if ((info.width||0)*(info.height||0)>80000000) { info.note="화소 수 제한으로 픽셀 분석 생략";return; }
  // Sample the full frame, not a square crop. Alpha is the weight for each colour.
  const bitmap=await createImageBitmap(new Blob([bytes]),{resizeWidth:48,resizeHeight:48,resizeQuality:"medium"});
  try {
    const canvas=new OffscreenCanvas(48,48),ctx=canvas.getContext("2d");
    if (!ctx) throw Error("No image context");
    ctx.drawImage(bitmap,0,0,48,48);
    Object.assign(info,pixelStats(ctx.getImageData(0,0,48,48).data));
    if (info.brightness===undefined) info.note="불투명한 픽셀 없음";
  } finally {bitmap.close();}
}

export async function inspectFile(bytes:Uint8Array<ArrayBuffer>,ext:string,declared:string) {
  const info=inspectBinary(bytes);
  const isPicture=["JPEG","PNG","GIF","WebP","HEIC","HEIF","AVIF","MIF1"].includes(info.format);
  const type=isPicture?"사진":info.video?"영상":info.audio?"음성":info.format==="PDF"?"문서":declared;
  if (globalThis.crypto?.subtle) {
    const sha=await crypto.subtle.digest("SHA-256",bytes);
    info.sha=Array.from(new Uint8Array(sha),v=>v.toString(16).padStart(2,"0")).join("");
  }
  if (type==="사진") {
    try { await photoStats(bytes,info); } catch { info.note="픽셀 표본 미확인"; }
  }
  if (type==="문서" && (info.format==="PDF" || ["xlsx","hwpx","txt","csv"].includes(ext))) {
    info.format ||= ext.toUpperCase();
    try { info.document=await readDocument(bytes,info.format); }
    catch { info.note="문서 내부를 읽을 수 없음"; }
  }
  if (!info.format) {info.format=ext.toUpperCase()||"미확인";info.note="내부 형식 미지원";}
  return {info,type};
}

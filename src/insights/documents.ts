import { BlobReader, TextWriter, ZipReader } from "@zip.js/zip.js";
import { Parser } from "htmlparser2";
import { freq, lengths, mean, median, words } from "./core.ts";

type Section = {name:string; chars:number; tokens:number; text:string};
type ColumnSummary = {sheet:string; column:string; present:number; unique:number; numbers:number;
  low:number|null; high:number|null; median:number|null; mean:number|null; formulas:number};
type Sheet = {name:string; rows:number; columns:number; filled:number; formulas:number; cells:[string,string,string][]};
export type DocumentData = {
  sections:Section[];
  words:[string,number][];
  columns:ColumnSummary[];
  sheets:Sheet[];
  tables:number;
};

async function pdf(bytes:Uint8Array<ArrayBuffer>,add:(name:string,text:string)=>void) {
  // Load the parser only when the archive contains a PDF. All PDF resources stay local.
  const {getDocument}=await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (typeof self!=="undefined") await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const task=getDocument({data:bytes,disableFontFace:true,useSystemFonts:false,isEvalSupported:false,
    useWorkerFetch:false,disableAutoFetch:true,disableStream:true,verbosity:0});
  task.onPassword=()=>{void task.destroy();};
  try {
    const doc=await task.promise;
    for (let i=1;i<=doc.numPages;i++) {
      const page=await doc.getPage(i);
      const content=await page.getTextContent();
      add(i+"쪽",content.items.map(item=>"str" in item ? item.str+(item.hasEOL?"\n":"") : "").join(""));
      page.cleanup();
    }
  } finally {await task.destroy();}
}

function xml(raw:string,onOpen:(name:string,attr:Record<string,string>)=>void,onText:(s:string)=>void,onClose:(name:string)=>void) {
  const parse=new Parser({
    onopentag(name,attr){onOpen(name.split(":").at(-1)!,attr);},
    ontext:onText,
    onclosetag(name){onClose(name.split(":").at(-1)!);},
  },{xmlMode:true,decodeEntities:true});
  parse.end(raw);
}
function spreadsheet(raw:string,name:string,shared:string[],result:DocumentData) {
  let ref="",kind="",v="",formula="",inside="",active=false;
  const cells:Sheet["cells"]=[];
  const columns=new Map<string,{vals:string[]; nums:number[]; formulas:number}>();
  const rows=new Set<string>();
  xml(raw,(tag,a)=>{
    if (tag==="c") {
      active=true;ref=a.r||"";kind=a.t||"n";v="";formula="";
    }
    if (active && ["v","t","f"].includes(tag)) inside=tag;
  },s=>{
    if (inside==="f") formula+=s;
    else if (inside) v+=s;
  },tag=>{
    if (tag===inside) inside="";
    if (tag!=="c") return;
    active=false;
    if (!v && !formula) return;
    const key=ref.replace(/\d/g,"");
    rows.add(ref.replace(/\D/g,""));
    if (!columns.has(key)) columns.set(key,{vals:[],nums:[],formulas:0});
    const stats=columns.get(key)!;
    const display=kind==="s" && v ? shared[Number(v)]??v : kind==="b"?v==="1"?"참":"거짓":v;
    if (display) stats.vals.push(display);
    if (kind==="n" && v && Number.isFinite(Number(v))) stats.nums.push(Number(v));
    if (formula) stats.formulas++;
    cells.push([ref,display,formula]);
  });
  for (const [column,{vals,nums,formulas}] of columns) {
    const sorted=nums.sort((a,b)=>a-b);
    result.columns.push({sheet:name,column,present:vals.length,unique:new Set(vals).size,numbers:nums.length,
      low:sorted[0]??null,high:sorted.at(-1)??null,median:median(nums),mean:mean(nums),formulas});
  }
  result.sheets.push({name,rows:rows.size,columns:columns.size,filled:cells.length,
    formulas:cells.filter(c=>c[2]).length,cells});
  return cells.map(c=>c[1]).join("\n");
}
export async function readDocument(bytes:Uint8Array<ArrayBuffer>,format:string) {
  const result:DocumentData={sections:[],words:[],columns:[],sheets:[],tables:0};
  const vocabulary:string[]=[];
  function add(name:string,text:string) {
    const tokens=words(text);
    result.sections.push({name,chars:lengths(text.replace(/\s/g,"")),tokens:tokens.length,text});
    for (const token of tokens) vocabulary.push(token);
  }
  if (format==="PDF") await pdf(bytes,add);
  else if (format==="XLSX" || format==="HWPX") {
    const reader=new ZipReader(new BlobReader(new Blob([bytes])),{useWebWorkers:false});
    try {
      const entries=(await reader.getEntries()).filter(e=>!e.directory);
      const files=entries.filter(e=>format==="HWPX"?/^Contents\/section\d+\.xml$/i.test(e.filename):
        /^xl\/(?:worksheets\/sheet\d+|workbook|sharedStrings|_rels\/workbook\.xml\.rels)\.xml$/i.test(e.filename) ||
        e.filename==="xl/_rels/workbook.xml.rels");
      if (files.reduce((s,e)=>s+e.uncompressedSize,0)>64000000) throw Error("XML size");
      const read=async(path:string)=>files.find(e=>e.filename===path)?.getData(new TextWriter(),{checkSignature:true})||"";
      if (format==="HWPX") {
        for (const file of files) {
          let content="",inText=false;
          xml(await read(file.filename),tag=>{
            if (tag==="t") inText=true;
            if (tag==="tbl") result.tables++;
            if (tag==="lineBreak"||tag==="tab") content+=" ";
          },s=>{if(inText) content+=s;},tag=>{
            if (tag==="t") inText=false;
            if (tag==="p") content+="\n";
          });
          const blocks=content.split("\n").filter(s=>s.trim());
          for (const block of blocks) add((result.sections.length+1)+"문단",block);
        }
      } else {
        const shared:string[]=[],titles=new Map<string,string>(),targets=new Map<string,string>();
        let inText=false,buf="";
        xml(await read("xl/sharedStrings.xml"),tag=>{
          if (tag==="si") buf="";
          if (tag==="t") inText=true;
        },s=>{if(inText) buf+=s;},tag=>{
          if (tag==="t") inText=false;
          if (tag==="si") shared.push(buf);
        });
        xml(await read("xl/workbook.xml"),(tag,a)=>{if(tag==="sheet") titles.set(a["r:id"],a.name);},()=>{},()=>{});
        xml(await read("xl/_rels/workbook.xml.rels"),(tag,a)=>{
          if (tag==="Relationship" && a.Target && titles.has(a.Id)) targets.set(a.Target.replace(/^\/?(?:xl\/)?/,"xl/"),titles.get(a.Id)!);
        },()=>{},()=>{});
        for (const file of files.filter(f=>f.filename.startsWith("xl/worksheets/"))) {
          const name=targets.get(file.filename)||file.filename.split("/").at(-1)!;
          add(name,spreadsheet(await read(file.filename),name,shared,result));
        }
      }
    } finally {await reader.close();}
  } else add("본문",new TextDecoder().decode(bytes));
  if (!result.sections.length) throw Error("Empty document");
  result.words=freq(vocabulary);
  return result;
}

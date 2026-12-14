import { type Report } from "../model.ts";
import { coverage } from "./fields.ts";
import { type Line, line, fmt, groups } from "./core.ts";
import { audit, fieldsOf, distribution } from "./distribution.ts";
import { type Handlers, button, element, dropdown, metrics, panels, grid } from "./grid.ts";

type DetailPage="topic"|"field"|"audit";
export function detailsPanel(root:HTMLElement,r:Report,handlers:Handlers,
  navigate:(page:DetailPage, trigger:HTMLElement)=>void) {
  const {sources,topics}=r.details;
  const files=r.files, totals=audit(r);
  const byKind=groups(sources,s=>s.kind);
  const fileNames=files.map(f=>f.path);
  const byFile=new Map(sources.map(s=>[s.file,s]));
  // Keep one live view per tab. Opening an original or a related topic must
  // not reset a table's search, sort order, page or horizontal position.
  const views=new Map<DetailPage,HTMLElement>();
  let chooseTopic:((id:string,table?:string)=>void)|undefined;
  let chooseKind:((kind:string,file?:number)=>void)|undefined;
  function show(page:DetailPage) {
    for (const [key,view] of views) view.hidden=key!==page;
    if (views.has(page)) return;
    const view=element("div","deep-view");
    views.set(page,view);
    root.append(view);
    if (page==="topic") main(view);
    else if (page==="field") fieldView(view);
    else scope(view);
  }
  function topic(id:string,trigger:HTMLElement,table?:string) {
    navigate("topic",trigger);
    chooseTopic?.(id,table);
  }
  function field(file:number,trigger:HTMLElement) {
    const src=byFile.get(file);
    if (!src) return;
    navigate("field",trigger);
    chooseKind?.(src.kind,file);
  }
  function main(view:HTMLElement) {
    if (!topics.length) {
      view.append(element("p","","분석할 주제가 없습니다."));
      return;
    }
    const {label,select}=dropdown("분석 주제");
    const tools=element("div","deep-select");
    const detail=element("div");
    for (const [group,values] of groups(topics,t=>t.group)) {
      const g=element("optgroup");g.label=group;
      for (const t of values) g.append(new Option(t.title,t.id));
      select.append(g);
    }
    tools.append(label);
    view.append(tools,detail);
    let tables:ReturnType<typeof panels>;
    function render() {
      const t=topics.find(v=>v.id===select.value) || topics[0];
      detail.replaceChildren();
      tools.querySelector(".table-selector")?.remove();
      const related=Array.from(new Set(t.files.map(i=>byFile.get(i)?.kind).filter(k=>k!==undefined)));
      const values=t.metrics.filter(([,v])=>v!==null && v!=="");
      if (values.length) detail.append(metrics(values));
      if (t.id==="contacts" || t.id==="shopping" || t.id==="locations") { tables=undefined; return; }
      const notes=element("div","topic-notes");
      notes.hidden=!t.notes.length;
      notes.append(...t.notes.map(p=>element("p","",p)));
      detail.append(notes);
      tables=panels(detail,t,handlers,tools);
      if (related.length) {
        const more=element("details","deep-related");
        const list=element("div","deep-links");
        for (const key of related) list.append(button(byKind.get(key)![0].name,b=>{
          navigate("field",b);
          chooseKind?.(key);
        }));
        more.append(element("summary","","관련 세부 필드 "+related.length+"종"),list);
        detail.append(more);
      }
    }
    chooseTopic=(id,table)=>{
      if (select.value!==id) {select.value=id;render();}
      if (table) tables?.selectTable(table);
    };
    select.onchange=render;
    render();
  }
  function fieldView(view:HTMLElement) {
    if (!sources.length) {view.append(element("p","","세부 필드가 있는 기록이 없습니다."));return;}
    let kind=sources.find(s=>s.key==="story_insights")?.kind||sources[0].kind;
    const tools=element("div","deep-fields");
    const section=dropdown("기록 종류"), chosen=dropdown("분석할 파일"), col=dropdown("세부 필드");
    const filter=element("label","","필드 찾기");
    const search=element("input");search.type="search";search.placeholder="이름 또는 경로";
    filter.append(search);
    const detail=element("div"),related=element("details","deep-related");
    tools.append(section.label,chosen.label,filter,col.label);
    view.append(tools,detail,related);
    for (const [key,docs] of Array.from(byKind).sort((a,b)=>a[1][0].name.localeCompare(b[1][0].name,"ko")))
      section.select.add(new Option(docs[0].name+(docs.length>1?" · "+docs.length+"개":""),key));
    section.select.value=kind;
    let fields:ReturnType<typeof fieldsOf>=[];
    function setKind(target?:number) {
      kind=section.select.value;
      const docs=byKind.get(kind)!;
      chosen.select.replaceChildren();
      if (docs.length>1) chosen.select.add(new Option("전체 파일 · "+docs.length+"개",""));
      for (const source of docs) chosen.select.add(new Option(files[source.file].path.split("/").slice(-2).join("/"),String(source.file)));
      if (target!==undefined) chosen.select.value=String(target);
      chosen.select.disabled=docs.length===1;
      const links=topics.filter(t=>docs.some(d=>t.files.includes(d.file)));
      related.replaceChildren();
      related.hidden=!links.length;
      related.open=false;
      if (links.length) {
        const list=element("div","deep-links");
        related.append(element("summary","","관련 분석 "+links.length+"개"),list);
        for (const t of links) list.append(button(t.title,b=>topic(t.id,b)));
      }
      setFile();
    }
    function setFile() {
      const docs=chosen.select.value===""?byKind.get(kind)!:[byFile.get(Number(chosen.select.value))!];
      fields=fieldsOf(docs);
      search.value="";
      filterNames();
    }
    function filterNames() {
      const q=search.value.trim().toLowerCase();
      col.select.replaceChildren();
      fields.forEach((f,i)=>{
        if (q && !(f.name+" "+f.path).toLowerCase().includes(q)) return;
        const option=new Option(f.name+" · "+fmt(f.count)+"개",String(i));
        option.title=f.path;
        col.select.add(option);
      });
      col.select.disabled=col.select.length===0;
      render();
    }
    function render() {
      detail.classList.toggle("filtering-fields", document.activeElement === search);
      detail.replaceChildren();
      if (!col.select.length) {detail.append(element("p","","일치하는 필드가 없습니다."));return;}
      const field=fields[Number(col.select.value)];
      const {t,types}=distribution(field.parts,fileNames);
      const title=element("h2","",field.name);
      const info=element("div","deep-field-info");
      info.append(title,element("small","",types+" · "+field.parts.length+"개 파일"));
      const path=element("details");
      path.append(element("summary","","필드 경로"),element("code","",field.path));
      info.append(path);
      detail.append(info,metrics(t.metrics));
      panels(detail,t,handlers);
    }
    section.select.onchange=()=>setKind();
    chosen.select.onchange=setFile;
    col.select.onchange=render;
    search.oninput=filterNames;
    chooseKind=(key,file)=>{
      if (kind===key && (file===undefined ? chosen.select.selectedIndex===0 : chosen.select.value===String(file))) return;
      section.select.value=key;
      setKind(file);
    };
    setKind();
  }
  function scope(view:HTMLElement) {
    const {expected,observed,empty,containers,checked,json,specialized,attachments,measured,failures,kinds,complete}=totals;
    const summary=element("div","deep-audit");
    summary.append(element("h2","","기록과 첨부파일"));
    if (json && !complete) summary.append(element("p","","일부 기록이 빠졌을 수 있습니다."));
    if (failures.length) summary.append(element("p","","분석하지 못한 주제 · "+failures.join(" · ")));
    view.append(summary,metrics([["기록 종류",kinds,"종"],["기록 파일",files.length-attachments,"개"],["첨부파일",attachments,"개"]]));
    const detail=element("details","deep-note");
    detail.append(element("summary","","세부 집계"),
      element("p","","값의 수가 일치하는 JSON "+fmt(checked)+" / "+fmt(json)+"개 · 주제별 분석에 포함된 파일 "+fmt(specialized)+"개 · 분석한 첨부파일 "+fmt(measured)+" / "+fmt(attachments)+"개"),
      element("p","","세부 값 "+fmt(observed)+" / "+fmt(expected)+"개 · 빈 배열과 객체 "+fmt(empty)+" / "+fmt(containers)+"개"));
    view.append(detail);
    const refInfo=topics.find(t=>t.id==="media")?.tables.find(t=>t.title==="첨부 경로와 원본 대조");
    if (refInfo) {
      const item=element("div","deep-alert");
      const missing=refInfo.rows.filter(r=>r.cells[0]==="ZIP에 없음").length;
      if (missing) item.append(element("span","","첨부파일이 없는 기록 "+fmt(missing)+"건"));
      item.append(button("첨부파일 연결 내역",b=>topic("media",b,refInfo.title),"deep-plain"));
      if (missing) view.append(item); else detail.append(item);
    }
    const issues:Line[]=[];
    files.forEach((f,i)=>{
      const src=byFile.get(i);
      const notes=[f.detail?.note||"",!["첨부 분석","기록 분석"].includes(f.status)?f.status:"",
        src&&!coverage(src).complete?"필드 수 불일치":"",src&&!totals.assigned.has(i)?"주제 분석 없음":"",
        /\.html?$/i.test(f.path)?"HTML 부분 분석":""].filter(Boolean);
      if (notes.length) issues.push(line([f.path,notes.join(" · ")],[i,0]));
    });
    if (issues.length) {
      const part=element("section","deep-result");
      view.append(part);
      grid(part,{title:"확인이 필요한 파일",headers:["경로","상태"],rows:issues},handlers);
    }
    if (!sources.length) return;
    const rows=sources.map(s=>{
      const c=coverage(s);
      return line([s.name,c.values,s.expected,c.empty,s.columns.length,topics.filter(t=>t.files.includes(s.file)).map(t=>t.title).join(" · ")||"필드 분석만",files[s.file].path],[s.file,0]);
    }).sort((a,b)=>Number(b.cells[1])-Number(a.cells[1]));
    const box=element("section","deep-result");view.append(box);
    grid(box,{title:"파일별 기록",headers:["기록 종류","분석한 값","원본 값","빈 구조","필드 종류","분석 주제","파일 경로"],rows,
      note:"같은 경로의 반복 항목은 하나의 필드로 묶습니다."},
      handlers,(s,td)=>td.append(button("세부 필드",b=>field(s.ref![0],b))));
  }
  return {show,topic,field};
}

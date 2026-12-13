import { type Report } from "../model.ts";
import { type Origin, type Source, coverage } from "./fields.ts";
import { type Table, type Line, line, fmt, groups, sum } from "./core.ts";
import { audit, fieldsOf, distribution, referenceSummary } from "./distribution.ts";
import { type Handlers, button, element, dropdown, metrics, panels, grid } from "./grid.ts";

export function detailsPanel(root:HTMLElement,r:Report,open:Handlers["open"],room:Handlers["room"]) {
  const {sources,topics}=r.details;
  const files=r.files, totals=audit(r);
  const byKind=groups(sources,s=>s.kind);
  const fileNames=files.map(f=>f.path);
  const byFile=new Map(sources.map(s=>[s.file,s]));
  let active="",topicID=topics[0]?.id||"",kind=sources.find(s=>s.key==="story_insights")?.kind||sources[0]?.kind||"";
  const tabs=element("nav","analysis-tabs"),view=element("div","deep-view");
  tabs.setAttribute("aria-label","심층 분석 메뉴");
  const choices=[["topic","주제별 분석"],["field","세부 필드"],["audit","분석 범위"]];
  const buttons=choices.map(([k,v])=>button(v,()=>show(k)));
  tabs.append(...buttons);
  root.append(tabs,view);
  const handlers:Handlers={
    open,room,
    field:file=>show("field",file),
    topic:id=>{topicID=id;show("topic");},
  };
  let refreshMedia:(()=>void)|undefined;
  function show(page:string,file?:number) {
    refreshMedia=undefined;
    active=page;
    view.replaceChildren();
    buttons.forEach((b,i)=>b.setAttribute("aria-pressed",String(choices[i][0]===page)));
    if (page==="topic") main();
    else if (page==="field") fieldView(file);
    else scope();
    if (tabs.getBoundingClientRect().top<0) {
      root.closest("#app")?.scrollTo(0,0);
      window.scrollTo(0,0);
    }
  }
  function main() {
    if (!topics.length) {
      view.append(element("p","","주제별 분석에 필요한 자료를 찾지 못했습니다."),button("분석 범위 확인",()=>show("audit")));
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
    const index=element("details","deep-index");
    index.append(element("summary","","전체 주제 "+topics.length+"개"));
    const list=element("div");
    for (const [group,values] of groups(topics,t=>t.group)) {
      const col=element("section");
      col.append(element("h3","",group));
      for (const t of values) {
        const b=button(t.title,()=>{select.value=t.id;render();index.open=false;select.focus({preventScroll:true});});
        b.dataset.topic=t.id;col.append(b);
      }
      list.append(col);
    }
    index.append(list);
    const origin=button("관련 필드",()=>{}, "deep-plain");
    tools.append(label,index,origin);
    view.append(tools,detail);
    function render() {
      const t=topics.find(v=>v.id===select.value) || topics[0];
      topicID=t.id;
      for (const b of list.querySelectorAll<HTMLButtonElement>("button"))
        b.setAttribute("aria-pressed",String(b.dataset.topic===t.id));
      detail.replaceChildren();
      const related=Array.from(new Set(t.files.map(i=>byFile.get(i)?.kind).filter(k=>k!==undefined)));
      origin.hidden=!related.length;
      origin.onclick=()=>{kind=related[0];show("field");};
      if (t.metrics.length) detail.append(metrics(t.metrics));
      const notes=element("div","topic-notes");
      const setNotes=()=>{
        notes.hidden=!t.notes.length;
        notes.replaceChildren(...t.notes.map(p=>element("p","",p)));
      };
      setNotes();
      detail.append(notes);
      const appendTables=panels(detail,t,handlers);
      refreshMedia=t.id==="media"?()=>{setNotes();appendTables?.();}:undefined;
      if (related.length) {
        const sourceLinks=element("div","deep-links");
        sourceLinks.append(element("strong","","관련 세부 필드"));
        for (const key of related) sourceLinks.append(button(byKind.get(key)![0].name,()=>{kind=key;show("field");}));
        detail.append(sourceLinks);
        origin.onclick=()=>{sourceLinks.scrollIntoView({block:"center"});sourceLinks.querySelector("button")?.focus({preventScroll:true});};
      }
    }
    select.value=topicID;
    select.onchange=render;
    render();
  }
  function fieldView(file?:number) {
    if (!sources.length) {view.append(element("p","","읽을 수 있는 JSON 파일이 없습니다."));return;}
    if (file!==undefined && byFile.has(file)) kind=byFile.get(file)!.kind;
    const tools=element("div","deep-fields");
    const section=dropdown("기록 종류"), chosen=dropdown("분석할 파일"), col=dropdown("세부 필드");
    const filter=element("label","","필드 찾기");
    const search=element("input");search.type="search";search.placeholder="이름 또는 경로";
    filter.append(search);
    const detail=element("div"),related=element("div","deep-links");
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
      if (links.length) {
        related.append(element("strong","","관련 분석"));
        for (const t of links) related.append(button(t.title,()=>handlers.topic(t.id)));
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
    setKind(file);
  }
  function scope() {
    const {expected,observed,empty,containers,checked,json,specialized,attachments,measured,failures,kinds,complete}=totals;
    const pct=complete && expected ? (observed/expected*100).toLocaleString("ko-KR",{maximumFractionDigits:3})+"%" : "검증 보류";
    const summary=element("div","deep-audit");
    summary.append(element("h2","","JSON 세부 값 대조 · "+pct),
      element("p","",fmt(observed)+" / "+fmt(expected)+"개 값과 빈 배열·객체 "+fmt(empty)+" / "+fmt(containers)+"개를 확인했습니다. "+
        "원본을 독립적으로 순회한 결과와 세부 필드에 담긴 값 수를 비교합니다. 0·거짓·빈 문자열·null을 포함합니다."));
    if (!complete) summary.append(element("p","","읽지 못했거나 대조가 끝나지 않은 JSON이 있습니다. 수치는 확인 가능한 파일 기준입니다."));
    summary.append(element("p","","이 비율은 JSON 값의 분석 범위입니다. 원본에 없는 정보나 사진 속 인물·사물, 영상 장면, 음성의 대화 내용까지 해석했다는 의미는 아닙니다."));
    if (failures.length) summary.append(element("p","","분석 중 오류가 난 주제 · "+failures.join(" · ")));
    view.append(summary,metrics([["JSON 대조",fmt(checked)+" / "+fmt(json),"개"],["주제 분석 연결",fmt(specialized)+" / "+fmt(json),"개"],
      ["기록 종류",kinds,"종"],["첨부 형식별 분석",fmt(measured)+" / "+fmt(attachments),"개"]]));
    const refInfo=topics.find(t=>t.id==="media")?.tables.find(t=>t.title==="첨부 경로와 원본 대조");
    if (refInfo) {
      const item=element("div","deep-alert");
      item.append(element("span","",referenceSummary(refInfo.rows)),
        button("경로 대조",()=>{handlers.topic("media");const nav=view.querySelectorAll<HTMLButtonElement>(".deep-list button");
          Array.from(nav).find(b=>b.textContent===refInfo.title)?.click();},"deep-plain"));
      view.append(item);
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
    grid(box,{title:"파일별 분석 근거",headers:["기록 종류","분석한 값","원본 값","빈 구조","필드 종류","분석 주제","파일 경로"],rows,
      note:"배열의 반복 항목은 같은 경로로 묶고, 중첩된 항목명과 제목은 구분합니다. ‘필드’에서 해당 파일의 분포와 출현 위치를 확인할 수 있습니다."},
      handlers,(s,td)=>td.append(button("필드",()=>handlers.field(s.ref![0]))));
  }
  return {refreshMedia:()=>refreshMedia?.(),start(){if(!active) show(topics.length?"topic":"audit");},show,topic:handlers.topic};
}

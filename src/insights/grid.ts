import { type Table, type Topic, type Cell, type Line, fmt } from "./core.ts";
import type { Origin } from "./fields.ts";

export function element<K extends keyof HTMLElementTagNameMap>(tag:K,css="",content="") {
  const node=document.createElement(tag);
  if (css) node.className=css;
  if (content) node.textContent=content;
  return node;
}
export function button(text:string,fn:(trigger:HTMLButtonElement)=>void,css="") {
  const b=element("button",css,text);
  b.onclick=()=>fn(b);
  return b;
}
export function dropdown(title:string,css="") {
  const label=element("label",css,title);
  const select=element("select");
  select.setAttribute("aria-label",title);
  label.append(select);
  return {label,select};
}
export function metrics(items:Topic["metrics"]) {
  const list=element("dl","deep-numbers");
  for (const [title,value,unit] of items) {
    const group=element("div"),dd=element("dd");
    dd.append(element("strong","",display(value)));
    if (unit && value!==null) dd.append(unit);
    group.append(element("dt","",title),dd);
    list.append(group);
  }
  return list;
}
export type Handlers={
  open:(ref:Origin,b:HTMLElement)=>void;
  room:(path:string)=>void;
  field:(file:number)=>void;
  topic:(id:string)=>void;
};
export type Action=(s:Line,box:HTMLElement)=>void;
const display=(value:Cell)=>typeof value==="number" ?
  Number.isFinite(value) ? (value!==0 && Math.abs(value)<.01 ? value.toPrecision(3) : fmt(value)) : "—"
  : value===null || value==="" ? "—" : String(value);
const collator=new Intl.Collator("ko",{numeric:true,sensitivity:"base"});
function renderCell(td:HTMLTableCellElement,value:Cell) {
  const shown=display(value);
  if (value===null || value==="") td.classList.add("is-missing");
  if (typeof value==="number") td.title=String(value);
  if (/^#[0-9a-f]{6}$/i.test(shown)) {
    const chip=element("i","swatch");chip.style.backgroundColor=shown;
    td.append(chip);
  }
  if (shown.length>72 || shown.includes("\n")) {
    const more=element("details","deep-text");
    more.append(element("summary","",shown.slice(0,44).replaceAll("\n"," ")+"…"),element("div","",shown));
    td.append(more);
  } else td.append(shown);
}
const pageSize=15;
export function grid(root:HTMLElement,block:Table,handlers:Handlers,custom?:Action) {
  root.replaceChildren();
  const top=element("div","deep-heading");
  const heading=element("h3","",block.title);
  top.append(heading);
  root.append(top);
  if (block.note) root.append(element("p","deep-note",block.note));
  const body=element("div","deep-body");
  root.append(body);
  if (block.private) {
    const hide=()=>{
      body.replaceChildren(element("p","deep-shield","민감한 값이 포함될 수 있습니다. "+fmt(block.rows.length)+"개 행을 가렸습니다."));
      toggle.textContent="값 보기";
      toggle.setAttribute("aria-expanded","false");
    };
    const toggle=button("값 보기",b=>{
      if (b.getAttribute("aria-expanded")==="true") { hide();return; }
      b.textContent="값 가리기";
      b.setAttribute("aria-expanded","true");
      mount();
    },"deep-reveal");
    top.append(toggle);
    hide();
  } else mount();
  function mount() {
    body.replaceChildren();
    const tools=element("div","deep-tools");
    const status=element("span");
    status.setAttribute("role","status");
    const search=element("input");
    search.type="search";
    search.placeholder="표에서 검색";
    search.setAttribute("aria-label",block.title+" 검색");
    const reset=button("정렬 초기화",()=>{
      sort=-1; ascending=true; page=0; refresh();
    },"deep-plain");
    const frame=element("div","deep-scroll");
    frame.tabIndex=0;
    frame.setAttribute("role","region");
    frame.setAttribute("aria-label",block.title+" 표");
    const table=element("table"), head=table.createTHead().insertRow(), tbody=table.createTBody();
    const hasActions=!!custom||block.rows.some(row=>row.ref || row.room!==undefined || row.media!==undefined);
    const numbers=block.headers.map((_,i)=>typeof block.rows.find(r=>r.cells[i]!==null&&r.cells[i]!=="")?.cells[i]==="number");
    let page=0, sort=-1, ascending=true, matches=block.rows;
    const columns=block.headers.map((key,i)=>{
      const th=element("th",numbers[i]?"numeric":"");
      th.scope="col";
      const b=button(key,()=>{
        ascending=sort===i?!ascending:!numbers[i];
        sort=i;page=0;refresh();
      });
      b.title=key+" 정렬";
      th.append(b);
      head.append(th);
      return th;
    });
    if (hasActions) head.append(element("th","deep-actions","바로가기"));
    const hint=element("small","deep-hint","표를 옆으로 밀어 더 보기 →");
    tools.append(status,reset,search);
    frame.append(table);
    const pager=element("div","deep-pager");
    const previous=button("이전",()=>move(page-1));
    const current=element("input");
    current.type="number";current.min="1";current.setAttribute("aria-label","이동할 쪽");
    const maximum=element("span");
    const next=button("다음",()=>move(page+1));
    current.onchange=()=>move(Number(current.value)-1);
    current.onkeydown=e=>{if(e.key==="Enter") move(Number(current.value)-1);};
    pager.append(previous,current,maximum,next);
    body.append(tools,hint,frame,pager);
    function move(index:number) {
      page=Math.max(0,Math.min(Math.ceil(matches.length/pageSize)-1,Math.floor(index)||0));
      draw();
      if (frame.getBoundingClientRect().top<65) {
        frame.focus({preventScroll:true});
        tools.scrollIntoView({block:"start"});
      }
    }
    function refresh() {
      const query=search.value.trim().toLowerCase();
      matches=query?block.rows.filter(row=>row.cells.some(v=>v!==null &&
        (String(v).toLowerCase().includes(query) || typeof v==="number" && display(v).includes(query)))):block.rows;
      if (sort>=0) {
        matches=matches.slice().sort((a,b)=>{
          const x=a.cells[sort],y=b.cells[sort];
          if (x===null||y===null||x===""||y==="") return Number(x===null||x==="")-Number(y===null||y==="");
          return (ascending?1:-1)*(typeof x==="number"&&typeof y==="number"?x-y:collator.compare(String(x),String(y)));
        });
      }
      draw();
    }
    const high=block.bar===undefined?0:block.rows.reduce((m,r)=>Math.max(m,Number(r.cells[block.bar!])||0),0);
    function draw() {
      columns.forEach((th,i)=>th.setAttribute("aria-sort",sort!==i?"none":ascending?"ascending":"descending"));
      reset.hidden=sort===-1;
      const pages=Math.ceil(matches.length/pageSize);
      status.textContent=search.value?fmt(matches.length)+" / "+fmt(block.rows.length)+"행":fmt(block.rows.length)+"행";
      previous.disabled=page===0;
      next.disabled=page+1>=pages;
      current.value=String(page+1);current.max=String(pages);
      maximum.textContent="/ "+fmt(pages);
      pager.hidden=pages<=1;
      tbody.replaceChildren();
      if (!matches.length) {
        const cell=tbody.insertRow().insertCell();
        cell.colSpan=columns.length+Number(hasActions);cell.textContent="일치하는 항목이 없습니다.";
      }
      for (const row of matches.slice(page*pageSize,page*pageSize+pageSize)) {
        const tr=tbody.insertRow();
        row.cells.forEach((value,i)=>{
          const td=tr.insertCell();
          if (numbers[i]) td.className="numeric";
          if (i===block.bar && high>0 && typeof value==="number" && value>=0) {
            td.classList.add("deep-bar");
            td.style.setProperty("--fill",String(value*100/high)+"%");
          }
          renderCell(td,value);
        });
        if (hasActions) {
          const td=tr.insertCell();td.className="deep-actions";
          if (row.ref) td.append(button("원본",b=>handlers.open(row.ref!,b)));
          if (row.media!==undefined) td.append(button("파일",b=>handlers.open([row.media!,0],b)));
          if (row.room!==undefined) td.append(button("대화",()=>handlers.room(row.room!)));
          custom?.(row,td);
        }
      }
      hint.hidden=frame.scrollWidth<=frame.clientWidth+1;
      frame.scrollTop=0;
    }
    search.oninput=()=>{page=0;refresh();};
    draw();
  }
}

export function panels(root:HTMLElement,t:Topic,handlers:Handlers) {
  const stage=element("div","deep-stage");
  const body=element("section","deep-result");
  const nav=element("nav","deep-list");
  nav.setAttribute("aria-label","세부 분석표");
  const mobile=dropdown("분석표","deep-mobile");
  const buttons:HTMLButtonElement[]=[];
  function appendTables() {
    for (let i=buttons.length;i<t.tables.length;i++) {
      const block=t.tables[i];
      mobile.select.add(new Option(block.title,String(i)));
      const entry=button(block.title,()=>open(i));
      entry.setAttribute("aria-pressed","false");
      buttons.push(entry);
      nav.append(entry);
    }
  }
  appendTables();
  mobile.select.onchange=()=>open(mobile.select.selectedIndex);
  function open(i:number) {
    buttons.forEach((b,k)=>b.setAttribute("aria-pressed",String(i===k)));
    mobile.select.selectedIndex=i;
    grid(body,t.tables[i],handlers);
    if (stage.getBoundingClientRect().top<0) stage.scrollIntoView({block:"start"});
  }
  if (!buttons.length) { root.append(element("p","","표시할 데이터가 없습니다."));return; }
  stage.append(nav,mobile.label,body);
  root.append(stage);
  open(0);
  return appendTables;
}

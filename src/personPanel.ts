import { peopleIndex } from "./people";
import { dayLabel } from "./dmStats";
import { kinds, type Kind } from "./interactions";
import type { Social } from "./model";

export function personPanel(root:HTMLElement, social:Social, openRoom:(id:number)=>void) {
  const {accounts,rooms,links} = peopleIndex(social);
  const handles = new Set([...accounts.keys(), ...[...links.values()].map(v=>v.account)]);
  root.innerHTML = `<h2>한 사람과의 교류</h2><div class="filters"><label>계정·대화 상대 검색 <input type="search" placeholder="사용자 이름 또는 대화방 이름" data-query></label><label>상대 선택 <select data-person></select></label></div>
    <div data-card aria-live="polite"></div><div data-rooms></div>`;
  const find = <T extends HTMLElement>(q:string)=>root.querySelector<T>(q)!;
  const person=find<HTMLSelectElement>("[data-person]");
  const query=find<HTMLInputElement>("[data-query]");
  const fmt=(n:number)=>n.toLocaleString("ko-KR");
  const title=(r:typeof rooms[number])=>r.name+" · "+fmt(r.total)+"건"+(r.last===undefined?"":" · "+dayLabel(r.last));
  const names = new Map<string,string[]>();
  for (const room of rooms) {
    const handle = links.get(room.index)?.account;
    if (!handle) continue;
    if (!names.has(handle)) names.set(handle, []);
    names.get(handle)!.push(room.name);
  }
  const items = [...handles].sort().map(h => ({
    key:"@"+h, label:"@"+h, search:[h,...(names.get(h) || [])].join(" ").toLowerCase(),
  }));
  for (const r of rooms) if (!links.has(r.index)) {
    items.push({key:"#"+r.index,label:title(r)+" (계정 미연결)",search:r.name.toLowerCase()});
  }
  function options(wanted=person.value) {
    const q=query.value.trim().replace(/^@/,"").toLowerCase();
    const choices = document.createDocumentFragment();
    for (const item of items) if (item.search.includes(q)) choices.append(new Option(item.label,item.key));
    person.replaceChildren(choices);
    person.disabled = person.length === 0;
    if([...person.options].some(o=>o.value===wanted)) person.value=wanted;
    render();
  }
  function render() {
    const card=find("[data-card]"), list=find("[data-rooms]");
    card.replaceChildren(); list.replaceChildren();
    if(!person.value){card.textContent=items.length ? "조건에 맞는 상대가 없습니다. 검색어를 지워 전체 목록을 확인하세요." : "이 ZIP에는 확인할 수 있는 계정이나 대화방이 없습니다.";return;}
    const h=person.value.startsWith("@") ? person.value.slice(1) : "";
    const a=accounts.get(h);
    const selected=rooms.filter(r=>h ? links.get(r.index)?.account===h : "#"+r.index===person.value);
    const heading=document.createElement("h3");
    heading.textContent=h?"@"+h:selected[0]?.name;
    const relation=document.createElement("p");
    relation.textContent=!h ? "DM 표시 이름만 확인된 대화방입니다."
      : [social.followers ? (a?.follower?"나를 팔로우함":"팔로워 목록에 없음"):"팔로워 목록 미확인",social.following?(a?.following?"내가 팔로우함":"팔로잉 목록에 없음"):"팔로잉 목록 미확인"].join(" · ");
    const grid=document.createElement("div");grid.className="person-metrics";
    if (document.activeElement !== query) grid.classList.add("person-enter");
    function metric(label:string,value:string,detail:string){
      const section=document.createElement("div"), name=document.createElement("small"), count=document.createElement("strong"), note=document.createElement("p");
      name.textContent=label;count.textContent=value;note.textContent=detail;
      section.append(name,count,note);grid.append(section);
    }
    const sum=(k:"sent"|"received"|"unknown"|"total")=>selected.reduce((n,r)=>n+r[k],0);
    metric("1:1 DM",selected.length?fmt(sum("total"))+"건":"연결된 방 없음",selected.length?`내가 보냄 ${fmt(sum("sent"))} · 상대가 보냄 ${fmt(sum("received"))}`+(sum("unknown")?` · 방향 미확인 ${sum("unknown")}`:""):"");
    for(const isLike of [true,false]){
      const entries=Object.entries(kinds).filter(([key])=>key.endsWith("Like")===isLike);
      metric(isLike?"내가 누른 좋아요":"내가 작성한 댓글",h?fmt((isLike?a?.likes:a?.comments)||0)+"건":"계정 미연결",h?entries.map(([k,v])=>v+" "+(a?.counts[k as Kind]||0)).join(" · "):"");
    }
    card.append(heading,relation,grid);
    for(const r of selected) {
      const btn=document.createElement("button");
      btn.textContent=title(r)+" · 대화 열기";
      btn.onclick=()=>openRoom(r.index);
      const info=document.createElement("p");info.textContent=(links.get(r.index)?.source || "계정 미연결")+` · 대화한 날 ${r.active}일 · 서로 보낸 날 ${r.mutual}일`;
      list.append(info,btn);
    }
  }
  function focusAccount(h:string) {query.value="";options("@"+h);}
  person.onchange=render;query.oninput=()=>options();
  const initial=[...links.values()][0]?.account || [...accounts.values()].sort((a,b)=>b.likes+b.comments-a.likes-a.comments)[0]?.account;
  options(initial?"@"+initial:"");
  return (h:string)=>{focusAccount(h);root.scrollIntoView({block:"start"});person.focus({preventScroll:true});};
}

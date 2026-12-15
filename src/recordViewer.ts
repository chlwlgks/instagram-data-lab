import { records, parseExport, type Json as Value } from "./insights/fields";
import { thumbnailCache } from "./thumbnailCache";
import { byTime, orderFiles } from "./recordOrder";
import { gallery, mediaViewer, references, sectionFor } from "./mediaGallery";
import { glyph } from "./glyph";
import { closeDialog, showDialog } from "./motion";
import { BlobReader, BlobWriter, TextWriter, ZipReader } from "@zip.js/zip.js";
import { category, label } from "./catalog";
import { decoded, timestamp, type Item, type Conversation } from "./model";

const fieldNames: Record<string, string> = {
  Search: "검색어", Time: "시각", timestamp: "시각", timestamp_ms: "메시지 시각",
  creation_timestamp: "생성 시각", timestamp_value: "시각", title: "이름", href: "링크",
  uri: "파일 경로", value: "내용", content: "본문", sender_name: "발신자", actor: "반응한 사람",
  reaction: "반응", label_values: "", string_map_data: "", string_list_data: "", label: "항목",
};
function describe(value: Value, key = "", prefix = ""): string[] {
  if (Array.isArray(value)) return value.flatMap(v => describe(v, key, prefix));
  if (value !== null && typeof value === "object") {
    const name = typeof value.label === "string" ? decoded(value.label) : "";
    const fields = Object.entries(value).filter(([k]) => k !== "label" || !name);
    const context = name || (key && !["label_values","string_map_data","string_list_data","media_map_data","dict","vec"].includes(key) ? decoded(key) : prefix);
    const lines = fields.flatMap(([k, v]) => describe(v, k, context));
    return lines.length ? lines : name ? [name] : [];
  }
  if (value === "" || value === null) return [];
  let text = typeof value === "string" ? decoded(value) : String(value);
  if (typeof value === "number" && value > 0 && /^(creation_timestamp|timestamp(_ms|_value)?)$/.test(key)) {
    const date = new Date((key === "timestamp_ms" ? value : value * 1000) + 32400000);
    if (Number.isFinite(date.getTime())) text = date.toISOString().slice(0,19).replace("T"," ");
  }
  const field = key === "value" && prefix ? "" : (Object.hasOwn(fieldNames,key) ? fieldNames[key] : decoded(key));
  return [[prefix, field, text].filter(Boolean).join(" · ")];
}
export function recordViewer(root: HTMLElement, source: Blob, files: Item[], chats: Conversation[], demo: boolean) {
  root.innerHTML = '<div class="record-filters"><div class="filters"><label>기록 종류 <select data-kind></select></label><label>원본 파일 <select data-source></select></label></div><details class="source-path"><summary>원본 경로 보기</summary><p></p></details></div><div data-content></div><div data-gallery hidden></div>';
  const kind = root.querySelector<HTMLSelectElement>("[data-kind]")!;
  const select = root.querySelector<HTMLSelectElement>("[data-source]")!;
  const content = root.querySelector<HTMLElement>("[data-content]")!;
  const groups = new Map<string, Item[]>();
  const paths = new Map(files.map(f => [f.path, f]));
  const galleryRoot = root.querySelector<HTMLElement>("[data-gallery]")!;
  const filters = root.querySelector<HTMLElement>(".record-filters")!;
  const sections = new Map<string,Item[]>();
  const refs = references(chats);
  let media: ReturnType<typeof gallery> | undefined;
  for (const file of files) {
    const section = sectionFor(file);
    if (!sections.has(section)) sections.set(section, []);
    sections.get(section)!.push(file);
    if (section !== "기록") continue;
    const key = category(file.path);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(file);
  }
  const priority = ["search","saved_posts","link_history","story_insights"];
  const ordered = [...new Set([...priority.filter(k => groups.has(k)), ...groups.keys()])];
  for (const key of ordered) kind.add(new Option(key === "message" ? "DM 원본" : label(key), key));
  const reader = new ZipReader(new BlobReader(source), {useWebWorkers:false});
  let index: Promise<Map<string, import("@zip.js/zip.js").FileEntry>> | undefined;
  const cache = thumbnailCache(orderFiles(sections.get("사진") || [], "newest"), read);
  function sources() {
    select.replaceChildren();
    const entries = groups.get(kind.value) || [];
    const fragment = document.createDocumentFragment();
    for (const f of entries) {
      const split = f.path.lastIndexOf("/");
      const suffix = entries.length > 1 && split >= 0 ? " · " + f.path.slice(0,split) : "";
      fragment.append(new Option(f.path.slice(split+1) + suffix, f.path));
    }
    select.append(fragment);
    select.disabled = entries.length === 1;
    select.parentElement!.hidden = entries.length === 1;
  }
  async function entryFor(path: string) {
    index ??= reader.getEntries().then(entries => new Map(entries.filter(e => !e.directory).map(e => [e.filename,e])));
    return (await index).get(path);
  }
  async function read(path: string) {
    const entry = await entryFor(path);
    if (!entry || entry.encrypted) throw Error();
    return entry.getData(new BlobWriter(), {checkSignature:true});
  }
  function photo(path: string) {
    const file = paths.get(path);
    if (!file) return null;
    if (file.type === "사진") return () => read(path);
  }
  // Archive and preview have independent reads, object URLs and inline media.
  // A slow read in a closed preview cannot replace an open file in the archive.
  function recordList(content:HTMLElement) {
    let version = 0, url = "";
    let inlineViewer: ReturnType<typeof mediaViewer> | undefined;
    function clear() {
      version++;
      inlineViewer?.dispose();
      inlineViewer = undefined;
      content.replaceChildren();
      if (url) URL.revokeObjectURL(url);
      url = "";
    }
    function list(values: Value[], selected?:number) {
      content.innerHTML = '<label>내역 검색 <input type="search" placeholder="선택한 파일에서 검색"></label><div class="sort-row"><span data-count role="status"></span><label class="raw-fields"><input type="checkbox">원본 필드</label><label>정렬 <select aria-label="기록 정렬"><option value="original">원본 순서</option><option value="newest">최신순</option><option value="oldest">오래된순</option></select></label></div><small class="order-note"></small><div data-list></div><div class="pager"><button>이전</button><span></span><button>다음</button></div>';
      const input = content.querySelector("input")!;
      const rows = content.querySelector<HTMLElement>("[data-list]")!;
      const [prev,next] = content.querySelectorAll("button");
      const sort = content.querySelector("select")!;
      const raw = content.querySelector<HTMLInputElement>(".raw-fields input")!;
      raw.onchange = render;
      const note = content.querySelector<HTMLElement>(".order-note")!;
      const times = new Map<Value,number>();
      let page = selected!==undefined && selected<values.length ? Math.floor(selected/20) : 0, matches = values;
      function render() {
        rows.replaceChildren();
        for (const [offset,v] of matches.slice(page*20,page*20+20).entries()) {
          const item = document.createElement("article");
          if (selected!==undefined && page*20+offset===selected) {
            item.className="source-focus";
            item.tabIndex=-1;
            item.append(Object.assign(document.createElement("strong"),{textContent:"분석 원본 · "+(selected+1).toLocaleString("ko-KR")+"번째 항목"}));
          }
          const lines = describe(v);
          const summary = document.createElement("p");
          const linked: Item[] = [];
          for (const line of lines) {
            const path = line.split(" · ").at(-1)!;
            const file = paths.get(path);
            if (file && file.type !== "기록" && !linked.includes(file)) linked.push(file);
          }
          const appendLines = (target: HTMLElement, lines: string[]) => {
            for (const line of lines) {
              const offset = line.includes(" · ") ? line.lastIndexOf(" · ") + 3 : 0;
              const address = line.slice(offset);
              const attachment = paths.get(address);
              if (attachment && linked.includes(attachment)) {
                const open = document.createElement("button");
                open.className = "inline-attachment";
                open.textContent = attachment.type + " 열기 · " + address.split("/").pop();
                open.title = address;
                open.onclick = () => {
                  inlineViewer ??= mediaViewer(content, read, refs);
                  inlineViewer.open(linked,linked.indexOf(attachment));
                };
                target.append(open,"\n");
              } else if (!demo && /^https?:\/\/[^\s]+$/i.test(address)) {
                const link = document.createElement("a");
                link.href = address; link.textContent = address;
                link.target = "_blank"; link.rel = "noopener noreferrer";
                target.append(line.slice(0,offset),link,"\n");
              } else target.append(line,"\n");
            }
          };
          appendLines(summary, lines.length ? lines.slice(0,12) : ["값이 비어 있습니다."]);
          if (lines.length > 12) {
            const more = document.createElement("details");
            const title = document.createElement("summary");
            title.textContent = "나머지 필드 " + (lines.length-12) + "개 보기";
            more.append(title);
            more.ontoggle = () => {
              if (!more.open || more.children.length > 1) return;
              const rest = document.createElement("p");
              appendLines(rest, lines.slice(12)); more.append(rest);
            };
            item.append(summary, more);
          } else item.append(summary);
          if (raw.checked) {
            const pre = document.createElement("pre");
            pre.textContent = JSON.stringify(v,null,2);
            item.append(pre);
          }
          rows.append(item);
        }
        const pages = Math.ceil(matches.length/20);
        content.querySelector(".pager span")!.textContent = matches.length ? matches.length.toLocaleString("ko-KR") + "개 항목 · " + (page+1) + " / " + pages : "표시할 항목이 없습니다.";
        content.querySelector("[data-count]")!.textContent = matches.length
          ? `총 ${matches.length.toLocaleString("ko-KR")}개 항목`
          : input.value.trim() ? "검색 결과가 없습니다." : "표시할 항목이 없습니다.";
        content.querySelector<HTMLElement>(".pager")!.hidden = pages <= 1;
        prev.disabled = page === 0;
        next.disabled = page+1 >= pages;
      }
      const searchable = new Map<Value, string>();
      sort.onchange = input.oninput = () => {
        selected=undefined;
        const q = input.value.trim().toLowerCase();
        matches = q ? values.filter(v => {
          if (!searchable.has(v)) searchable.set(v, describe(v).join("\n").toLowerCase());
          return searchable.get(v)!.includes(q);
        }) : values;
        note.textContent = "";
        if (sort.value !== "original") {
          for (const value of matches) {
            if (value && typeof value === "object" && !Array.isArray(value) && !times.has(value)) times.set(value, timestamp(value));
          }
          matches = matches.slice().sort((a,b) => byTime(times.get(a),times.get(b),sort.value === "oldest"));
          if (matches.some(value=>!(times.get(value)! > 0))) note.textContent = "날짜 미상 항목은 맨 뒤에 표시됩니다.";
        }
        page = 0; render();
      };
      function move(step: number) {
        page += step;
        render();
        rows.tabIndex = -1;
        rows.focus({preventScroll:true});
        rows.scrollIntoView({block:"start"});
      }
      prev.onclick = () => move(-1);
      next.onclick = () => move(1);
      render();
      const target=rows.querySelector<HTMLElement>(".source-focus");
      if (target && content.getClientRects().length) {
        target.focus({preventScroll:true});
        target.scrollIntoView({block:"start"});
      }
    }
    async function showRecord(path: string,record?:number) {
      clear();
      const ticket = version;
      content.textContent = "파일을 여는 중…";
      try {
        const entry = await entryFor(path);
        if (ticket !== version) return;
        if (!entry || entry.encrypted) throw Error();
        const raw = await entry.getData(new TextWriter(), {checkSignature:true});
        if (ticket !== version) return;
        if (/\.json$/i.test(path)) list(records(parseExport(raw)),record);
        else list([raw]);
        const save = document.createElement("a");
        url = URL.createObjectURL(new Blob([raw], {type:"application/octet-stream"}));
        save.href = url;
        save.download = path.split("/").pop() || "record";
        save.textContent = "원본 파일 저장";
        content.append(save);
      } catch { if (ticket === version) content.textContent = "파일을 열 수 없습니다. 전체 파일에서 상태를 확인하세요."; }
    }
    return {showRecord,clear};
  }

  const archive=recordList(content);
  function loadSelection() {
    root.querySelector(".source-path p")!.textContent=select.value;
    void archive.showRecord(select.value);
  }
  kind.onchange=()=>{sources();loadSelection();};
  select.onchange=loadSelection;
  sources();
  let shown="";
  function show(section:string) {
    filters.hidden=content.hidden=section!=="기록";
    galleryRoot.hidden=!content.hidden;
    if (section==="기록") {
      if (!content.childElementCount && !content.textContent) loadSelection();
    } else if (shown!==section) {
      media?.dispose();
      shown=section;
      media=gallery(galleryRoot,sections.get(section)!,refs,read,cache);
    }
  }

  const host=root.closest("main")!;
  const preview=document.createElement("dialog");
  preview.id="record-preview";
  preview.className="record-viewer";
  preview.setAttribute("aria-labelledby","preview-name");
  preview.innerHTML=`<div class="preview-heading">
    <h2 id="preview-name" autofocus tabindex="-1"></h2>
    <button data-fields hidden>세부 필드</button>
    <button aria-label="닫기">${glyph("x")}</button>
    </div><div class="preview-scroll">
      <details class="source-path"><summary>원본 경로 보기</summary><p></p></details>
      <div data-content></div>
    </div>`;
  host.append(preview);
  const previewContent=preview.querySelector<HTMLElement>("[data-content]")!;
  const inspector=recordList(previewContent);
  const [fields,close]=preview.querySelectorAll("button");
  close.onclick=()=>closeDialog(preview);
  preview.onclick=event=>{
    if (event.target!==preview) return;
    const rect=preview.getBoundingClientRect();
    if (event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom)
      closeDialog(preview);
  };
  preview.onclose=()=>{
    if (preview.open) return;
    inspector.clear();
    fields.onclick=null;
  };
  let attachment:ReturnType<typeof mediaViewer>|undefined;
  function open(path:string,record?:number,onField?:()=>void) {
    const file=paths.get(path);
    if (file && sectionFor(file)!=="기록") {
      const section=sections.get(sectionFor(file))!;
      attachment??=mediaViewer(host,read,refs);
      attachment.open(section,section.indexOf(file));
      return;
    }
    preview.querySelector("h2")!.textContent=path.split("/").pop() || "원본 기록";
    preview.querySelector("details")!.open=false;
    preview.querySelector("p")!.textContent=path;
    fields.hidden=!onField;
    fields.onclick=()=>{preview.close();onField?.();};
    showDialog(preview, () => open(path,record,onField));
    preview.querySelector(".preview-scroll")!.scrollTop=0;
    if (file) void inspector.showRecord(path,record);
    else previewContent.textContent="ZIP에서 해당 파일을 찾을 수 없습니다.";
  }
  function closeAll() {
    preview.close();
    inspector.clear();
    attachment?.dispose();
    archive.clear();
    media?.dispose();
    cache.close();
    void reader.close();
  }
  return {open,photo,read,show,close:closeAll};
}

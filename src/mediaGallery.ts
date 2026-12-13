import { orderFiles } from "./recordOrder";
import type { ThumbnailCache } from "./thumbnailCache";
import { icon } from "./icons";
import { closeDialog, showDialog } from "./motion";
import type { Conversation, Item } from "./model";

export function sectionFor(file: Item) {
  return ["기록","사진","영상","음성"].includes(file.type) ? file.type : "기타";
}

type ReadBlob = (path: string) => Promise<Blob>;
type Reference = { room: string; sender: string; time: number };

export function references(chats: Conversation[]) {
  const refs = new Map<string, Reference>();
  for (const chat of chats) {
    for (const message of chat.messages) {
      if (!message.attachments) continue;
      for (const path of message.attachments) {
        if (refs.has(path) && !(message.time > (refs.get(path)!.time || 0))) continue;
        refs.set(path, { room: chat.title || chat.members.join(", "), sender: message.sender, time: message.time });
      }
    }
  }
  return refs;
}

const nameOf = (path: string) => path.split("/").pop() || path;
function album(path: string) {
  if (/(^|\/)messages\//i.test(path)) return "DM";
  if (/(^|\/)posts\//i.test(path)) return "게시물";
  if (/(^|\/)stories\//i.test(path)) return "스토리";
  if (/(^|\/)reels\//i.test(path)) return "릴스";
  return "기타";
}

function caption(file: Item, refs: Map<string,Reference>) {
  const ref = refs.get(file.path);
  const date = file.recordTime
    ? new Date(file.recordTime + 32400000).toISOString().slice(0,19).replace("T"," ") + " KST"
    : "날짜 미상";
  return [album(file.path),ref?.room,ref?.sender,date].filter(Boolean).join(" · ");
}

export function mediaViewer(root: HTMLElement, read: ReadBlob, refs: Map<string,Reference>) {
  const dialog = document.createElement("dialog");
  dialog.className = "media-viewer";
  dialog.setAttribute("aria-label", "첨부파일 보기");
  dialog.innerHTML = `<div class="media-top">
    <span role="status"></span>
    <a hidden>원본 저장</a>
    <button aria-label="닫기">${icon("close")}</button></div>
    <div class="media-stage"></div>
    <div class="media-bottom">
      <button aria-label="이전 파일">${icon("arrow")}</button>
      <div><strong></strong><small></small></div>
      <button aria-label="다음 파일">${icon("arrow")}</button>
    </div><details><summary>전체 경로 보기</summary><div></div></details>`;
  root.append(dialog);
  const stage = dialog.querySelector<HTMLElement>(".media-stage")!;
  const save = dialog.querySelector("a")!;
  const [close, prev, next] = dialog.querySelectorAll("button");
  const details = dialog.querySelector("details")!;
  let items: Item[] = [], current = 0, generation = 0, url = "";
  function release() {
    generation++;
    stage.querySelector<HTMLMediaElement>("video,audio")?.pause();
    stage.replaceChildren();
    save.hidden = true;
    save.removeAttribute("href");
    if (url) URL.revokeObjectURL(url);
    url = "";
  }
  async function show(i: number, initial = false) {
    if (!items[i]) return;
    release();
    const ticket = generation, file = items[i];
    stage.dataset.direction = initial ? "open" : i > current ? "next" : "previous";
    current = i;
    prev.disabled = i === 0;
    next.disabled = i === items.length - 1;
    if (document.activeElement === prev && prev.disabled || document.activeElement === next && next.disabled) close.focus();
    dialog.querySelector("span")!.textContent = (i+1).toLocaleString("ko-KR") + " / " + items.length.toLocaleString("ko-KR");
    dialog.querySelector("strong")!.textContent = nameOf(file.path);
    dialog.querySelector("small")!.textContent = caption(file,refs);
    details.querySelector("div")!.textContent = file.path;
    stage.textContent = "파일을 여는 중…";
    try {
      const blob = await read(file.path);
      if (generation !== ticket) return;
      save.href = url = URL.createObjectURL(blob);
      save.download = nameOf(file.path);
      save.hidden = false;
      const tag = file.type === "사진" ? "img" : file.type === "영상" ? "video" : file.type === "음성" ? "audio" : null;
      if (!tag) { stage.textContent = "원본을 저장해 확인할 수 있습니다."; return; }
      const media = document.createElement(tag);
      if (media instanceof HTMLImageElement) media.alt = nameOf(file.path);
      else {
        media.controls = true;
        if (media instanceof HTMLVideoElement) media.playsInline = true;
      }
      media.onerror = () => {
        if (generation === ticket) stage.textContent = "미리보기를 지원하지 않는 형식입니다. 원본을 저장해 확인하세요.";
      };
      media.src = url;
      stage.replaceChildren(media);
    } catch {
      if (generation === ticket) stage.textContent = "파일을 열 수 없습니다. 파일 내역에서 처리 결과를 확인하세요.";
    }
  }
  close.onclick = () => closeDialog(dialog);
  prev.onclick = () => void show(current-1);
  next.onclick = () => void show(current+1);
  dialog.onclose = () => { if (!dialog.open) release(); };
  dialog.onkeydown = e => {
    if (e.target instanceof HTMLMediaElement || e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    void show(current + (e.key === "ArrowLeft" ? -1 : 1));
  };
  let start: Touch | undefined;
  stage.ontouchstart = e => { start = e.touches.length === 1 ? e.touches[0] : undefined; };
  stage.ontouchend = e => {
    if (!start || e.target instanceof HTMLMediaElement || window.visualViewport?.scale !== 1) return;
    const dx = e.changedTouches[0].clientX - start.clientX;
    const dy = e.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > Math.max(55, Math.abs(dy)*1.5)) void show(current + (dx > 0 ? -1 : 1));
    start = undefined;
  };
  return {
    open(files: Item[], i: number) {
      items = files;
      details.open = false;
      showDialog(dialog);
      void show(i, true);
    },
    dispose() { dialog.close(); release(); dialog.remove(); },
  };
}

// Retain recently seen DOM images as well as the shared compressed previews.
function thumbnails(cache: ThumbnailCache) {
  const files = new WeakMap<HTMLButtonElement,Item>();
  const active = new Map<HTMLButtonElement,() => void>();
  const recent = new Set<HTMLButtonElement>();
  function release(button: HTMLButtonElement) {
    active.get(button)?.();
    active.delete(button);
    const img = button.querySelector("img");
    if (img) URL.revokeObjectURL(img.src);
    button.querySelector("img,small")?.remove();
  }
  function mount(button: HTMLButtonElement) {
    recent.delete(button);
    if (active.has(button)) return;
    const cancel = cache.request(files.get(button)!, blob => {
      if (!blob) {
        const note = document.createElement("small");
        note.textContent = "미리보기 불가";
        button.append(note);
        return;
      }
      const img = new Image();
      img.alt = "";
      img.src = URL.createObjectURL(blob);
      button.prepend(img);
    });
    active.set(button,cancel);
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const button = entry.target as HTMLButtonElement;
      if (entry.isIntersecting && button.isConnected) mount(button);
      else if (active.has(button)) {
        if (!button.querySelector("img")) release(button);
        else recent.add(button);
      }
    }
    while (recent.size > 96) {
      const oldest = recent.values().next().value!;
      recent.delete(oldest);
      release(oldest);
    }
  }, {rootMargin:"1500px 0px"});
  return {
    observe(button: HTMLButtonElement, file: Item) { files.set(button,file); observer.observe(button); },
    clear() {
      observer.disconnect();
      observer.takeRecords();
      recent.clear();
      for (const button of active.keys()) release(button);
    },
  };
}

export function gallery(root: HTMLElement, files: Item[], refs: Map<string,Reference>, read: ReadBlob, cache: ThumbnailCache) {
  const kind = sectionFor(files[0]);
  const grid = kind === "사진" || kind === "영상";
  const albums = [...new Set(files.map(f => album(f.path)))];
  root.innerHTML = `<div class="gallery-tools">
    <div class="albums" role="group" aria-label="파일 위치"></div>
    <input type="search" aria-label="첨부파일 검색" placeholder="파일명, 대화방, 보낸 사람 검색">
  </div><div class="sort-row"><span class="media-count" role="status"></span>
    <label>정렬 <select aria-label="첨부파일 정렬">
      <option value="newest">최신순</option><option value="oldest">오래된순</option>
      <option value="name">파일명순</option><option value="size">용량 큰순</option><option value="zip">ZIP 순서</option>
    </select></label></div><small class="order-note"></small>
  <div class="${grid ? "media-grid" : "media-list"}"></div>`;
  const filters = root.querySelector<HTMLElement>(".albums")!;
  const search = root.querySelector("input")!;
  const count = root.querySelector<HTMLElement>(".media-count")!;
  const sort = root.querySelector("select")!;
  const note = root.querySelector<HTMLElement>(".order-note")!;
  const tiles = root.querySelector<HTMLElement>(".media-grid,.media-list")!;
  const thumbs = thumbnails(cache);
  if (!files.some(f => f.recordTime)) {
    sort.value = "name";
    sort.querySelectorAll('option[value="newest"], option[value="oldest"]').forEach(o => o.remove());
  }
  const preview = mediaViewer(root, read, refs);
  const top = document.createElement("button");
  top.className = "media-top-link";
  top.textContent = "맨 위로 ↑";
  top.hidden = true;
  top.onclick = () => {
    const tab = root.parentElement!.querySelector<HTMLButtonElement>('.record-tabs [aria-pressed="true"]')!;
    tab.focus({preventScroll:true});
    tab.scrollIntoView({block:"start"});
  };
  root.append(top);
  const visibility = new IntersectionObserver(([entry]) => {
    top.hidden = entry.isIntersecting || entry.boundingClientRect.bottom >= 0;
  });
  visibility.observe(count);
  let active = "전체", matches = files;
  if (albums.length > 1) for (const name of ["전체", ...albums]) {
    const button = document.createElement("button");
    button.textContent = name;
    button.onclick = () => { active = name; render(); };
    filters.append(button);
  }
  filters.hidden = !filters.childElementCount;
  function render() {
    thumbs.clear();
    for (const b of filters.querySelectorAll("button")) b.setAttribute("aria-pressed",String(b.textContent===active));
    const q = search.value.trim().toLowerCase();
    matches = files.filter(f => (active === "전체" || album(f.path) === active) &&
      (!q || (f.path + " " + caption(f,refs)).toLowerCase().includes(q)));
    matches = orderFiles(matches,sort.value);
    const missing = matches.filter(f => !f.recordTime).length;
    const chronological = sort.value === "newest" || sort.value === "oldest";
    note.textContent = chronological && matches.length
      ? "DM은 전송 시각, 그 외는 연결된 기록 시각 기준 (한국 시간)" + (missing ? " · 날짜 미상 " + missing.toLocaleString("ko-KR") + "개는 맨 뒤" : "")
      : sort.value === "zip" ? "ZIP에 저장된 파일 순서" : "";
    count.textContent = matches.length ? kind + " " + matches.length.toLocaleString("ko-KR") + (kind === "사진" ? "장" : "개") : "조건에 맞는 파일이 없습니다.";
    const fragment = document.createDocumentFragment();
    matches.forEach((file,i) => {
      const button = document.createElement("button");
      button.dataset.index = String(i);
      const name = nameOf(file.path), detail = caption(file,refs);
      button.title = name + " · " + detail;
      button.setAttribute("aria-label", button.title);
      if (grid) {
        if (kind === "영상") button.innerHTML = icon("play");
        thumbs.observe(button,file);
      } else {
        button.innerHTML = icon(kind === "음성" ? "play" : "folder") + "<div><strong></strong><small></small></div>";
        button.querySelector("strong")!.textContent = name;
        button.querySelector("small")!.textContent = detail;
      }
      fragment.append(button);
    });
    tiles.replaceChildren(fragment);
  }
  tiles.onclick = event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-index]");
    if (button) preview.open(matches,Number(button.dataset.index));
  };
  sort.onchange = search.oninput = render;
  render();
  return {
    open(file: Item) {
      const i = matches.indexOf(file);
      const button = tiles.children[i] as HTMLButtonElement;
      button.focus({preventScroll:true});
      button.scrollIntoView({block:"center"});
      preview.open(matches,i);
    },
    dispose() { visibility.disconnect(); thumbs.clear(); preview.dispose(); },
  };
}

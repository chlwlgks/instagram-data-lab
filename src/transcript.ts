import { messageDirection } from "./dmStats";
import type { Conversation } from "./model";

type Message = Conversation["messages"][number];
const dateFormat = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
});
const timeFormat = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", hour: "numeric", minute: "2-digit",
});

export type PhotoLookup = (path: string) => (() => Promise<Blob>) | null | undefined;

function enlarge(button: HTMLButtonElement, url: string, filename: string) {
  const dialog = document.createElement("dialog");
  dialog.className = "chat-preview";
  dialog.setAttribute("aria-label", "DM 사진");
  dialog.innerHTML = `
    <img alt="DM 사진" tabindex="-1" autofocus>
    <div class="preview-tools">
      <a><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg>원본 저장</a>
      <button type="button" aria-label="닫기" title="닫기 (Esc)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
    </div>`;
  dialog.querySelector("img")!.src = url;
  const save = dialog.querySelector("a")!;
  save.href = url;
  save.download = filename;
  dialog.querySelector("button")!.onclick = () => dialog.close();
  dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
  dialog.onclose = () => dialog.remove();
  button.after(dialog);
  dialog.showModal();
}

function photoPreviews(stream: HTMLElement, lookup: PhotoLookup) {
  const loaders = new WeakMap<HTMLButtonElement, () => Promise<Blob>>();
  const active = new Map<HTMLButtonElement, {url?: string}>();
  function release(button: HTMLButtonElement) {
    const state = active.get(button);
    if (!state) return;
    active.delete(button);
    if (state.url) URL.revokeObjectURL(state.url);
    button.replaceChildren("사진 불러오는 중…");
    button.disabled = true;
    button.onclick = null;
  }
  async function load(button: HTMLButtonElement) {
    if (active.has(button)) return;
    const state: {url?: string} = {};
    active.set(button, state);
    try {
      const blob = await loaders.get(button)!();
      if (active.get(button) !== state) return;
      const img = new Image();
      const url = state.url = URL.createObjectURL(blob);
      img.src = url;
      img.alt = "DM 사진 크게 보기";
      await img.decode();
      if (active.get(button) !== state) return;
      button.replaceChildren(img);
      button.disabled = false;
      button.onclick = () => enlarge(button, url, button.title);
    } catch {
      if (active.get(button) !== state) return;
      observer.unobserve(button);
      release(button);
      button.disabled = false;
      button.textContent = "미리보기 불가 · 원본 열기";
      button.onclick = () => button.dispatchEvent(new CustomEvent("open-attachment", {bubbles:true, detail:button.dataset.path}));
    }
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const button = entry.target as HTMLButtonElement;
      if (entry.isIntersecting) void load(button);
      else release(button);
    }
  }, {root: stream, rootMargin: "600px 0px"});
  function attach(button: HTMLButtonElement, path: string) {
    const read = lookup(path);
    if (read === null) {
      button.disabled = true;
      button.textContent = "ZIP에 첨부파일 없음";
    } else if (read) {
      loaders.set(button, read);
      button.dataset.path = path;
      button.title = button.textContent || "사진";
      button.className = "chat-photo";
      button.disabled = true;
      button.textContent = "사진 불러오는 중…";
      observer.observe(button);
    }
  }
  return { attach, close() {
    observer.disconnect();
    observer.takeRecords();
    active.forEach((_, button) => release(button));
  }};
}

function messageRow(message: Message, older: Message | undefined, owners: ReadonlySet<string>, attach: ReturnType<typeof photoPreviews>["attach"]) {
  const row = document.createElement("div");
  const direction = messageDirection(message.sender, owners);
  row.className = "chat-row " + direction;
  const day = Number.isFinite(message.time) ? dateFormat.format(message.time) : "날짜 미상";
  const olderDay = older && (Number.isFinite(older.time) ? dateFormat.format(older.time) : "날짜 미상");
  if (day !== olderDay) {
    const divider = document.createElement("div");
    divider.className = "chat-date";
    divider.textContent = day;
    row.append(divider);
  }
  const grouped = older && message.sender.trim() && older.sender === message.sender
    && Math.floor(older.time / 60000) === Math.floor(message.time / 60000);
  if (!grouped) {
    const meta = document.createElement("div");
    meta.className = "chat-meta";
    const name = direction === "sent" ? "나" : message.sender || "발신자 미상";
    const time = Number.isFinite(message.time) ? timeFormat.format(message.time) : "시각 미상";
    meta.textContent = [name, direction === "unknown" && "방향 미확인", time].filter(Boolean).join(" · ");
    row.append(meta);
  }
  const bubble = document.createElement("div");
  bubble.className = "chat-bubble";
  bubble.textContent = message.body;
  row.append(bubble);
  const paths = message.attachments || [];
  for (const path of paths) {
    const button = document.createElement("button");
    button.textContent = path.split("/").pop() || "첨부 열기";
    button.onclick = () => button.dispatchEvent(new CustomEvent("open-attachment", {bubbles: true, detail: path}));
    attach(button, path);
    row.append(button);
  }
  if (paths.length && message.body === `[사진 ${paths.length}개]` && row.querySelectorAll(".chat-photo").length === paths.length) {
    bubble.remove();
  }
  return row;
}

export function showTranscript(root: HTMLElement, newestFirst: Message[], owners: ReadonlySet<string>, empty: string, photo: PhotoLookup) {
  const status = document.createElement("p");
  status.className = "chat-status";
  status.setAttribute("role", "status");
  root.replaceChildren(status);
  if (!newestFirst.length) {
    status.textContent = empty;
    return;
  }
  const stream = document.createElement("div");
  stream.className = "chat-stream";
  stream.tabIndex = 0;
  stream.setAttribute("role", "region");
  stream.setAttribute("aria-label", "대화 기록");
  const previews = photoPreviews(stream, photo);
  for (let i = newestFirst.length - 1; i >= 0; i--) {
    stream.append(messageRow(newestFirst[i], newestFirst[i + 1], owners, previews.attach));
  }
  status.textContent = `메시지 ${newestFirst.length.toLocaleString("ko-KR")}건`;
  root.append(stream);
  requestAnimationFrame(() => { stream.scrollTop = stream.scrollHeight; });
  return previews.close;
}

import { glyph } from "./glyph.ts";

// The same destinations drive the rail, bottom bar, page titles and tabs.
// Only the archive tabs depend on the kinds of files in this report.
const sections = [
  { id: "overview", title: "한눈에 보기", short: "홈", icon: "layout-dashboard", tabs: [] },
  { id: "analysis", title: "활동 분석", short: "활동 분석", icon: "chart-no-axes-combined",
    tabs: [["brief","종합 분석"], ["ranking","전체 순위"], ["changes","기간 비교"], ["timing","시간 분석"]] },
  { id: "deep", title: "심층 분석", short: "심층 분석", icon: "explore",
    tabs: [["topic","주제별 분석"], ["field","세부 필드"], ["audit","분석 범위"]] },
  { id: "social", title: "교류와 DM", short: "교류·DM", icon: "messages-square",
    tabs: [["account","계정별 교류"], ["person","사람 찾기"], ["dm","DM 대화"], ["dm-rank","DM 순위"]] },
  { id: "archive", title: "보관함", short: "보관함", icon: "folder-open",
    tabs: [["기록","기록"], ["사진","사진"], ["영상","영상"], ["음성","음성"], ["기타","기타"], ["files","전체 파일"]] },
] as const;

export type Page = "overview" | typeof sections[number]["tabs"][number][0];
type Section = typeof sections[number]["id"];
type Tab = readonly [Page, string];
export function reportMenu(kinds: ReadonlySet<string>) {
  return sections.map(section => ({
    ...section,
    tabs: (section.tabs as readonly Tab[]).filter(([id]) =>
      section.id !== "archive" || id === "files" || kinds.has(id)),
  }));
}
type Menu = ReturnType<typeof reportMenu>;

export function workspace(menu: Menu, demo: boolean, period: string) {
  return `<aside class="rail">
    <div class="brand">${glyph("chart-column-big")}<span>인스타그램 데이터 랩</span></div>
    <nav aria-label="리포트 메뉴">${menu.map(s =>
      `<button data-view="${s.id}">${glyph(s.icon)}<span>${s.title}</span><b>${s.short}</b></button>`).join("")}</nav>
  </aside>
  <div class="toolbar">
    <div class="toolbar-inner">
      <button id="go-back" hidden>${glyph("arrow-right")}</button>
      <h1 id="page-name" tabindex="-1"></h1>
      <small class="report-period">${glyph("calendar-days")}${period}</small>
      <div class="data-source">
        <button id="source-button" aria-expanded="false" aria-controls="source-actions">
          ${glyph("database")}${demo ? "예시 데이터" : "내 ZIP"}${glyph("chevron-right")}
        </button>
        <div id="source-actions" hidden>
          <small>${period}</small>
          <button id="again">${glyph("folder-open")}다른 데이터 열기</button>
          <button id="leave">${glyph("x")}리포트 닫기</button>
        </div>
      </div>
    </div>
    ${menu.filter(s => s.tabs.length > 1).map(s =>
      `<div role="tablist" class="analysis-tabs" aria-label="${s.title} 항목" data-group="${s.id}" hidden>
        ${s.tabs.map(([id, label]) =>
          `<button role="tab" id="tab-${id}" aria-controls="report-content" data-page="${id}">${label}</button>`).join("")}
      </div>`).join("")}
  </div>`;
}

// History contains only an opaque session id and positions. File paths, search
// queries, names, and the loaded report never enter the URL or history state.
type Visit = { page: Page; room?: number; fromDetail: boolean; y: number; focus?: WeakRef<HTMLElement> };
type Layer = { dialog: HTMLDialogElement; reopen: () => void };
export function reportNavigation(root: HTMLElement, menu: Menu,
  show: (section: Section, page: Page, room?: number) => HTMLElement | void,
  initial: Partial<Record<Section, Page>> = {}) {
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const heading = get("#page-name");
  const content = get("#report-content");
  const back = get<HTMLButtonElement>("#go-back");
  const source = get("#source-button");
  const actions = get("#source-actions");
  const buttons = root.querySelectorAll<HTMLButtonElement>("[data-view]");
  const tabs = root.querySelectorAll<HTMLElement>("[data-group]");
  const selected = new Map(menu.map(s => [s.id, initial[s.id] ?? s.tabs[0]?.[0] ?? "overview"]));
  const session = crypto.getRandomValues(new Uint32Array(2)).join("-");
  const visits: Visit[] = [{page:"overview", fromDetail:false, y:0}];
  let index = 0;
  const previousScrollMode = history.scrollRestoration;
  history.scrollRestoration = "manual";
  history.replaceState({session, index}, "");

  function setExpanded(open: boolean) {
    actions.hidden = !open;
    source.setAttribute("aria-expanded", String(open));
  }
  source.onclick = () => setExpanded(actions.hidden);
  source.onkeydown = event => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setExpanded(true);
      get("#again").focus();
    }
  };
  const controller = new AbortController();
  const {signal} = controller;
  // Back dismisses just the topmost preview. Keep only the current page's
  // temporary callbacks for Forward, releasing them on the next page change.
  const layers: Layer[] = [];
  let depth = 0, replaying = false;
  root.addEventListener("report-dialog", event => {
    const dialog = event.target as HTMLDialogElement;
    const layer = {dialog, reopen:(event as CustomEvent<() => void>).detail};
    if (!replaying) {
      layers.length = depth;
      history.pushState({session, index, depth:depth+1}, "");
    }
    layers[depth++] = layer;
    dialog.addEventListener("close", () => {
      if (!dialog.open && layers[depth-1] === layer) history.back();
    }, {once:true, signal});
  }, {signal});
  function restoreLayers(target: number) {
    while (depth > target) layers[--depth].dialog.close();
    replaying = true;
    try {
      while (depth < target && layers[depth]) {
        const before = depth;
        layers[depth].reopen();
        if (before === depth) break;
      }
    } finally { replaying = false; }
  }
  const outside = (event: Event) => {
    if (!actions.hidden && !source.parentElement!.contains(event.target as Node)) setExpanded(false);
  };
  document.addEventListener("pointerdown", outside, {signal});
  document.addEventListener("focusin", outside, {signal});
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !actions.hidden) {
      setExpanded(false);
      source.focus();
    }
  }, {signal});
  actions.onclick = () => setExpanded(false);

  function locate(page: Page) {
    const section = menu.find(s => page === "overview" ? s.id === page : s.tabs.some(([id]) => id === page))!;
    const label = section.tabs.find(([id]) => id === page)?.[1] || section.title;
    return {section, label};
  }
  function display(restore = false, keepTabFocus = false) {
    const visit = visits[index];
    const {section, label} = locate(visit.page);
    selected.set(section.id, visit.page);
    setExpanded(false);
    for (const button of buttons) {
      if (button.dataset.view === section.id) button.setAttribute("aria-current","page");
      else button.removeAttribute("aria-current");
    }
    for (const group of tabs) {
      group.hidden = group.dataset.group !== section.id;
      if (group.hidden) continue;
      for (const tab of group.querySelectorAll("button")) {
        const active = tab.dataset.page === visit.page;
        tab.tabIndex = active ? 0 : -1;
        tab.setAttribute("aria-selected", String(active));
      }
    }
    if (heading.textContent !== section.title) {
      const span = document.createElement("span");
      span.textContent = section.title;
      heading.replaceChildren(span);
    }
    if (section.tabs.length > 1) {
      content.setAttribute("role", "tabpanel");
      content.setAttribute("aria-labelledby", "tab-" + visit.page);
    } else {
      content.removeAttribute("role");
      content.removeAttribute("aria-labelledby");
    }
    document.title = (section.title === label ? label : section.title + " · " + label) + " | 인스타그램 데이터 랩";
    back.hidden = !visit.fromDetail;
    if (visit.fromDetail) {
      back.title = "돌아가기 · " + locate(visits[index-1].page).label;
      back.setAttribute("aria-label", back.title);
    }
    const target = show(section.id, visit.page, visit.room);
    window.scrollTo(0, restore ? visit.y : 0);
    const origin = restore ? visit.focus?.deref() : undefined;
    if (origin?.isConnected && origin.getClientRects().length) {
      origin.focus({preventScroll:true});
      if (origin.getBoundingClientRect().top < get(".toolbar").getBoundingClientRect().bottom ||
          origin.getBoundingClientRect().bottom > innerHeight - 68) origin.scrollIntoView({block:"nearest"});
    } else if (!keepTabFocus) (target || heading).focus({preventScroll:true});
  }

  function open(page: Page, trigger?: HTMLElement, room?: number, keepTabFocus = false) {
    const current = visits[index];
    const samePage = current.page === page;
    if (!samePage || (trigger && room !== undefined)) {
      current.y = window.scrollY;
      current.focus = trigger ? new WeakRef(trigger) : undefined;
      visits.splice(index + 1, visits.length, {page, room, fromDetail:!!trigger && !samePage, y:0});
      index++;
      // Opening a field from a file preview replaces the preview in history.
      if (depth) {
        restoreLayers(0);
        history.replaceState({session, index}, "");
      } else history.pushState({session, index}, "");
      layers.length = 0;
    } else if (page === "dm") {
      if (room === undefined && current.room !== undefined && visits[index-1]?.page === "dm") {
        history.back();
        return;
      }
      current.room = room;
    }
    display(false, keepTabFocus);
  }
  for (const button of buttons) {
    button.onclick = () => open(selected.get(button.dataset.view as Section)!);
  }
  for (const group of tabs) {
    const items = [...group.querySelectorAll("button")];
    items.forEach((tab,i) => {
      tab.onclick = () => open(tab.dataset.page as Page, undefined, undefined, true);
      tab.onkeydown = event => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const next = event.key === "ArrowLeft" ? (i+items.length-1)%items.length :
          event.key === "ArrowRight" ? (i+1)%items.length :
          event.key === "Home" ? 0 : event.key === "End" ? items.length-1 : -1;
        if (next < 0) return;
        event.preventDefault();
        items[next].focus();
        items[next].click();
      };
    });
  }
  back.onclick = () => history.back();
  window.addEventListener("popstate", event => {
    const state = event.state;
    if (state?.session !== session || !visits[state.index]) return;
    if (state.index === index) {
      restoreLayers(state.depth ?? 0);
      return;
    }
    restoreLayers(0);
    layers.length = 0;
    visits[index].y = window.scrollY;
    index = state.index;
    display(true);
  }, {signal});
  display();
  return {
    open,
    close() {
      controller.abort();
      history.scrollRestoration = previousScrollMode;
      // Collapse the closed report so Back won't step through obsolete tabs.
      if (history.state?.session === session && index + depth) history.go(-(index + depth));
      history.replaceState(null, "");
      document.title = "인스타그램 데이터 랩";
    },
  };
}

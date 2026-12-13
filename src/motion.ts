// Only watch the small navigation groups. A report can contain thousands of
// messages, files and table cells, none of which need a selection observer.
export function trackSelection(root: HTMLElement) {
  const groups = root.querySelectorAll<HTMLElement>(
    ".rail nav, .segment, .analysis-tabs, .subnav, .record-tabs, .preview-head [role=group]",
  );
  function align(group: HTMLElement, animate = false) {
    const button = group.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!button || !button.offsetWidth) {
      group.removeAttribute("data-tracked");
      return;
    }
    const {offsetLeft, offsetTop, offsetWidth, offsetHeight} = button;
    group.style.setProperty("--tab-x", offsetLeft + "px");
    group.style.setProperty("--tab-y", offsetTop + "px");
    group.style.setProperty("--tab-width", offsetWidth + "px");
    group.style.setProperty("--tab-height", offsetHeight + "px");
    // Breakpoint changes can move a button to another row or edge of the
    // screen. Snap to its new position and glide only on actual selections.
    group.setAttribute("data-tracked", animate ? "move" : "");
  }
  const sizes = new ResizeObserver(entries => {
    for (const entry of entries) align(entry.target as HTMLElement);
  });
  const selections = new MutationObserver(records => {
    const changed = new Set<HTMLElement>();
    for (const record of records) {
      const button = record.target as HTMLButtonElement;
      if (button.getAttribute("aria-pressed") !== record.oldValue) changed.add(button.parentElement!);
    }
    for (const group of changed) align(group, true);
  });
  for (const group of groups) {
    sizes.observe(group);
    for (const button of group.querySelectorAll("button")) {
      selections.observe(button, {attributeFilter:["aria-pressed"], attributeOldValue:true});
    }
  }
  return () => { sizes.disconnect(); selections.disconnect(); };
}

// Animate each group of bars when it first comes into view. Rebind after a
// filter replaces chart markup so detached nodes never retain report data.
export function observeCharts(root: HTMLElement) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.replace("chart-pending", "chart-visible");
      observer.unobserve(entry.target);
    }
  });
  return {
    refresh() {
      observer.disconnect();
      for (const chart of root.querySelectorAll(".bars, .rank-bars, .brief-bars, .activity-ranks")) {
        if (chart.classList.contains("chart-visible")) continue;
        chart.classList.add("chart-pending");
        observer.observe(chart);
      }
    },
    close() { observer.disconnect(); },
  };
}

// Native dialogs keep keyboard focus and their backdrop until the exit ends.
export function showDialog(dialog: HTMLDialogElement) {
  dialog.oncancel = event => {
    event.preventDefault();
    closeDialog(dialog);
  };
  dialog.showModal();
}

export function closeDialog(dialog: HTMLDialogElement) {
  if (!dialog.open || dialog.hasAttribute("data-closing")) return;
  dialog.setAttribute("data-closing", "");
  function finish() {
    dialog.removeAttribute("data-closing");
    dialog.close();
  }
  const exit = dialog.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === "dialog-out");
  if (exit) exit.finished.then(finish, finish);
  else finish();
}

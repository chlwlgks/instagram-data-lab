const paths = {
  photo: "M3 5Q3 3 5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2ZM3 17l5-5 4 4 4-5 5 5M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0",
  play: "M7 4l13 8-13 8Z",
  sound: "M3 10v4m5-9v14m4-16v18m5-15v12m4-8v4",
  close: "M6 6l12 12M6 18 18 6",
  chart: "M4 20v-7m8 7V4m8 16V9",
  people: "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 3.5a4 4 0 0 1 0 7.5m1 3a6 6 0 0 1 5 6",
  chat: "M21 11a9 9 0 0 1-13 8l-6 2 2-6a9 9 0 1 1 17-4ZM8 10h8m-8 4h5",
  list: "M9 5h12M9 12h12M9 19h12M3 5h1m-1 7h1m-1 7h1",
  folder: "M3 19V5q0-1 1-1h6l2 3h8q1 0 1 1v11q0 1-1 1H4q-1 0-1-1ZM3 10h18",
  upload: "M12 16V3m-5 5 5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3",
  arrow: "M4 12h16m-6-6 6 6-6 6",
};
export function icon(name: keyof typeof paths) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

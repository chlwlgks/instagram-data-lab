import type {Bin} from "./model.ts";

export type Scale = "date" | "weekday" | "hour";
export function trendData(b: Bin, scale: Scale) {
  if (scale === "weekday") return Array.from("월화수목금토일", (label, i) => ({label, count:b.days[i]}));
  if (scale === "hour") return b.hours.map((count,i) => ({label:i+"시", count}));
  const days = Object.keys(b.dates).sort();
  if (!days.length) return [];
  const first = Date.parse(days[0]), last = Date.parse(days[days.length-1]);
  // Limit the plotted points, keeping zero days and counting every record.
  const day = 86400000;
  const span = (last-first)/day+1;
  const step = Math.ceil(span/60);
  const date = (offset:number) => new Date(first+offset*day).toISOString().slice(0,10);
  const points = Array.from({length:Math.ceil(span/step)}, (_,i) => {
    const start = date(i*step), end = date(Math.min(span-1,(i+1)*step-1));
    return {label:start===end ? start : start+" ~ "+end, count:0};
  });
  for (const d of days) points[Math.floor((Date.parse(d)-first)/day/step)].count += b.dates[d];
  return points;
}

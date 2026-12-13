import { ranking, type Bin, type Report } from "./model.ts";

export function concentration(b: Bin) {
  const counts = Object.values(b.dates).sort((a, b) => b - a);
  if (!counts.length) return null;
  const half = Math.floor(counts.length / 2);
  const topDays = Math.ceil(counts.length / 10);
  return {
    days: counts.length,
    median: (counts[half] + counts[Math.floor((counts.length - 1) / 2)]) / 2,
    topDays,
    topCount: counts.slice(0, topDays).reduce((sum, v) => sum + v, 0),
    dated: b.count - b.missing,
  };
}

export function comparePeriods(groups: Report["groups"], days=28, omitLast=false) {
  if (!Number.isSafeInteger(days) || days<1) return null;
  const keys = ranking(groups);
  const dates = keys.flatMap(k => Object.keys(groups[k].dates)).sort();
  if (!dates.length) return null;
  const end = Date.parse(dates[dates.length - 1]) - (omitLast?86400000:0);
  const dateBack = (days: number) => new Date(end - days * 86400000).toISOString().slice(0, 10);
  const finalDate = dateBack(0);
  const span = Math.round((end - Date.parse(dates[0])) / 86400000) + 1;
  const length = Math.min(days, Math.floor(span / 2));
  if (length<1) return null;
  const start = dateBack(2 * length - 1), middle = dateBack(length - 1);
  const rows = keys.map(key => {
    let prior = 0, recent = 0;
    for (const [date, count] of Object.entries(groups[key].dates)) {
      if (date > finalDate) continue;
      if (date >= middle) recent += count;
      else if (date >= start) prior += count;
    }
    const observed=Object.keys(groups[key].dates).sort();
    const first=observed[0], last=observed.at(-1)!;
    const spans=first<=start && last>=finalDate;
    return { key, prior, recent, change: recent - prior, first, last, spans };
  }).filter(row => row.prior || row.recent)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  return { length, start, priorEnd: dateBack(length), middle, end: finalDate, rows };
}

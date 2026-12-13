import type { Social } from "./model";

const norm = (s: string) => s.trim().normalize().toLowerCase();
export function messageDirection(sender: string, owners: ReadonlySet<string>) {
  const name = norm(sender);
  if (!name || !owners.size) return "unknown";
  return owners.has(name) ? "sent" : "received";
}
const dayMs = 86400000;
const localDay = (time: number) => Math.floor((time + 32400000) / dayMs);
export const dayLabel = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);
// All room links, rankings and period comparisons share this one index order.
export function orderConversations(s:Social) {
  for (const c of s.conversations) c.messages.sort((a,b) => (b.time || 0) - (a.time || 0));
  s.conversations.sort((a,b) => (b.messages[0]?.time || 0) - (a.messages[0]?.time || 0));
}
export function dmStats(s: Social, period = 0) {
  const self = new Set(s.ownerNames);
  let end = -Infinity;
  for (const c of s.conversations)
    for (const m of c.messages)
      if (Number.isFinite(m.time)) end = Math.max(end, localDay(m.time));
  const start = end - period + 1;
  const rows = s.conversations.map((c, index) => {
    const identities = new Map<string, string>();
    for (const name of c.members) if (name.trim()) identities.set(norm(name), name);
    const dates = new Map<number, number>();
    let sent = 0, received = 0, unknown = 0;
    for (const m of c.messages) {
      const sender = norm(m.sender);
      if (sender) identities.set(sender, m.sender);
      const day = localDay(m.time);
      if (period && !(day >= start && day <= end)) continue;
      const kind = messageDirection(sender, self);
      const direction = kind === "sent" ? 1 : kind === "received" ? 2 : 0;
      if (direction === 1) sent++;
      else if (direction === 2) received++;
      else unknown++;
      if (Number.isFinite(day)) dates.set(day, (dates.get(day) || 0) | direction);
    }
    const others = [...identities].filter(([k]) => !self.has(k));
    const ownPresent = [...identities.keys()].some(k => self.has(k));
    const kind:"direct"|"group"|"unknown" = others.length >= 3 || (ownPresent && others.length >= 2) ? "group"
      : ownPresent && others.length === 1 ? "direct" : "unknown";
    const name = (kind === "direct" ? others[0][1] : c.title) || c.members.join(", ") || "이름 없는 대화방";
    const days = [...dates.keys()].sort((a,b) => a-b);
    let streak = 0, longest = 0;
    days.forEach((day,i) => {
      streak = day === days[i-1] + 1 ? streak + 1 : 1;
      longest = Math.max(longest, streak);
    });
    return { index, name, kind, total: sent + received + unknown, sent, received, unknown,
      active: days.length, mutual: [...dates.values()].filter(b => b === 3).length,
      longest, last: days.at(-1) };
  }).filter(r => r.total);
  return { rows, start, end };
}
export type DMRow = ReturnType<typeof dmStats>["rows"][number];

import type { FileDetails } from "./insights/media.ts";
import type { Details } from "./insights/index.ts";
import { interaction, type Interaction } from "./interactions.ts";
import { activities, category } from "./catalog.ts";
export type Bin = {
  count: number;
  missing: number;
  months: Record<string, number>;
  days: number[];
  hours: number[];
  dates: Record<string, number>;
  first: number;
  last: number;
};
export type Item = {
  detail?: FileDetails;
  recordTime?: number;
  path: string;
  size: number;
  type: string;
  status: string;
  count: number;
};
type Follow = { name: string; time: number };
export type Conversation = { path?:string; memberAccounts?: {name:string; username:string}[]; title: string; members: string[]; messages: { sender: string; time: number; body: string; attachments?: string[] }[] };
export type Social = { interactions?: Interaction[]; ownerNames: string[]; followers?: Follow[]; following?: Follow[]; conversations: Conversation[] };
export type Report = { details: Details; social: Social; groups: Record<string, Bin>; files: Item[] };
export const bin = (): Bin => ({
  count: 0,
  missing: 0,
  months: {},
  days: Array(7).fill(0),
  dates: {},
  hours: Array(24).fill(0),
  first: Infinity,
  last: -Infinity,
});
export function add(b: Bin, time: number) {
  b.count++;
  const date = new Date(time + 32400000);
  if (!Number.isFinite(time) || time <= 0 || isNaN(date.getTime())) {
    b.missing++;
    return;
  }
  const day = date.toISOString().slice(0, 10);
  b.dates[day] = (b.dates[day] || 0) + 1;
  const month = day.slice(0, 7);
  b.months[month] = (b.months[month] || 0) + 1;
  b.days[(date.getUTCDay() + 6) % 7]++;
  b.hours[date.getUTCHours()]++;
  b.first = Math.min(b.first, time);
  b.last = Math.max(b.last, time);
}
export function merge(a: Bin, b: Bin) {
  a.count += b.count;
  a.missing += b.missing;
  for (const [k, v] of Object.entries(b.months))
    a.months[k] = (a.months[k] || 0) + v;
  for (const [day, count] of Object.entries(b.dates))
    a.dates[day] = (a.dates[day] || 0) + count;
  b.days.forEach((v, i) => (a.days[i] += v));
  b.hours.forEach((v, i) => (a.hours[i] += v));
  a.first = Math.min(a.first, b.first);
  a.last = Math.max(a.last, b.last);
}
export const ranking = (g: Report["groups"]) =>
  Object.keys(g)
    .filter((k) => (Object.hasOwn(activities, k) || k === "received") && g[k].count)
    .sort((a, b) => g[b].count - g[a].count);
export const ownActivities = (g: Report["groups"]) => ranking(g).filter(k => k !== "received");
type Row = Record<string, any>;
const obj = (v: unknown): v is Row =>
  !!v && typeof v === "object" && !Array.isArray(v);
export function timestamp(r: Row) {
  const values = [
    r.timestamp_ms ? Number(r.timestamp_ms) / 1000 : 0,
    r.timestamp,
    r.creation_timestamp,
    r.string_map_data?.Time?.timestamp,
    r.string_map_data?.["시간"]?.timestamp,
    r.string_list_data?.[0]?.timestamp,
    ...Object.values(r.string_map_data || {}).map((v: any) => v?.timestamp),
    r.media?.[0]?.creation_timestamp,
  ];
  const t = values.find((v) => Number.isFinite(Number(v)) && Number(v) > 0);
  const ms = Number(t) * 1000;
  return Number.isFinite(new Date(ms+32400000).getTime()) ? ms : NaN;
}
export function decoded(v: unknown) {
  if (typeof v !== "string") return "";
  let s = v;
  if (/[^\x00-\x7F]/.test(s) && !/[^\x00-\xff]/.test(s)) {
    try {
      s = new TextDecoder("utf-8", { fatal: true }).decode(
        Uint8Array.from(s, (c) => c.charCodeAt(0)),
      );
    } catch {}
  }
  return s;
}
function display(v: unknown) {
  return decoded(v).trim().normalize().toLowerCase();
}
export function collectProfile(d: any, aliases: Set<string>) {
  const visit = (x: any) => {
    if (!obj(x)) return;
    for (const [k, v] of Object.entries(x)) {
      if (/^(username|name|full name|사용자 이름|이름)$/i.test(display(k))) {
        const n = display(v?.value ?? v);
        if (n) aliases.add(n);
      }
    }
    if (
      /^(username|name|full name|사용자 이름|이름)$/i.test(display(x.label))
    ) {
      const n = display(x.value);
      if (n) aliases.add(n);
    }
    for (const v of Object.values(x)) {
      if (Array.isArray(v)) v.forEach(visit);
      else if (obj(v)) visit(v);
    }
  };
  if (Array.isArray(d)) d.forEach(visit);
  else visit(d);
}
function messageBody(m: Row) {
  const parts = [decoded(m.content)];
  for (const [key, name] of Object.entries({ photos: "사진", videos: "동영상", audio_files: "음성", files: "파일", gifs: "GIF" })) {
    if (Array.isArray(m[key]) && m[key].length) parts.push(`[${name} ${m[key].length}개]`);
  }
  if (m.share) parts.push(["[공유]", decoded(m.share.share_text), decoded(m.share.link)].filter(Boolean).join(" "));
  if (typeof m.call_duration === "number") parts.push(`[통화 ${m.call_duration}초]`);
  for (const r of Array.isArray(m.reactions) ? m.reactions : []) {
    if (!obj(r)) continue;
    const time = timestamp(r);
    const when = Number.isFinite(time) ? new Date(time + 32400000).toISOString().slice(0, 19).replace("T", " ") : "";
    parts.push(["[반응]", decoded(r.actor), decoded(r.reaction) || decoded(r.sticker_reaction) || (r.sticker_reaction ? "스티커" : "종류 미상"), when].filter(Boolean).join(" "));
  }
  return parts.filter(Boolean).join("\n") || "[본문 없음]";
}
export class Analyzer {
  mediaTimes = new Map<string, number>();
  private rememberTime(uri: unknown, time: number) {
    if (typeof uri === "string" && uri && time > (this.mediaTimes.get(uri) || 0)
        && Number.isFinite(new Date(time + 32400000).getTime())) this.mediaTimes.set(uri,time);
  }
  social: Social = { ownerNames: [], conversations: [] };
  conversations = new Map<string, Conversation>();
  groups: Report["groups"] = Object.create(null);
  aliases = new Set<string>();
  senders = new Map<string, Bin>();
  threads = new Map<string, Set<string>>();
  group(k: string) {
    return (this.groups[k] ??= bin());
  }
  json(path: string, d: any): number | null {
    if (
      /(?:^|\/)personal_information\/personal_information\.(json)$/i.test(path)
    )
      collectProfile(d, this.aliases);
    if (obj(d) && Array.isArray(d.messages)) {
      const thread = path.split("/").slice(0,-1).join("/");
      if (!this.threads.has(thread))
        this.threads.set(
          thread,
          new Set(
            (d.participants || [])
              .map((v: Row) => display(v?.name))
              .filter(Boolean),
          ),
        );
      let conversation = this.conversations.get(thread);
      if (!conversation) {
        conversation = { path:thread, title: "", members: [], messages: [] };
        this.conversations.set(thread, conversation);
        this.social.conversations.push(conversation);
      }
      conversation.title ||= decoded(d.title);
      for (const p of d.participants || []) {
        if (!p?.username || !p.name) continue;
        const identity = {name: decoded(p.name), username: decoded(p.username)};
        const entries = conversation.memberAccounts ??= [];
        if (!entries.some(v => v.name === identity.name && v.username === identity.username)) entries.push(identity);
      }
      conversation.members = [...new Set([...conversation.members, ...(d.participants || []).map((p: Row) => decoded(p?.name)).filter(Boolean)])];
      for (const m of d.messages) {
        const attachments = ["photos", "videos", "audio_files", "files", "gifs"].flatMap(k =>
          Array.isArray(m?.[k]) ? m[k].map((a: Row) => a?.uri).filter((u: unknown) => typeof u === "string" && u) : []);
        for (const uri of attachments) this.rememberTime(uri, timestamp(m || {}));
        conversation.messages.push({ ...(attachments.length ? {attachments} : {}), sender: decoded(m?.sender_name), time: timestamp(m || {}), body: messageBody(m || {}) });
        const n = display(m?.sender_name);
        if (!this.senders.has(n)) this.senders.set(n, bin());
        add(this.senders.get(n)!, timestamp(m || {}));
      }
      return d.messages.length;
    }
    const key = category(path);
    let rows: any[];
    const listFields = [
      "advertisers_using_your_activity_or_information",
      "other_categories_used_to_reach_you",
      "recently_viewed_items",
    ];
    if (
      listFields.includes(key) &&
      obj(d) &&
      Array.isArray(d.label_values) &&
      d.label_values.some((v: Row) => Array.isArray(v.vec))
    ) {
      rows = d.label_values.flatMap((v: Row) =>
        Array.isArray(v.vec) ? v.vec : [],
      );
    } else if (Array.isArray(d)) rows = d;
    else if (!obj(d)) return null;
    else if (
      [
        "timestamp",
        "media",
        "label_values",
        "string_list_data",
        "string_map_data",
        "creation_timestamp",
      ].some((k) => k in d)
    )
      rows = [d];
    else {
      const lists = Object.values(d).filter(Array.isArray);
      if (!lists.length) return null;
      rows = lists.flat();
    }
    if (key === "likes" || key === "comments") {
      const events = this.social.interactions ??= [];
      for (const row of rows) events.push(interaction(path, row || {}, decoded));
    }
    if (key === "followers" || key === "following") {
      const list = this.social[key] ??= [];
      for (const r of rows) {
        const entry = r?.string_list_data?.[0];
        const handle = decoded(entry?.value || r?.title || entry?.href?.match(/instagram\.com\/(?:_u\/)?([\w.]+)\/?$/i)?.[1]).trim();
        if (handle) list.push({ name: handle, time: timestamp(r) });
      }
    }
    for (const r of rows) {
      const time = obj(r) ? timestamp(r) : NaN;
      add(this.group(key), time);
      if (!obj(r)) continue;
      this.rememberTime(r.uri, time);
      if (Array.isArray(r.media)) for (const child of r.media) {
        if (obj(child)) this.rememberTime(child.uri, timestamp(child) || Number(r.creation_timestamp)*1000);
      }
    }
    return rows.length;
  }
  finish() {
    const lists = [...this.threads.values()].filter((s) => s.size);
    // Identify a unique common participant across independent conversations.
    const common =
      lists.length >= 2
        ? [...lists[0]].filter((n) => lists.every((s) => s.has(n)))
        : [];
    if (common.length === 1) this.aliases.add(common[0]);
    const identified =
      [...this.aliases].some((n) => this.senders.has(n)) ||
      lists.some((s) => [...s].some((n) => this.aliases.has(n)));
    this.social.ownerNames = identified ? [...this.aliases] : [];
    for (const [n, b] of this.senders)
      merge(
        this.group(
          !n || !identified
            ? "unknownDM"
            : this.aliases.has(n)
              ? "sent"
              : "received",
        ),
        b,
      );
  }
}

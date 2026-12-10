import type { Social } from "./model.ts";

export const kinds = {
  storyLike: "스토리 좋아요", postLike: "게시물 좋아요", commentLike: "댓글 좋아요",
  reelComment: "릴스 댓글", postComment: "게시물 댓글",
};
export type Kind = keyof typeof kinds;
export type Interaction = { account: string; kind: Kind };
type Field = { label?: string; title?: string; value?: string; href?: string; dict?: Field[] };
type RecordRow = { title?: string; label_values?: Field[]; string_map_data?: Record<string, Field>; string_list_data?: Field[] };

function handle(value?: string) {
  return typeof value === "string" && /^@?[a-z0-9._]{1,30}$/i.test(value.trim())
    ? value.trim().replace(/^@/, "").toLowerCase() : "";
}
export function interaction(path: string, r: RecordRow, decode: (v: unknown) => string): Interaction {
  const file = path.split("/").pop()!.toLowerCase();
  const fields = Array.isArray(r.label_values) ? r.label_values : [];
  const kind: Kind = file.startsWith("story_likes") ? "storyLike"
    : file.startsWith("liked_comments") ? "commentLike"
    : /reels_comments|comments_reels/.test(file) ? "reelComment"
    : /comment/.test(file) ? "postComment" : "postLike";
  const owner = Object.entries(r.string_map_data || {}).find(([k]) =>
    /^(media owner|미디어 소유자|게시물 소유자)$/i.test(decode(k)))?.[1]?.value;
  let account = handle(owner);
  if (kind === "storyLike") {
    const url = fields.find(f => f?.label === "URL");
    const match = (url?.href || url?.value || r.string_list_data?.[0]?.href || "").match(/^https?:\/\/(?:www\.)?instagram\.com\/stories\/([\w.]+)\/(?:\d+)(?:[/?#]|$)/i);
    const ownerField = fields.find(f => /^(owner|소유자)$/i.test(decode(f?.title)));
    const nested = (ownerField?.dict || []).flatMap(f => f.dict || [f]).find(f => /^(username|사용자 이름)$/i.test(decode(f.label)));
    account ||= handle(nested?.value) || handle(match?.[1]) || handle(r.title);
  } else if (kind === "postLike" || kind === "commentLike") account ||= handle(r.title);
  return { kind, account };
}

export function accountStats(s: Social) {
  const rows = new Map<string, {account:string; follower:boolean; following:boolean; counts: Record<Kind, number>; likes:number; comments:number}>();
  function get(account:string) {
    const key = account.toLowerCase();
    let row = rows.get(key);
    if (!row) {
      row = {account:key, follower:false, following:false, counts:{storyLike:0,postLike:0,commentLike:0,reelComment:0,postComment:0}, likes:0,comments:0};
      rows.set(key,row);
    }
    return row;
  }
  for (const f of s.followers || []) get(f.name).follower = true;
  for (const f of s.following || []) get(f.name).following = true;
  let missingLikes = 0, missingComments = 0;
  for (const e of s.interactions || []) {
    const like = e.kind.endsWith("Like");
    if (!e.account) {
      if (like) missingLikes++; else missingComments++;
      continue;
    }
    const row = get(e.account);
    row.counts[e.kind]++;
    if (like) row.likes++; else row.comments++;
  }
  return {rows:[...rows.values()], missingLikes, missingComments};
}

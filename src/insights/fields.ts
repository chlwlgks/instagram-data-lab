import { category, label } from "../catalog.ts";
import { decoded } from "../model.ts";

export type Scalar = string | number | boolean | null;
export type Json = Scalar | Json[] | { [key: string]: Json };
export type Origin = [file: number, record: number];
export type Column = {
  name: string;
  path: string;
  key: string;
  values: Scalar[];
  rows: Uint32Array;
  empty?: "[]" | "{}";
};
export type Source = {
  file: number;
  key: string;
  kind: string;
  name: string;
  records: number;
  expected: number;
  containers: number;
  columns: Column[];
};

// The second parse argument available in modern browsers preserves long identifiers.
export function parseExport(raw: string): Json {
  return JSON.parse(raw.replace(/^\uFEFF/, ""), function(_key, value, context?: {source?:string}) {
    if (typeof value === "number" && !Number.isSafeInteger(value) && context?.source &&
        /^-?\d+$/.test(context.source)) return context.source;
    return value;
  });
}

export const isObject = (v: unknown): v is Record<string, Json> =>
  v !== null && typeof v === "object" && !Array.isArray(v);

function wrapper(data: Json) {
  if (!isObject(data)) return "";
  const keys = Object.keys(data);
  return keys.length === 1 && Array.isArray(data[keys[0]]) &&
    !["media","label_values","string_list_data","messages"].includes(keys[0]) ? keys[0] : "";
}

// One indexing convention shared by the analysis and original-record viewer.
export function records(data: Json): Json[] {
  if (Array.isArray(data)) return data;
  if (isObject(data)) {
    if (Array.isArray(data.messages)) {
      const { messages, ...metadata } = data;
      return [metadata, ...messages];
    }
    const key = wrapper(data);
    if (key) return data[key] as Json[];
  }
  return [data];
}

const specific: Record<string,string> = {
  message:"DM 대화", story_likes:"스토리 좋아요", liked_posts:"게시물 좋아요", post_likes:"게시물 좋아요",
  liked_comments:"댓글 좋아요", post_comments:"게시물 댓글", reels_comments:"릴스 댓글",
  comments_posts:"게시물 댓글", comments_reels:"릴스 댓글", profile_searches:"프로필 검색",
  recent_searches:"최근 검색", word_or_phrase_searches:"단어·문구 검색", tag_searches:"태그 검색",
};
function identify(path: string, dm: boolean) {
  const key = dm ? "message" : category(path);
  const stem = path.split("/").at(-1)!.toLowerCase().replace(/(_\d+)?\.json$/, "");
  const kind = ["likes","search","comments"].includes(key) ? stem : key;
  const name = Object.hasOwn(specific,kind) ? specific[kind] : label(key);
  return {key,kind,name};
}

// Count leaves independently of the column traversal, including false, 0, "" and null.
// Empty collections have their own denominator and are never fabricated as scalar values.
function countLeaves(data: Json) {
  let expected = 0, containers = 0;
  function count(v: Json) {
    if (Array.isArray(v)) {
      if (!v.length) containers++;
      for (const item of v) count(item);
    } else if (isObject(v)) {
      const children = Object.values(v);
      if (!children.length) containers++;
      for (const item of children) count(item);
    } else expected++;
  }
  count(data);
  return {expected, containers};
}

const names: Record<string,string> = {
  messages:"메시지", participants:"참여자", sender_name:"발신자", timestamp_ms:"발송 시각",
  content:"본문", reactions:"반응", reaction:"이모지", actor:"반응자", sticker_reaction:"스티커",
  title:"제목", uri:"파일 경로", creation_timestamp:"생성 시각", name:"이름", timestamp:"기록 시각",
  timestamp_value:"시각", value:"값", href:"링크", label:"항목명", description:"설명",
  is_still_participant:"참여 중", is_pending:"요청 대기", thread_path:"대화 경로", call_duration:"통화 시간(초)",
  share:"공유", share_text:"공유 문구", link:"주소", original_content_owner:"원작자", image:"대표 사진",
  photos:"사진", videos:"영상", audio_files:"음성", gifs:"GIF", files:"파일", media:"미디어",
  camera_position:"카메라 방향", source_type:"촬영 출처", lens_model:"렌즈", focal_length:"초점 거리",
  device_id:"기기 ID", date_time_original:"촬영 시각", software:"소프트웨어", iso:"ISO",
  aperture:"조리개", shutter_speed:"셔터 속도", has_camera_metadata:"카메라 정보 포함",
  "IP Address":"IP 주소", "Language Code":"언어", "Cookie Name":"쿠키 이름", "User Agent":"사용자 에이전트",
  "Contact Information":"연락처", "First Name":"이름", "Last Name":"성", "Imported Time":"가져온 시각",
  "Media Owner":"미디어 소유자", Search:"검색어", Time:"시각", Comment:"댓글", Username:"사용자 이름",
  "Previous value":"이전 값", "New value":"새 값", "Change date":"변경일", Changed:"바뀐 항목",
};
const plumbing = /^(string_map_data|string_list_data|label_values|media_map_data|dict|vec|exif_data|media_metadata|camera_metadata)$/;
const friendly = (key:string) => Object.hasOwn(names,key) ? names[key] : key.replaceAll("_"," ");
const escapePath = (s:string) => s.replaceAll("~","~0").replaceAll("/","~1").replaceAll("[","~2").replaceAll("]","~3");

export function indexFields(file: number, path: string, data: Json, items: Json[]): Source {
  const dm = isObject(data) && Array.isArray(data.messages);
  const {key,kind,name} = identify(path,dm);
  const outer = wrapper(data);
  const columns = new Map<string,Omit<Column,"rows"> & {rows:number[]}>();
  function save(v: Scalar, row:number, address:string, parts:string[], field:string, empty?:Column["empty"]) {
    const id = (empty || "v") + address;
    let entry = columns.get(id);
    if (!entry) {
      const heading = parts.join(" › ") || friendly(field) || "최상위 값";
      entry = {path:address || "/", name:heading + (empty ? " · 빈 "+(empty==="[]"?"목록":"객체") : ""),
        key:field, values:[], rows:[], empty};
      columns.set(id,entry);
    }
    entry.values.push(v);
    entry.rows.push(row);
  }
  function visit(v: Json, row:number, address:string, parts:string[], field:string) {
    if (Array.isArray(v)) {
      if (!v.length) save(null,row,address,parts,field,"[]");
      v.forEach((child,i) => visit(child, (address === "" || (outer && address === "/"+escapePath(decoded(outer)))) ? i :
        dm && address === "/messages" ? i+1 : row, address+"[]", parts, field));
    } else if (isObject(v)) {
      const keys = Object.keys(v);
      if (!keys.length) save(null,row,address,parts,field,"{}");
      // Meta exports reuse 'value' in nested dict/vec arrays. Keep the corresponding
      // label in the column identity, including repeated labels at different depths.
      const context = decoded(v.label) || (Array.isArray(v.dict) ? decoded(v.title) : "");
      const parent = context ? address+"["+escapePath(context)+"]" : address;
      const trail = context ? [...parts,context] : parts;
      for (const rawKey of keys) {
        const child = decoded(rawKey);
        const next = plumbing.test(child) || (outer && !address && rawKey === outer) ? trail : [...trail,friendly(child)];
        visit(v[rawKey],row,parent+"/"+escapePath(child),next,child);
      }
    } else save(typeof v==="string" ? decoded(v) : v,row,address,parts,field);
  }
  visit(data,0,"",[],"");
  return {file,key,kind,name,records:items.length,...countLeaves(data),
    columns:Array.from(columns.values(), c => ({...c,rows:Uint32Array.from(c.rows)}))};
}

export function coverage(source:Source) {
  let values = 0, empty = 0;
  for (const col of source.columns) {
    if (col.empty) empty += col.values.length;
    else values += col.values.length;
  }
  return {values,empty,complete:values === source.expected && empty === source.containers};
}

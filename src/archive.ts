import { parseExport } from "./insights/fields.ts";
import { generate, readData } from "./insights/index.ts";
import { inspectFile } from "./insights/media.ts";
import type { Data } from "./insights/core.ts";
import { ZipReader, BlobReader, TextWriter, Uint8ArrayWriter, configure } from "@zip.js/zip.js";
import { Parser } from "htmlparser2";
import { Analyzer, add, type Report, type Item } from "./model.ts";
import { category } from "./catalog.ts";
configure({ useWebWorkers: false });
const formats: Record<string, string[]> = {
  사진: [
    "jpg",
    "jpeg",
    "png",
    "gif",
    "heic",
    "heif",
    "avif",
    "webp",
    "bmp",
    "tif",
    "tiff",
    "svg",
  ],
  영상: ["mp4", "m4v", "mov", "webm", "avi", "mkv"],
  음성: ["aac", "m4a", "ogg", "mp3", "wav", "flac"],
  문서: [
    "pdf",
    "xlsx",
    "xls",
    "doc",
    "docx",
    "ppt",
    "pptx",
    "hwpx",
    "hwp",
    "txt",
    "csv",
    "rtf",
    "odt",
  ],
};
function html(text: string, path: string, a: Analyzer) {
  let depth = 0,
    start = -1,
    footer = -1,
    date = "",
    count = 0;
  const key = category(path) === "message" ? "unknownDM" : category(path);
  const p = new Parser({
    onopentag(_, attrs) {
      depth++;
      const css = (attrs.class || "").split(/\s+/);
      if (
        start < 0 &&
        (css.includes("_a6-g") ||
          (css.includes("pam") && css.includes("_2ph_")))
      ) {
        start = depth;
        date = "";
      }
      if (start >= 0 && (css.includes("_a6-o") || attrs.datetime)) {
        footer = depth;
        date = attrs.datetime || "";
      }
    },
    ontext(t) {
      if (footer !== -1) date += t;
    },
    onclosetag() {
      if (footer === depth) footer = -1;
      if (start === depth) {
        // Only convert dates with an explicit offset; an ambiguous export locale stays undated.
        const time = /(?:Z|[+-]\d\d:?\d\d|UTC|GMT)\s*$/i.test(date.trim())
          ? Date.parse(date)
          : NaN;
        add(a.group(key), time);
        count++;
        start = -1;
      }
      depth--;
    },
  });
  p.end(text);
  return count || null;
}
export async function analyze(
  blob: Blob,
  progress: (done: number, total: number) => void = () => {},
): Promise<Report> {
  const reader = new ZipReader(new BlobReader(blob));
  const data:Data[]=[];
  const a = new Analyzer(),
    files: Item[] = [];
  try {
    const entries = (await reader.getEntries()).filter((e) => !e.directory);
    progress(0, entries.length);
    for (const e of entries) {
      const path = e.filename,
        ext = path
          .split("/")
          .pop()!
          .match(/\.([a-z0-9]+)$/i)?.[1]
          .toLowerCase();
      const structured = ext === "json" || ext === "html" || ext === "htm";
      const row: Item = {
        path,
        size: e.uncompressedSize,
        type: structured
          ? "기록"
          : Object.keys(formats).find((k) => formats[k].includes(ext || "")) ||
            "기타",
        status: "목록 집계",
        count: 0,
      };
      try {
        if (e.encrypted) row.status = "암호화됨";
        else if (structured) {
          const raw = await e.getData(new TextWriter(), {
            checkSignature: true,
          });
          let n:number|null;
          if (ext==="json") {
            const value=parseExport(raw);
            const detail=readData(files.length,path,value);
            data.push(detail);
            n=a.json(path,value);
          } else n=html(raw,path,a);
          row.status = n === null ? "미지원 구조" : "기록 분석";
          row.count = n ?? 0;
        } else {
          const bytes = await e.getData(new Uint8ArrayWriter(), {checkSignature:true});
          const {info,type}=await inspectFile(bytes as Uint8Array<ArrayBuffer>,ext||"",row.type);
          row.type=type;
          row.detail=info;
          row.status=info.note ? "일부 분석" : "첨부 분석";
        }
      } catch {
        row.status = "읽기 오류";
      }
      files.push(row);
      progress(files.length, entries.length);
    }
    a.finish();
    for (const file of files) {
      const time = a.mediaTimes.get(file.path);
      if (time) file.recordTime = time;
    }
    const details=generate(data,files,a.social);
    return { groups: a.groups, files, social: a.social, details };
  } finally {
    await reader.close();
  }
}

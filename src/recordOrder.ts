import type { Item } from "./model";

export function byTime(a: number | undefined, b: number | undefined, oldest: boolean) {
  const validA = Number.isFinite(a) && a! > 0;
  const validB = Number.isFinite(b) && b! > 0;
  if (validA && validB) return oldest ? a! - b! : b! - a!;
  return Number(validB) - Number(validA);
}

const names = new Intl.Collator("ko", {numeric:true, sensitivity:"base"});
export function orderFiles(files: Item[], sort: string) {
  if (sort === "zip") return files;
  const result = files.slice();
  if (sort === "name") return result.sort((a,b) =>
    names.compare(a.path.split("/").pop()!, b.path.split("/").pop()!));
  if (sort === "size") return result.sort((a,b) => b.size-a.size);
  return result.sort((a,b) => byTime(a.recordTime,b.recordTime,sort === "oldest"));
}

import test from "node:test";
import assert from "node:assert/strict";
import { reportMenu, workspace } from "../src/navigation.ts";

test("다섯 메뉴에서 각 탭을 중복 없이 한 번씩 제공한다", () => {
  const menu = reportMenu(new Set(["기록","사진","영상","음성","기타"]));
  assert.deepEqual(menu.map(s=>s.id), ["overview","analysis","deep","social","archive"]);
  const tabs = menu.flatMap(s=>s.tabs.map(([id])=>id));
  assert.equal(new Set(tabs).size,17);
  assert.equal(tabs.length,17);
  const html = workspace(menu,true,"기간");
  assert.equal(html.match(/data-view=/g)?.length,5);
  assert.equal(html.match(/role="tablist"/g)?.length,4);
  assert.match(html,/예시 데이터/);
});

test("보관함은 있는 자료만 표시하고 전체 파일을 유지한다", () => {
  const archive = (kinds:string[]) => reportMenu(new Set(kinds)).at(-1)!.tabs.map(([id])=>id);
  assert.deepEqual(archive([]),["files"]);
  assert.deepEqual(archive(["사진","기록","사진"]),["기록","사진","files"]);
  assert.doesNotMatch(workspace(reportMenu(new Set()),false,"기간"),/예시 데이터/);
});

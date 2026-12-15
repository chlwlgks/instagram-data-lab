import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { analyze } from "../src/archive.ts";
import { audit } from "../src/insights/distribution.ts";
import { comparePeriods } from "../src/patterns.ts";

test("페이지용 예시에서 대화·스토리·기간 비교와 모든 내부 첨부가 연결된다", async () => {
  const bytes = await readFile(new URL("../public/example.zip", import.meta.url));
  assert.ok(bytes.length < 10_000_000, "배포용 경량 ZIP인지 확인하세요.");
  const report = await analyze(new Blob([bytes]));
  const { complete, bad, failures, kinds } = audit(report);
  assert.equal(complete, true);
  assert.deepEqual(bad, []);
  assert.deepEqual(failures, []);
  assert.ok(kinds >= 80);
  assert.ok(report.files.some(f => f.path === "네시반_실습_안내.txt"));
  assert.ok(report.social.conversations.length >= 200);
  const { sent, received, stories, story_insights } = report.groups;
  assert.ok(sent.count + received.count >= 125_000);
  assert.ok(stories.count >= 100);
  assert.equal(story_insights.count, stories.count);
  for (const days of [7, 14, 28, 90]) assert.ok(comparePeriods(report.groups, days));

  const club = report.social.conversations.find(c => c.title === "네시반 사진전 준비방");
  assert.ok(club);
  const attachments = club.messages.flatMap(m => m.attachments ?? []);
  for (const ext of [".xlsx", ".hwpx", ".pdf"]) assert.ok(attachments.some(p => p.endsWith(ext)));
  const media = report.details.topics.find(t => t.id === "media");
  const refs = media?.tables.find(t => t.title === "첨부 경로와 원본 대조");
  assert.ok(refs && refs.rows.length > 300);
  assert.ok(refs.rows.every(row => row.media !== undefined || row.cells[0] === "외부 주소"));
  for (const type of ["사진", "영상", "음성", "문서"]) assert.ok(report.files.some(f => f.type === type));
});

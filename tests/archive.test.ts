import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { BlobWriter, ZipWriter, TextReader } from "@zip.js/zip.js";
import { analyze } from "../src/archive.ts";
import { ranking } from "../src/model.ts";

test("가상 ZIP의 공동 1위, 분할 기록, DM 방향, KST 자정과 날짜 누락", async () => {
  const r = await analyze(
    new Blob([
      await readFile(new URL("../public/example.zip", import.meta.url)),
    ]),
  );
  assert.equal(r.files.length, 18);
  assert.ok(r.files.every((f) => f.status !== "읽기 오류"));
  assert.deepEqual(ranking(r.groups).slice(0, 2).sort(), [
    "posts_viewed",
    "stories_viewed",
  ]);
  assert.equal(r.groups.posts_viewed.count, 8);
  assert.deepEqual(r.groups.posts_viewed.months, {
    "2026-01": 1,
    "2026-02": 7,
  });
  assert.equal(r.groups.posts.count, 2);
  assert.equal(r.groups.posts.missing, 1);
  assert.equal(r.groups.posts.days[6], 1);
  assert.equal(r.groups.posts.hours[0], 1);
  assert.equal(r.social.followers?.[0].name, "demo_friend");
  assert.equal(r.social.following?.[0].name, "demo_friend");
  assert.equal(r.social.conversations.length, 3);
  assert.deepEqual(r.social.conversations[0].messages.map(m => m.body).sort(), ["그래프 같이 볼래?", "좋아! 같이 보자."].sort());
  assert.equal(r.groups.sent.count, 3);
  assert.equal(r.groups.received.count, 5);
  assert.equal(r.groups.ads_viewed.count, 12);
  assert.equal(r.groups.search, undefined);
});
test("오류 격리, 모르는 구조, HTML, 방향 미확인 DM", async () => {
  const writer = new ZipWriter(new BlobWriter());
  for (const [name, raw] of Object.entries({
    "broken.json": "{",
    "unknown.json": '{"unknown":true}',
    "messages/inbox/demo/message_1.json": JSON.stringify({
      messages: [{ sender_name: "a" }],
    }),
    "likes/liked_posts.html":
      '<div class="_a6-g"><div class="_a6-o">2026-02-01T00:00:00Z</div></div>',
  }))
    await writer.add(name, new TextReader(raw));
  const r = await analyze(await writer.close());
  assert.equal(r.files[0].status, "읽기 오류");
  assert.equal(r.files[1].status, "미지원 구조");
  assert.equal(r.groups.unknownDM.count, 1);
  assert.equal(r.groups.likes.hours[9], 1);
});

import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { BlobWriter, ZipWriter, TextReader } from "@zip.js/zip.js";
import { analyze } from "../src/archive.ts";
import { ranking } from "../src/model.ts";

test("가상 ZIP의 공동 1위, 분할 기록, DM 방향, KST 자정과 날짜 누락", async () => {
  const updates: number[][] = [];
  const r = await analyze(
    new Blob([
      await readFile(new URL("../public/example.zip", import.meta.url)),
    ]),
    (done, total) => updates.push([done, total]),
  );
  assert.equal(r.files.length, 30);
  assert.deepEqual(updates, Array.from({ length: 31 }, (_, i) => [i, 30]));
  const photos = r.files.filter(f => f.type === "사진");
  assert.equal(photos.length, 12);
  const attachments = r.social.conversations.flatMap(c => c.messages.flatMap(m => m.attachments || []));
  assert.equal(attachments.length, 4);
  assert.ok(attachments.every(path => photos.some(f => f.path === path)));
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

test("스토리 인사이트는 게시 순위에서 분리하고 DM 반응과 첨부를 보존한다", async () => {
  const writer = new ZipWriter(new BlobWriter());
  const inputs = {
    "your_instagram_activity/media/stories.json": {ig_stories: [{creation_timestamp: 1700000000}]},
    "logged_information/past_instagram_insights/stories.json": {organic_insights_stories: [{title: "통계"}]},
    "messages/inbox/example/message_1.json": {messages: [{sender_name: "가", content: "사진", photos: [{uri: "photos/demo.jpg"}],
      reactions: [{actor: "나", reaction: "👍", timestamp: 1700000000}]}]},
  };
  for (const [name, data] of Object.entries(inputs)) await writer.add(name, new TextReader(JSON.stringify(data)));
  const r = await analyze(await writer.close());
  assert.equal(r.groups.stories.count, 1);
  assert.equal(r.groups.story_insights.count, 1);
  assert.ok(!ranking(r.groups).includes("story_insights"));
  const [message] = r.social.conversations[0].messages;
  assert.match(message.body, /\[반응\] 나 👍 2023-11-15 07:13:20 KST/);
  assert.deepEqual(message.attachments, ["photos/demo.jpg"]);
});

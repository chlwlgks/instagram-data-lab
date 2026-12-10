import assert from "node:assert/strict";
import test from "node:test";
import { Analyzer } from "../src/model.ts";
import { accountStats } from "../src/interactions.ts";

test("교류 상대는 계정 필드에서만 식별하고 팔로우 목록과 대소문자 구분 없이 연결", () => {
  const a = new Analyzer();
  a.json("connections/followers_1.json", [{string_list_data:[{value:"Alice"}]}]);
  a.json("connections/following.json", {relationships_following:[{title:"ALICE"}]});
  a.json("activity/story_likes.json", [{label_values:[{label:"URL",href:"https://www.instagram.com/stories/alice/123/"}]}]);
  a.json("likes/liked_comments.json", [{title:"Alice"}]);
  a.json("comments/reels_comments.json", [{string_map_data:{"Media Owner":{value:"alice"}}}]);
  a.json("comments/post_comments_1.json", [{string_map_data:{Comment:{value:"@alice"}}}]);
  a.json("likes/liked_posts.json", [{string_list_data:[{href:"https://www.instagram.com/p/postID/"}]}]);
  const {rows, missingComments, missingLikes} = accountStats(a.social);
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0], {account:"alice", follower:true, following:true, likes:2, comments:1,counts:{storyLike:1,postLike:0,commentLike:1,reelComment:1,postComment:0}});
  assert.equal(missingLikes,1);
  assert.equal(missingComments,1);
});

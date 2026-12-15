import { BlobWriter, TextReader, Uint8ArrayReader, ZipWriter } from "@zip.js/zip.js";

// Keep the small, hand-countable KST boundary cases independent of the classroom archive.
export async function boundaryArchive() {
  const zip = new ZipWriter(new BlobWriter(), {useWebWorkers:false});
  const json = (path:string, value:unknown) =>
    zip.add(path + ".json", new TextReader(JSON.stringify(value)));
  const start = Date.parse("2026-02-01T00:00:00+09:00") / 1000;
  const views = (n:number) => Array.from({length:n}, (_,i) => ({timestamp:start-1+i*86401}));
  const ads = "ads_information/ads_and_topics/";
  const activity = "your_instagram_activity/";
  const inbox = activity + "messages/inbox/";
  const accounts = "connections/followers_and_following/";
  const postFiles = ["노을과 돛단배","초록 숲"].map(name => "media/posts/"+name+".png");
  const chatFiles = ["도시의 저녁","한밤의 바다","가을 산","푸른 바다"].map(name => inbox+"team/photos/"+name+".png");
  const owner = {name:"가상 학생"}, friend = {name:"가상 친구", username:"demo_friend"}, partner = {name:"가상 짝꿍"};
  const message = (sender:{name:string}, minute:number, content:string) =>
    ({sender_name:sender.name, timestamp_ms:(start+minute*60)*1000, content});
  await json(ads+"posts_viewed", views(8));
  await json(activity+"story_interactions/stories_viewed", views(8));
  await json(ads+"videos_watched", views(5));
  await json(activity+"likes/liked_posts", {
    likes_media_likes: ["Demo_Friend","Demo_Friend","Demo_Friend","demo_artist"]
      .map(title => ({title,string_list_data:[{timestamp:start}]})),
  });
  await json(activity+"media/posts_1", [{media:postFiles.map(uri => ({creation_timestamp:start,uri}))}]);
  await json(activity+"media/posts_2", [{media:[]}]);
  await json(activity+"comments/post_comments_1", [
    {string_map_data:{Time:{timestamp:start},"Media Owner":{value:"demo_artist"}}},
  ]);
  await json(activity+"media/stories", {ig_stories:[{creation_timestamp:start}]});
  await json("personal_information/personal_information/personal_information", {
    profile_user:[{string_map_data:{Name:{value:owner.name}}}],
  });
  const direct = {title:"특강 실습",participants:[owner,friend]};
  await json(inbox+"demo/message_1", {...direct,messages:[message(owner,1,"좋아! 같이 보자.")]});
  await json(inbox+"demo/message_2", {...direct,messages:[message(friend,0,"그래프 같이 볼래?")]});
  await json(accounts+"following", {relationships_following:[{title:friend.username,string_list_data:[{timestamp:start}]}]});
  await json("security_and_login_information/login_activity", [{timestamp:start}]);
  await json(ads+"ads_viewed", views(12));
  await zip.add("media/example-note.txt", new TextReader("실습 자료"));
  await json(accounts+"followers_1", [{string_list_data:[{value:friend.username,timestamp:start}]}]);
  await json(inbox+"partner/message_1", {
    title:partner.name,participants:[owner,partner],
    messages:[message(partner,0,"발표 자료 확인했어."),message(owner,2881,"그래프도 넣었어."),message(partner,4322,"내일 같이 보자.")],
  });
  await json(inbox+"team/message_1", {
    title:"특강 실습 모둠",participants:[owner,friend,partner],
    messages:[
      {...message(owner,1440,"어떤 활동을 예상했어?"),photos:chatFiles.map(uri => ({uri}))},
      message(partner,1441,"나는 스토리 조회!"),message(friend,1442,"나는 DM이야."),
    ],
  });
  const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  const stories = Array.from({length:6}, (_,i) => "media/stories/"+i+".png");
  for (const path of [...postFiles,...chatFiles,...stories]) await zip.add(path, new Uint8ArrayReader(pixel));
  return zip.close();
}

import { crossChecks, overlapKeys, photoComparison } from "./cross.ts";
import type { Item, Social } from "../model.ts";
import { type Source, type Json, records, indexFields, isObject, coverage } from "./fields.ts";
import { type Topic, type Data, type Fact, facts, topic, time } from "./core.ts";
import { storyInsights, creator } from "./creator.ts";
import { content, searchLinks, participation, responseKeys, viewKeys } from "./content.ts";
import { ads, adLists } from "./ads.ts";
import { contacts, relationships, threads } from "./relationships.ts";
import { messages, reported } from "./messages.ts";
import { locations, profile, sessions } from "./account.ts";
import { settings, requests, shopping } from "./preferences.ts";
import { captures, fileTopics } from "./files.ts";

export type Details = { sources:Source[];topics:Topic[]; failures:string[] };
export function readData(file:number,path:string,data:Json):Data {
  const items=records(data);
  return {source:indexFields(file,path,data,items),items};
}
export function generate(data:Data[],files:Item[],social:Social):Details {
  const sources=data.map(d=>d.source),paths=files.map(f=>f.path);
  const index=new Map(paths.map((path,i)=>[path,i]));
  const chat=data.filter(d=>d.source.key==="message");
  const other=data.filter(d=>d.source.key!=="message");
  const rows=facts(other);
  const followers=new Set((social.following||[]).map(v=>v.name.toLowerCase()));
  const topics:Topic[]=[],failures:string[]=[];
  function add(id:string,title:string,group:string,keys:string[],render:(t:Topic,items:Fact[])=>void) {
    const matched=other.filter(s=>keys.includes(s.source.key));
    if (!matched.length) return;
    const t=topic(id,title,group,matched);
    try {
      render(t,rows.filter(r=>keys.includes(r.key)));
      if (t.tables.length) topics.push(t);
    } catch { failures.push(title); }
  }
  const posts="게시와 도달",activity="조회와 참여",socialGroup="사람과 대화",account="계정과 설정",marketing="광고와 쇼핑";
  add("stories","스토리별 성과",posts,["story_insights"],(t,items)=>{storyInsights(t,items,index,
    new Set(rows.filter(r=>r.key==="stories" && r.raw.uri).map(r=>r.raw.uri)));
    photoComparison(t,items,index,files);
  });
  add("creator","도달·참여·팔로워 구성",posts,["audience_insights","profiles_reached","content_interactions"],creator);
  add("captures","게시 미디어와 촬영 정보",posts,["stories","posts","reels","profile_photos","recently_deleted_content","other_content"],(t,items)=>captures(t,items,index));
  add("content","조회·저장·관심도",activity,[...viewKeys,"saved_posts","saved_collections","likes","posts_you're_not_interested_in","posts_you're_interested_or_not_interested_in"],content);
  add("cross","조회·광고·공유 대조",activity,overlapKeys,(t,items)=>crossChecks(t,items,chat,social,paths));
  add("participation","좋아요·댓글·스토리 참여",activity,responseKeys,participation);
  add("search","검색과 방문 링크",activity,["search","link_history"],(t,items)=>searchLinks(t,items,followers));
  add("threads","Threads 활동",activity,["threads/threads_viewed","threads/personal_information","threads/following","threads/recently_unfollowed_profiles","threads/follow_requests_you've_received","threads/word_or_phrase_searches"],(t,items)=>threads(t,items,followers));
  if (chat.length) {
    try { topics.push(...messages(chat,paths,social,index).filter(t=>t.tables.length)); }
    catch { failures.push("DM 대화"); }
  }
  add("network","팔로우 관계와 추천",socialGroup,["following","followers","recently_unfollowed_profiles","suggested_profiles_viewed",
    "removed_suggestions","close_friends","profiles_you've_favorited","recent_follow_requests","pending_follow_requests","subscriptions_reels"],
    (t,items)=>relationships(t,items,rows.filter(r=>responseKeys.includes(r.key))));
  add("contacts","동기화한 연락처",socialGroup,["synced_contacts"],contacts);
  add("reported","신고한 대화",socialGroup,["reported_conversations"],reported);
  add("ads","광고 노출과 클릭",marketing,["ads_viewed","ads_clicked","in-app_message"],ads);
  add("lists","광고주·타기팅·숨김",marketing,["advertisers_using_your_activity_or_information","other_categories_used_to_reach_you","ad_preferences","see_less_topics"],adLists);
  add("shopping","쇼핑과 수익화",marketing,["recently_viewed_items","checkout_payment_information","eligibility"],shopping);
  add("sessions","로그인과 기기",account,["login_activity","logout_activity","profile_activity","device_camera_effects_support","two-factor_authentication"],sessions);
  add("profile","프로필과 계정 변경",account,["personal_information","edits_personal_information","signup_details","instagram_profile_information","profile_changes","profile_status_changes","possible_phone_numbers"],profile);
  add("locations","위치와 친구 지도",account,["locations_of_interest","profile_based_in","last_known_location","instagram_friend_map"],locations);
  add("settings","알림·동의·연결 앱",account,["notification_preferences","notification_of_privacy_policy_updates","expired_apps","consents","your_activity_off_meta_technologies_settings"],settings);
  add("requests","내보내기 요청과 설문",account,["your_information_download_requests","surveys"],requests);
  try {topics.push(...fileTopics(files,sources));} catch {failures.push("첨부파일");}
  return {sources,topics,failures};
}

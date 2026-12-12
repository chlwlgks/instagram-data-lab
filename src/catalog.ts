export const activities: Record<string, string> = {
  posts: "게시물 작성",
  stories: "스토리 게시",
  reels: "릴스 게시",
  comments: "댓글 작성",
  likes: "좋아요",
  saved_posts: "게시물 저장",
  sent: "보낸 DM",
  following: "팔로우",
  search: "검색",
  posts_viewed: "게시물 조회",
  stories_viewed: "스토리 조회",
  videos_watched: "영상 시청",
  ads_clicked: "광고 클릭",
  polls: "투표 참여",
  questions: "스토리 질문 참여",
  quizzes: "퀴즈 참여",
  emoji_sliders: "이모지 슬라이더 참여",
  story_reaction_sticker_reactions: "스토리 스티커 반응",
  question_media_response: "질문 미디어 응답",
  link_history: "링크 방문",
  suggested_profiles_viewed: "추천 프로필 조회",
  recently_unfollowed_profiles: "팔로우 취소",
};
const other: Record<string, string> = {
  received: "받은 DM",
  unknownDM: "방향 미확인 DM",
  followers: "팔로워 목록",
  ads_viewed: "광고 노출",
  login_activity: "로그인",
  logout_activity: "로그아웃",
  saved_collections: "저장 컬렉션",
  profile_photos: "프로필 사진",
  reported_conversations: "신고한 대화",
  your_information_download_requests: "정보 다운로드 요청",
  surveys: "설문",
  eligibility: "수익화 자격",
  recently_viewed_items: "최근 본 상품",
  checkout_payment_information: "결제 정보",
  personal_information: "개인 정보",
  recently_deleted_content: "최근 삭제한 콘텐츠",
  other_content: "기타 콘텐츠",
  profile_changes: "프로필 변경",
  instagram_friend_map: "친구 지도",
  instagram_profile_information: "프로필 정보",
  device_camera_effects_support: "기기 카메라 효과",
  "two-factor_authentication": "2단계 인증",
  possible_phone_numbers: "전화번호 정보",
  profile_based_in: "프로필 지역",
  locations_of_interest: "관심 위치",
  see_less_topics: "덜 보고 싶은 주제",
  consents: "동의 내역",
  notification_preferences: "알림 설정",
  ad_preferences: "광고 설정",
  other_categories_used_to_reach_you: "광고 타기팅 분류",
  advertisers_using_your_activity_or_information: "활동 정보를 사용한 광고주",
  "in-app_message": "앱 내 알림",
  "posts_you're_not_interested_in": "관심 없는 게시물",
  "posts_you're_interested_or_not_interested_in": "관심도 표시",
  profile_status_changes: "계정 상태 변경",
  last_known_location: "최근 위치",
  signup_details: "가입 정보",
  profile_activity: "프로필 활동",
  edits_personal_information: "Edits · 개인 정보",
  story_insights: "스토리 인사이트",
  audience_insights: "대상 인사이트",
  profiles_reached: "도달 인사이트",
  content_interactions: "콘텐츠 인사이트",
  notification_of_privacy_policy_updates: "정책 변경 알림",
  expired_apps: "만료된 연결 앱",
  your_activity_off_meta_technologies_settings: "외부 활동 설정",
  close_friends: "친한 친구 목록",
  "profiles_you've_favorited": "즐겨찾는 프로필",
  pending_follow_requests: "대기 중 팔로우 요청",
  removed_suggestions: "삭제한 추천",
  recent_follow_requests: "최근 팔로우 요청",
  synced_contacts: "동기화한 연락처",
  threads_viewed: "게시물 조회",
  word_or_phrase_searches: "검색",
  "follow_requests_you've_received": "받은 팔로우 요청",
  subscriptions_reels: "구독 릴스 정보",
};
export function label(key: string): string {
  if (key.startsWith("threads/")) return "Threads · " + label(key.slice(8));
  return Object.hasOwn(activities, key)
    ? activities[key]
    : Object.hasOwn(other, key)
      ? other[key]
      : key.replaceAll("_", " ");
}
export function category(path: string) {
  const stem = path
    .toLowerCase()
    .split("/")
    .pop()!
    .replace(/\.(json|html?)$/, "")
    .replace(/_\d+$/, "");
  if (stem === "stories" && /(?:^|\/)past_instagram_insights\//i.test(path)) return "story_insights";
  if (stem === "personal_information" && /(?:^|\/)edits\//i.test(path)) return "edits_personal_information";
  if (/(?:^|\/)threads\//i.test(path)) return "threads/" + stem;
  if (path.includes("/subscriptions/") && stem === "reels")
    return "subscriptions_reels";
  if (
    /^(post_comments|reels_comments|comments_posts|comments_reels)$/.test(stem)
  )
    return "comments";
  if (/^(liked_posts|liked_comments|story_likes|post_likes)$/.test(stem))
    return "likes";
  if (
    /^(profile_searches|recent_searches|word_or_phrase_searches|tag_searches)$/.test(
      stem,
    )
  )
    return "search";
  return stem;
}

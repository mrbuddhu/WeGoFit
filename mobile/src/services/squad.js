// Squad feed, comments and leaderboard. Every call throws on failure so screens
// never show a change the server did not accept.
import { supabase } from "../lib/supabase";

const TYPE_EMOJIS = { thought: "💬", workout: "🏃", meal: "🍽️", challenge: "🏆", water: "💧" };

// squad_feed timestamps have no time zone and hold UTC.
export function squadTime(value) {
  if (!value || /(Z|[+-]\d\d(:?\d\d)?)$/.test(value)) return value;
  return `${value}Z`;
}

export function mapSquadPost(row) {
  const type = row.post_type || "thought";
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name || "Member",
    userInitials: row.user_initials || "?",
    isCoach: !!row.is_coach,
    isPinned: !!row.is_pinned,
    type,
    emoji: TYPE_EMOJIS[type] || "✨",
    content: row.content || "",
    stats: null,
    likes: row.likes || 0,
    likedBy: row.liked_by || [],
    comments: row.comments || 0,
    postedAt: squadTime(row.created_at),
    edited: !!row.edited,
    editedAt: squadTime(row.edited_at),
  };
}

function check({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}
// Row-level security hides a refused change instead of raising, so require a row back.
function changed(result) {
  const rows = check(result);
  if (!rows || !rows.length) throw new Error("The change was not saved.");
}

export async function loadSquadFeed() {
  const rows = check(await supabase.from("squad_feed").select("*").order("created_at", { ascending: false }).limit(200));
  const posts = (rows || []).map(mapSquadPost);
  return [...posts.filter(p => p.isPinned), ...posts.filter(p => !p.isPinned)];
}
export async function toggleSquadLike(postId) {
  return check(await supabase.rpc("toggle_squad_like", { p_post: postId }));
}
export async function setSquadPin(postId, pinned) {
  changed(await supabase.from("squad_feed").update({ is_pinned: pinned }).eq("id", postId).select("id"));
}
export async function editSquadPost(postId, content) {
  changed(await supabase.from("squad_feed")
    .update({ content, edited: true, edited_at: new Date().toISOString() }).eq("id", postId).select("id"));
}
export async function deleteSquadPost(postId) {
  changed(await supabase.from("squad_feed").delete().eq("id", postId).select("id"));
}
export async function loadSquadComments(postId) {
  return check(await supabase.from("squad_comments").select("*").eq("post_id", postId).order("created_at", { ascending: true })) || [];
}
export async function addSquadComment({ postId, userId, name, initials, content }) {
  return check(await supabase.from("squad_comments")
    .insert({ post_id: postId, user_id: userId, user_name: name, user_initials: initials, content })
    .select().single());
}

export async function loadLeaderboard(period) {
  const board = check(await supabase.rpc("squad_leaderboard", { p_period: period }));
  if (!board || !Array.isArray(board.members) || !board.stats) throw new Error("The leaderboard could not be read.");
  return { members: board.members, me: board.me || null, stats: board.stats, challengeCounts: board.challenge_counts || {} };
}

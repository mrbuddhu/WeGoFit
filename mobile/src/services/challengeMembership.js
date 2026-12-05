import * as Crypto from "expo-crypto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";

const FIELDS = "id, challenge_id, user_id, progress, target, completed, joined_at";
function cacheKey(userId) {
  if (!userId) throw new Error("Sign in before accessing challenges.");
  return `gf_challenge_membership_${userId}`;
}
function normalize(rows, userId) {
  if (!Array.isArray(rows)) throw new Error("Challenge membership was not acknowledged.");
  return rows.map(row => {
    if (row.user_id !== userId || typeof row.challenge_id !== "string" ||
        (typeof row.is_active !== "boolean" && typeof row.completed !== "boolean") || !Number.isFinite(Number(row.progress)) || Number(row.progress) < 0) {
      throw new Error("Invalid challenge membership response.");
    }
    return { challenge_id: row.challenge_id, user_id: userId, progress: Number(row.progress), is_active: row.is_active ?? !row.completed };
  });
}
async function requireOwner(userId) {
  cacheKey(userId);
  const { data, error } = await supabase.auth.getUser();
  if (error || data?.user?.id !== userId) throw new Error("Your account changed. Sign in again before joining.");
}
export async function readCachedMembership(userId) {
  const raw = await AsyncStorage.getItem(cacheKey(userId));
  if (!raw) return [];
  const value = JSON.parse(raw);
  if (value.version !== 1 || value.userId !== userId) throw new Error("Challenge cache is invalid.");
  return normalize(value.rows, userId);
}
export async function loadChallengeMembership(userId) {
  await requireOwner(userId);
  const { data, error } = await supabase.from("challenge_progress").select(FIELDS).eq("user_id", userId);
  if (error) throw new Error(error.message);
  const rows = normalize(data, userId);
  await requireOwner(userId);
  await AsyncStorage.setItem(cacheKey(userId), JSON.stringify({ version: 1, userId, rows }));
  return rows;
}
const pendingJoins = new Map();
export async function loadVisibleChallengeParticipants(challengeId) {
  if (!challengeId) throw new Error("Choose a challenge.");
  const { data, error } = await supabase.from("challenge_progress")
    .select("user_id, joined_at").eq("challenge_id", challengeId).eq("completed", false);
  if (error) throw new Error(error.message);
  if (!Array.isArray(data)) throw new Error("Participant list was not acknowledged.");
  if (!data.length) return [];
  const ids = [...new Set(data.map(row => row.user_id))];
  const profiles = await supabase.from("profiles").select("id, name").in("id", ids);
  if (profiles.error) throw new Error(profiles.error.message);
  if (!Array.isArray(profiles.data)) throw new Error("Participant profiles were not acknowledged.");
  return data.map(row => ({
    id: row.user_id,
    name: profiles.data.find(profile => profile.id === row.user_id)?.name || "Member",
    last_active: null,
    created_at: row.joined_at,
  }));
}
export function joinChallengeMembership(userId, challengeId, target = 1) {
  const key = `${cacheKey(userId)}:${challengeId}`;
  if (typeof challengeId !== "string" || !challengeId.trim()) return Promise.reject(new Error("Choose a valid challenge."));
  if (pendingJoins.has(key)) return pendingJoins.get(key);
  const operation = (async () => {
    await requireOwner(userId);
    if (!Number.isSafeInteger(target) || target < 1) throw new Error("Invalid challenge target.");
    const existing = await loadChallengeMembership(userId);
    if (existing.some(row => row.challenge_id === challengeId)) return existing;
    const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,`${userId}:${challengeId}`);
    const id = `${digest.slice(0,8)}-${digest.slice(8,12)}-5${digest.slice(13,16)}-a${digest.slice(17,20)}-${digest.slice(20,32)}`;
    await requireOwner(userId);
    // Stable membership ID prevents simultaneous joins from resetting progress.
    const { error } = await supabase.from("challenge_progress").upsert(
      { id, challenge_id: challengeId, user_id: userId, target, completed: false },
      { onConflict: "id", ignoreDuplicates: true }
    );
    if (error) throw new Error(error.message);
    const rows = await loadChallengeMembership(userId);
    if (!rows.some(row => row.challenge_id === challengeId && row.is_active)) {
      throw new Error("Joining was not confirmed. Refresh or contact your coach.");
    }
    return rows;
  })();
  pendingJoins.set(key, operation);
  operation.finally(() => pendingJoins.delete(key)).catch(() => {});
  return operation;
}

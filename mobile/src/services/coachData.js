// Coach data comes from staff-only database functions; the server checks the role.
import { supabase } from "../lib/supabase";

async function call(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

export const fetchMembers = async () => (await call("coach_members")) || [];
export const fetchPayments = async () => (await call("coach_payments")) || [];
export const fetchSummary = () => call("coach_summary");
export const fetchMemberDetail = (memberId, days) => call("coach_member_detail", { p_member: memberId, p_days: days });

export async function fetchThread(memberId) {
  const { data, error } = await supabase.from("messages").select("id, sender, text, is_ai, created_at")
    .eq("user_id", memberId).order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  return (data || []).reverse();
}

export async function sendCoachMessage(memberId, text) {
  const { error } = await supabase.from("messages")
    .insert({ user_id: memberId, sender: "coach", text, is_ai: false, read: false });
  if (error) throw new Error(error.message);
  // The message is saved either way; a push failure only means no phone alert.
  const { error: pushError } = await supabase.functions.invoke("send-push", { body: { user_id: memberId, preview: text } });
  return { pushed: !pushError };
}

import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";
import { functionError } from "./functionError";

export async function deleteAuthenticatedAccount(userId, { beforeLocalCleanup } = {}) {
  const { data, error: sessionError } = await supabase.auth.getUser();
  if (sessionError || !userId || data?.user?.id !== userId) throw new Error("Sign in before deleting your account.");
  const { data: result, error } = await supabase.functions.invoke("delete-account", { body: {} });
  if (error) throw await functionError(error);
  if (result?.deleted !== true) throw new Error(result?.error || "The server did not confirm the deletion.");
  // Runs while local records still exist. The account is already gone, so a
  // cleanup problem must not be reported as a failed deletion.
  try { await beforeLocalCleanup?.(); } catch (cleanupError) { console.log("[delete-account] cleanup:", cleanupError?.message); }
  const keys = await AsyncStorage.getAllKeys();
  const owned = keys.filter(key => (key.startsWith("gf_") || key.startsWith("gofit_")) &&
    (key.endsWith(`_${userId}`) || key.includes(`_${userId}_`)));
  if (owned.length) await AsyncStorage.multiRemove(owned);
  // The account no longer exists, so only the local session needs clearing.
  await supabase.auth.signOut({ scope: "local" });
  return { ok: true };
}

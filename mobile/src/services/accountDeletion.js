import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";

export async function deleteAuthenticatedAccount(userId) {
  const { data, error: sessionError } = await supabase.auth.getUser();
  if (sessionError || !userId || data?.user?.id !== userId) throw new Error("Sign in before deleting your account.");
  const { error } = await supabase.rpc("delete_user", {});
  if (error) throw new Error("Account deletion was not confirmed: " + error.message);
  const keys = await AsyncStorage.getAllKeys();
  const owned = keys.filter(key => (key.startsWith("gf_") || key.startsWith("gofit_")) &&
    (key.endsWith(`_${userId}`) || key.includes(`_${userId}_`)));
  if (owned.length) await AsyncStorage.multiRemove(owned);
  await supabase.auth.signOut();
  return { ok: true };
}

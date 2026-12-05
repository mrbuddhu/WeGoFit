import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { ownsDataKey } from "./cloudSync";
import { supabase } from "../lib/supabase";

export function isExportableKey(key, userId) {
  return ownsDataKey(key, userId) || ["gf_chat", "gofit_points", "gofit_badges"]
    .some(prefix => key === `${prefix}_${userId}`);
}
export async function exportUserData(userId) {
  if (!userId) throw new Error("Sign in before exporting data.");
  if (!await Sharing.isAvailableAsync()) throw new Error("File sharing is not available on this device.");
  const keys = (await AsyncStorage.getAllKeys()).filter(key => isExportableKey(key, userId));
  const entries = await AsyncStorage.multiGet(keys);
  const records = Object.fromEntries(entries.map(([key, raw]) => {
    try { return [key, JSON.parse(raw)]; } catch (_) { return [key, raw]; }
  }));
  const file = `${FileSystem.cacheDirectory}WeGoFit-export-${Date.now()}.json`;
  const journalRaw = await AsyncStorage.getItem(`gf_cloud_journal_${userId}`);
  let recovery = null;
  if (journalRaw) {
    const journal = JSON.parse(journalRaw);
    recovery = { pending: journal.pending, conflictArchive: journal.conflictArchive || [] };
  }
  await FileSystem.writeAsStringAsync(file, JSON.stringify({ version: 1, userId, exportedAt: new Date().toISOString(), records, recovery }, null, 2));
  try { await Sharing.shareAsync(file, { mimeType: "application/json", dialogTitle: "Export My WeGoFit Data" }); }
  finally { await FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {}); }
}

export async function exportCoachData() {
  const { data, error } = await supabase.rpc("wegofit_coach_export", {});
  if (error) throw new Error(error.message);
  if (!Array.isArray(data)) throw new Error("Coach export was not acknowledged.");
  if (!await Sharing.isAvailableAsync()) throw new Error("File sharing is not available on this device.");
  const file = `${FileSystem.cacheDirectory}WeGoFit-assigned-clients-${Date.now()}.json`;
  await FileSystem.writeAsStringAsync(file, JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), scope: "assigned clients personal cloud documents", clients: data }, null, 2));
  try { await Sharing.shareAsync(file, { mimeType: "application/json", dialogTitle: "Export Assigned Client Data" }); }
  finally { await FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {}); }
}

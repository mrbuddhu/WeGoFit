// Coach routing comes from profiles.role, which only the server can change.
import AsyncStorage from "@react-native-async-storage/async-storage";

export const isStaffRole = role => role === "coach" || role === "admin";

export async function userTypeFor(userId, profile) {
  const key = `gf_role_${userId}`;
  if (profile?.role) {
    await AsyncStorage.setItem(key, profile.role);
    return isStaffRole(profile.role) ? "coach" : "client";
  }
  // Offline: keep the last role the server reported for this account.
  return isStaffRole(await AsyncStorage.getItem(key)) ? "coach" : "client";
}

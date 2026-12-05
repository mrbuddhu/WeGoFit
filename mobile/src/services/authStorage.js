import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { Platform } from "react-native";

// Store small token chunks under a committed manifest. Readers never observe a
// partially written session; legacy plaintext is removed only after secure commit.
async function baseKey(key) {
  return "gf.auth." + await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, key);
}
async function manifest(base) {
  const raw = await SecureStore.getItemAsync(base);
  if (!raw) return null;
  const value = JSON.parse(raw);
  if (!/^[a-f0-9-]+$/i.test(value.generation) || !Number.isInteger(value.count) || value.count < 1 || value.count > 256) throw new Error("Invalid stored session.");
  return value;
}
async function removeChunks(base, value) {
  if (!value) return;
  await Promise.all(Array.from({ length: value.count }, (_, i) => SecureStore.deleteItemAsync(`${base}.${value.generation}.${i}`)));
}
export const authStorage = {
  async getItem(key) {
    if (Platform.OS === "web") return AsyncStorage.getItem(key);
    const base = await baseKey(key);
    const saved = await manifest(base);
    if (saved) {
      const chunks = await Promise.all(Array.from({ length: saved.count }, (_, i) => SecureStore.getItemAsync(`${base}.${saved.generation}.${i}`)));
      if (chunks.some(value => value === null)) throw new Error("Stored session is incomplete. Sign in again.");
      return chunks.join("");
    }
    const legacy = await AsyncStorage.getItem(key);
    if (legacy !== null) await authStorage.setItem(key, legacy);
    return legacy;
  },
  async setItem(key, value) {
    if (Platform.OS === "web") return AsyncStorage.setItem(key, value);
    if (typeof value !== "string" || value.length > 128000) throw new Error("Invalid session storage value.");
    const base = await baseKey(key), previous = await manifest(base);
    const next = { generation: Crypto.randomUUID(), count: Math.max(1, Math.ceil(value.length / 500)) };
    try {
      for (let i = 0; i < next.count; i++) await SecureStore.setItemAsync(`${base}.${next.generation}.${i}`, value.slice(i * 500, (i + 1) * 500));
      await SecureStore.setItemAsync(base, JSON.stringify(next));
    } catch (error) { await removeChunks(base, next).catch(() => {}); throw error; }
    await AsyncStorage.removeItem(key);
    await removeChunks(base, previous).catch(() => {});
  },
  async removeItem(key) {
    if (Platform.OS === "web") return AsyncStorage.removeItem(key);
    const base = await baseKey(key), saved = await manifest(base);
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(base);
    await removeChunks(base, saved);
  },
};

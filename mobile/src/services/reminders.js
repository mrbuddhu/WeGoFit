import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

// [hour, minute, title, body, weekday]; weekday (1 = Sunday) makes it weekly.
const REMINDERS = [
  [8, 0, "🌅 Good Morning!", "Start strong — log your breakfast!"],
  [12, 30, "🥗 Lunch Time!", "Log your lunch. Stay on track!"],
  [15, 0, "💧 Water Break", "Have a glass of water and log it."],
  [18, 0, "🏃 Workout Time!", "Time for your planned workout."],
  [21, 0, "🌙 Evening Check-in", "Log dinner and review your day!"],
  [7, 30, "⚖️ Weekly Weigh-in", "Log your weight to watch your progress.", 2],
];

export function createReminderManager(storage, notifications, platform = "android") {
  let tail = Promise.resolve();
  const serial = action => { const pending = tail.then(action, action); tail = pending.catch(() => {}); return pending; };
  const key = userId => `gf_reminders_${userId}`;
  const ownerKey = "gf_reminder_owner";
  const read = async userId => {
    const raw = await storage.getItem(key(userId));
    if (!raw) return { enabled: false, ids: [] };
    const value = JSON.parse(raw);
    if (!Array.isArray(value.ids)) throw new Error("Reminder settings need recovery before changing schedules.");
    return value;
  };
  async function cancel(userId) {
    const state = await read(userId);
    const remaining = [...state.ids];
    for (const id of state.ids) {
      await notifications.cancelScheduledNotificationAsync(id);
      remaining.splice(remaining.indexOf(id), 1);
      await storage.setItem(key(userId), JSON.stringify({ enabled: false, ids: remaining }));
    }
    await storage.setItem(key(userId), JSON.stringify({ enabled: false, ids: [] }));
    if (await storage.getItem(ownerKey) === userId) await storage.removeItem(ownerKey);
  }
  async function activate(userId) {
    if (!userId) throw new Error("Sign in before configuring reminders.");
    const previous = await storage.getItem(ownerKey);
    if (previous && previous !== userId) await cancel(previous);
    // Recover older unscoped WeGoFit reminders without cancelling workout notifications.
    const legacy = await storage.getItem("remindersEnabled");
    if (legacy !== null) {
      const titles = ["💪 WeGoFit Reminders Active!", "🌅 Good Morning!", "🥗 Lunch Time!", "🏃 Workout Time!", "🌙 Evening Check-in"];
      for (const item of await notifications.getAllScheduledNotificationsAsync()) {
        if (titles.includes(item.content?.title) && !item.content?.data?.wegofitReminder) await notifications.cancelScheduledNotificationAsync(item.identifier);
      }
      await storage.removeItem("remindersEnabled");
    }
    return read(userId);
  }
  return {
    activate: userId => serial(() => activate(userId)),
    disable: userId => serial(() => cancel(userId)),
    setEnabled: (userId, enabled) => serial(async () => {
      await activate(userId);
      if (!enabled) { await cancel(userId); return { enabled: false, ids: [] }; }
      // Android 13+ needs a channel before the runtime permission request.
      if (platform === "android") await notifications.setNotificationChannelAsync("daily-reminders", {
        name: "Daily reminders", importance: notifications.AndroidImportance.DEFAULT,
      });
      const permission = await notifications.getPermissionsAsync();
      const granted = permission.status === "granted" ? permission : await notifications.requestPermissionsAsync();
      if (granted.status !== "granted") throw new Error("Allow notifications in your phone settings to enable reminders.");
      const existing = await read(userId);
      if (existing.enabled && existing.ids.length === REMINDERS.length) return existing;
      await cancel(userId);
      const state = { enabled: false, ids: [] };
      await storage.setItem(ownerKey, userId);
      try {
        for (const [hour, minute, title, body, weekday] of REMINDERS) {
          const type = weekday ? notifications.SchedulableTriggerInputTypes.WEEKLY : notifications.SchedulableTriggerInputTypes.DAILY;
          const id = await notifications.scheduleNotificationAsync({
            content: { title, body, data: { wegofitReminder: true, owner: userId } },
            trigger: { type, hour, minute, ...(weekday ? { weekday } : {}),
              ...(platform === "android" ? { channelId: "daily-reminders" } : {}) },
          });
          try { await storage.setItem(key(userId), JSON.stringify({ ...state, ids: [...state.ids, id] })); }
          catch (error) { await notifications.cancelScheduledNotificationAsync(id); throw error; }
          state.ids.push(id);
        }
        state.enabled = true;
        await storage.setItem(key(userId), JSON.stringify(state));
        return state;
      } catch (error) {
        await cancel(userId);
        throw error;
      }
    }),
  };
}
export const reminderManager = createReminderManager(AsyncStorage, Notifications, Platform.OS);

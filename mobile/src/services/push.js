// Remote push (coach messages). Needs google-services.json and the FCM key in EAS;
// without them getting a token fails and the app carries on without push.
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Notifications from "expo-notifications";
import { supabase } from "../lib/supabase";
import appConfig from "../../app.json";

const TOKEN_KEY = "gf_push_token";

export async function registerForPush() {
  try {
    if (Platform.OS === "android") {
      // The channel must exist before Android 13 shows the permission prompt.
      await Notifications.setNotificationChannelAsync("messages", {
        name: "Coach messages", importance: Notifications.AndroidImportance.HIGH,
      });
    }
    let permission = await Notifications.getPermissionsAsync();
    if (permission.status !== "granted" && permission.canAskAgain !== false) {
      permission = await Notifications.requestPermissionsAsync();
    }
    if (permission.status !== "granted") return false;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: appConfig.expo.extra.eas.projectId });
    const { error } = await supabase.rpc("register_push_token", { p_token: token, p_platform: Platform.OS });
    if (error) throw error;
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return true;
  } catch (error) {
    console.log("[push] registration unavailable:", error?.message);
    return false;
  }
}

// Called before sign-out so the next person on this phone gets no one else's messages.
export async function unregisterPush() {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) return;
    await supabase.from("push_tokens").delete().eq("token", token);
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch (error) {
    console.log("[push] could not remove token:", error?.message);
  }
}

import "./src/lib/polyfills";
// Defines the background location task, which must exist before React renders.
import "./src/services/workoutStore";

import React from "react";
import { AppearanceProvider, useTheme } from "./src/contexts/AppearanceContext";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";

import { AuthProvider } from "./src/contexts/AuthContext";
import { GoFitRoot } from "./src/navigation/GoFitRoot";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true,
    shouldPlaySound: false, shouldSetBadge: false,
  }),
});

function AppContent() {
  const { isDark } = useTheme();
  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} backgroundColor="transparent" translucent={true} />
      <AuthProvider>
        <GoFitRoot />
      </AuthProvider>
    </>
  );
}

export default function App() {
  return <SafeAreaProvider><AppearanceProvider><AppContent /></AppearanceProvider></SafeAreaProvider>;
}

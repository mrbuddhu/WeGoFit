import { useEffect, useRef } from "react";
import { BackHandler } from "react-native";

// Android back button for screens that are switched by state rather than a stack.
export function useBackHandler(onBack, enabled = true) {
  const latest = useRef(onBack);
  latest.current = onBack;
  useEffect(() => {
    if (!enabled) return undefined;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { latest.current(); return true; });
    return () => subscription.remove();
  }, [enabled]);
}

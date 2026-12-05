import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StyleSheet } from "react-native";
import { C } from "../lib/constants";
import S from "../lib/styles";
import { getTheme, resolveThemeColor } from "../utils/theme";

export const DarkCtx = createContext(null);
export function AppearanceProvider({ children }) {
  const [isDark, setIsDark] = useState(false);
  const [themeReady, setThemeReady] = useState(false);
  const selected = useRef(false);
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem("gofit_dark_mode").then(value => {
      if (alive && !selected.current) setIsDark(value === "true");
    }).catch(() => {}).finally(() => { if (alive) setThemeReady(true); });
    return () => { alive = false; };
  }, []);
  async function setDarkMode(value) {
    const next = Boolean(value);
    selected.current = true;
    const write = queue.current.then(() => AsyncStorage.setItem("gofit_dark_mode", String(next)));
    queue.current = write.catch(() => {});
    await write;
    setIsDark(next);
  }
  const theme = useMemo(() => getTheme(isDark, C), [isDark]);
  const styles = useMemo(() => Object.fromEntries(Object.entries(S).map(([name, style]) => {
    const flattened = StyleSheet.flatten(style);
    return [name, Object.fromEntries(Object.entries(flattened).map(([key, value]) =>
      [key, name === "primaryBtnTxt" ? value : /color$/i.test(key) ? resolveThemeColor(value, isDark, key) : value]))];
  })), [isDark]);
  const value = { isDark, theme, colors: theme, styles, themeReady, setDarkMode,
    toggleDarkMode: () => setDarkMode(!isDark),
    color: (color, role) => resolveThemeColor(color, isDark, role) };
  return <DarkCtx.Provider value={value}>{children}</DarkCtx.Provider>;
}
export function useTheme() {
  const value = useContext(DarkCtx);
  if (!value) throw new Error("AppearanceProvider is required.");
  return value;
}
export const useAppearance = useTheme;

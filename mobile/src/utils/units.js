// The kg / lbs choice made in Profile. Weights are always stored in kg.
import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "gf_units";
export const LB_PER_KG = 2.2046226218;
const listeners = new Set();

export function useUnits() {
  const [units, setUnits] = useState("metric");
  useEffect(() => {
    listeners.add(setUnits);
    AsyncStorage.getItem(KEY).then(value => { if (value === "imperial" || value === "metric") setUnits(value); }).catch(() => {});
    return () => { listeners.delete(setUnits); };
  }, []);
  const choose = useCallback(value => {
    listeners.forEach(listener => listener(value));
    AsyncStorage.setItem(KEY, value).catch(() => {});
  }, []);
  return [units, choose];
}

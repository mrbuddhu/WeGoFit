import React from "react";
import { Image } from "react-native";
import { useAppearance } from "../contexts/AppearanceContext";

// The one place the wordmark is drawn. Light mode shows the transparent artwork
// with nothing behind it; dark mode keeps the original logo on its dark pill.
// assets/logo-light.png is a placeholder until the client's file arrives.
const DARK_LOGO = require("../../assets/Enhanced_Logo.png");
const LIGHT_LOGO = require("../../assets/logo-light.png");

export default function BrandLogo({ width, height, style }) {
  const { isDark } = useAppearance();
  return (
    <Image source={isDark ? DARK_LOGO : LIGHT_LOGO} accessibilityLabel="WeGoFit" fadeDuration={0}
      style={[{ width, height, resizeMode: "contain" }, isDark && { backgroundColor: "#29272B", borderRadius: 12 }, style]} />
  );
}

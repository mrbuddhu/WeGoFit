// Semantic palette: brand images and white/orange accent fills remain unchanged.
export function getTheme(isDark, light) {
  const palette = isDark ? { ...light,
    bg: "#080D17", bgSecondary: "#111827", card: "#111827", cardLight: "#1F2937",
    text: "#F3F4F6", textSub: "#A6ADB8", grey: "#A6ADB8", greyDim: "#A6ADB8",
    border: "#344155", accentText: "#FF946F", green: "#86EFAC", successText: "#86EFAC",
    blue: "#67DCE7", rose: "#FF946F", amber: "#FCD34D", red: "#FCA5A5",
    softGreen: "#143529", softTeal: "#15363C",
  } : { ...light };
  return { ...palette, input: palette.cardLight, textLight: palette.textSub,
    navBg: palette.card, navBorder: palette.border, navActive: palette.accentText,
    navInactive: palette.textSub, primaryLight: palette.cardLight,
    success: palette.successText, warning: palette.amber, error: palette.red };
}
export function resolveThemeColor(color, isDark, role = "color") {
  if (!isDark || typeof color !== "string" || role === "onAccent" || role === "image") return color;
  const map = {
    "#FFF9F5": "#080D17", "#FFFFFF": "#111827", "#FFF": "#111827",
    "#FFF0E8": "#1F2937", "#FFF5F0": "#1F2937", "#F3F4F6": "#1F2937",
    "#EDE7E3": "#344155", "#29272B": "#F3F4F6", "#777278": "#A6ADB8",
    "#888888": "#A6ADB8", "#A83208": "#FF946F", "#256B28": "#86EFAC",
    "#12666E": "#67DCE7", "#B42318": "#FCA5A5", "#855400": "#FCD34D",
    "#EAF6EC": "#143529", "#E7F7F8": "#15363C", "#FEF2F2": "#3D222B",
    "#FEF3C7": "#3A3020",
    "#1A1A1A": "#F3F4F6", "#444": "#A6ADB8", "#555": "#A6ADB8",
    "#FFF8FA": "#111827", "#FFF5F7": "#1F2937",
  };
  const upper = color.toUpperCase();
  if (role === "color" && ["#FFFFFF", "#FFF"].includes(upper)) return color;
  if (/^rgba\(255,\s*249,\s*245,/.test(color)) return color.replace(/255,\s*249,\s*245/, "8,13,23");
  return map[upper] || color;
}

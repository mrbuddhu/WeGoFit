import { Dimensions } from "react-native";

const { width: SW, height: SH } = Dimensions.get("window");

const C = {
  bg: "#FFF9F5", bgSecondary: "#FFFFFF", card: "#FFFFFF", cardLight: "#FFF0E8",
  green: "#256B28", greenDim: "#4CAF50", white: "#FFFFFF",
  grey: "#777278", greyDim: "#777278", red: "#B42318", amber: "#855400",
  blue: "#12666E", rose: "#A83208", navy: "#29272B", text: "#29272B",
  textSub: "#777278", border: "#EDE7E3", primary: "#FF5A1F",
  accentText: "#A83208", success: "#4CAF50", successText: "#256B28",
  teal: "#20A9B5", softGreen: "#EAF6EC", softTeal: "#E7F7F8",
};

const ROSE     = "#FF5A1F";
const ROSE_DIM = "#FF5A1F";
const LOGO_URI = require("../../assets/Enhanced_Logo.png");

const VIP_ACCOUNTS = [];

function isVIPAccount(email) {
  if (!email) return false;
  return VIP_ACCOUNTS.includes(email.toLowerCase().trim());
}

const COACH_CREDENTIALS = {
  id:       "coach_tinabarks",
  type:     "coach",
  name:     "TinaBarks",
  email:    "gofit.fitnessapp@gmail.com",
  role:     "admin",
};

const PLAN_PRICE = { monthly: 9.99, annual: 79.99 / 12, free: 0 };

function planMRR(clients) {
  return clients.reduce((sum, c) => {
    if ((c.subscription || c.plan) === "annual")  return sum + PLAN_PRICE.annual;
    if ((c.subscription || c.plan) === "monthly") return sum + PLAN_PRICE.monthly;
    return sum;
  }, 0);
}

const PESAPAL_ORDER_URL =
  (process.env.EXPO_PUBLIC_SUPABASE_URL || "") +
  "/functions/v1/pesapal-order";
const SUPABASE_ANON_KEY_FOR_EDGE =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "";

const PLAN_PRICES = {
  monthly: { USD: 9.99, UGX: 38000 },
  annual:  { USD: 79.99, UGX: 300000 },
};

const PLAN_DISPLAY = {
  monthly: "Monthly",
  annual:  "Annual",
  free:    "Free",
};

const CURRENCY_SYMBOLS = { USD: "$", UGX: "UGX " };

function formatPrice(plan, currency) {
  const price = PLAN_PRICES[plan]?.[currency] ?? 0;
  const symbol = CURRENCY_SYMBOLS[currency] ?? "";
  return `${symbol}${price.toLocaleString()}`;
}

export {
  SW, SH, C, ROSE, ROSE_DIM, LOGO_URI,
  VIP_ACCOUNTS, isVIPAccount,
  COACH_CREDENTIALS, PLAN_PRICE, planMRR,
  PESAPAL_ORDER_URL, SUPABASE_ANON_KEY_FOR_EDGE,
  PLAN_PRICES, PLAN_DISPLAY, CURRENCY_SYMBOLS, formatPrice,
};

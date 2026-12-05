import "react-native-url-polyfill/auto";
import * as Crypto from "expo-crypto";

// Supabase nonce generation must use cryptographically secure randomness.
if (typeof global.crypto === "undefined") global.crypto = {};
global.crypto.getRandomValues = Crypto.getRandomValues;

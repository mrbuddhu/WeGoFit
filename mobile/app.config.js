// Extends app.json. google-services.json is only referenced when it is present, so
// builds still work before the Firebase project exists (without push messages).
// On EAS, supply it as a file environment variable named GOOGLE_SERVICES_JSON.
const fs = require("node:fs");
const path = require("node:path");

module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON || "./google-services.json";
  if (!fs.existsSync(path.resolve(__dirname, file))) return config;
  return { ...config, android: { ...config.android, googleServicesFile: file } };
};

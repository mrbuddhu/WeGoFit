const parser = require("@babel/eslint-parser");
const hooks = require("eslint-plugin-react-hooks");
module.exports = [{
  ignores: ["node_modules/**", "android/**", "dist*/**", "tests/**"]
}, {
  files: ["App.js", "src/**/*.js"],
  plugins: { "react-hooks": hooks },
  languageOptions: {
    parser,
    parserOptions: { requireConfigFile: false, babelOptions: { plugins: ["@babel/plugin-syntax-jsx"] } }
  },
  rules: {
    "react-hooks/rules-of-hooks": "error",
    "no-const-assign": "error",
    "no-dupe-args": "error",
    "no-dupe-keys": "error",
    "no-duplicate-case": "error",
    "no-unreachable": "error",
    "no-unsafe-finally": "error",
    "valid-typeof": "error",
    "constructor-super": "error"
  }
}];

import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.next/**", "**/.next-*/**", "**/.pinpoint/**", "spikes/**", "site/.astro/**", "site/src/content/**", "site/public/md/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { rules: { "no-empty": ["error", { allowEmptyCatch: true }] } },
  {
    files: ["packages/widget/src/**/*.ts", "packages/widget/src/**/*.tsx"],
    ignores: ["packages/widget/src/**/__tests__/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='title']",
          message: "Use Pinpoint's own tooltip (useHint in ui/hint.tsx), never the browser's title box (D-067).",
        },
        {
          selector: "CallExpression > MemberExpression.callee[property.name=/^(setTimeout|clearTimeout|setInterval|clearInterval|requestAnimationFrame|cancelAnimationFrame)$/]",
          message: "Call the timer bare (setTimeout, not win.setTimeout): the page's are wrapped by the freezer, the widget's come from real-timers.ts (D-186).",
        },
      ],
    },
  },
  {
    files: ["site/scripts/**/*.mjs", "site/astro.config.mjs"],
    languageOptions: { globals: { console: "readonly", process: "readonly" } },
  },
  {
    files: ["**/*.cjs"],
    languageOptions: { sourceType: "commonjs", globals: { require: "readonly", module: "writable", __dirname: "readonly" } },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
);

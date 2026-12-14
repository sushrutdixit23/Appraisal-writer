// eslint-config-next 15 ships eslintrc-style configs, so they are loaded through FlatCompat (a dependency of eslint itself).
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const eslintConfig = [
  // public/pdf.worker.min.mjs is pdf.js's own minified worker, copied in as is.
  { ignores: [".next/**", "out/**", "build/**", "next-env.d.ts", "node_modules/**", "public/**/*.min.*"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      // A leading underscore marks a value that is deliberately set aside (a destructured field dropped from a rest object, an unused argument).
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_", ignoreRestSiblings: true }],
    },
  },
  {
    // Tests build deliberately loose fake requests and responses, and the compiled test runner loads helpers with require.
    files: ["tests/**/*.{ts,tsx,cjs,js,mjs}"],
    rules: { "@typescript-eslint/no-explicit-any": "off", "@typescript-eslint/no-require-imports": "off" },
  },
];

export default eslintConfig;

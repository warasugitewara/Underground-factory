import { defineConfig } from "vite-plus";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { sitePages } from "./src/site/plugin";

export default defineConfig({
  plugins: [svelte(), sitePages()],
  base: process.env.BASE_PATH ?? "/",
  test: {
    include: ["src/**/*.test.ts"],
  },
  fmt: {
    ignorePatterns: ["docs/**", ".superpowers/**", "dist/**"],
  },
  lint: {
    options: { typeAware: true, typeCheck: true },
    ignorePatterns: ["dist/**"],
  },
});

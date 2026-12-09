import { defineConfig } from "vite-plus";
import { svelte } from "@sveltejs/vite-plugin-svelte";

export default defineConfig({
  plugins: [svelte()],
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

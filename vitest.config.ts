import { defineConfig } from 'vitest/config'

// Pure logic only for now (src/lib), imported with plain relative paths, so the `#/` tsconfig
// alias isn't needed here. No DOM: add `environment: 'jsdom'` per-file with a
// `// @vitest-environment jsdom` docblock if a future test needs to render a component.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', '.cursor/skills/**/*.test.mjs'],
  },
})

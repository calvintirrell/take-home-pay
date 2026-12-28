/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { addContentSecurityPolicy } from './src/build/csp.ts'

/** Writes the Content-Security-Policy into the built page (see src/build/csp.ts). */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'thp-content-security-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: (html) => addContentSecurityPolicy(html),
    },
  }
}

// `base` must match the GitHub Pages subpath: https://calvintirrell.github.io/take-home-pay/
// In dev the base is irrelevant; in the production build it rewrites asset URLs.
export default defineConfig({
  base: '/take-home-pay/',
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    // Many tests draw the whole app; on a busy machine the default 5 seconds is
    // not always enough. A hang is still caught, just later.
    testTimeout: 20000,
  },
})

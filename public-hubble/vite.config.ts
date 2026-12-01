import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { sentryVitePlugin } from '@sentry/vite-plugin'
// The release version comes from the build (APP_VERSION, the release PR title); the root
// package.json only holds the 0.0.0 placeholder for local builds.
import { appVersion } from '@cafe/shared-web/vite.version.js'
import { version as packageVersion } from '../package.json'

const version = appVersion(packageVersion)

// https://vite.dev/config/
export default defineConfig({
  build: {
    sourcemap: true,
  },
  plugins: [
    react(),
    tailwindcss(),
    sentryVitePlugin({
      org: process.env.SENTRY_ORG,
      project: 'community-cafe-public-hubble',
      release: { name: `community-cafe-public-hubble@${version}` },
      sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
      // Only active when uploading source maps in CI (both token and org present).
      disable: !process.env.SENTRY_AUTH_TOKEN || !process.env.SENTRY_ORG,
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
})

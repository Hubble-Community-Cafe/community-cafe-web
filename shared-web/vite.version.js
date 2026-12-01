// The app version for the frontends' Vite configs (Sentry release names and __APP_VERSION__). Plain
// JavaScript on purpose: Vite loads an app's vite.config.ts through Node, and Node does not strip
// TypeScript inside node_modules (where the workspace link lives).

/**
 * The release version is the release PR title (`vX.Y.Z`), which CI passes to the Docker build as
 * APP_VERSION. The root package.json only holds the 0.0.0 placeholder, used for local builds.
 * @param {string} packageVersion the root package.json version
 * @param {Record<string, string | undefined>} [env] defaults to process.env
 * @returns {string}
 */
export function appVersion(packageVersion, env = process.env) {
  return env.APP_VERSION || packageVersion
}

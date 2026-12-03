/**
 * Pure planning step for `dev.mjs sync`. Given a snapshot of the workspace,
 * returns the ordered list of actions that brings it to the desired state:
 * dependencies installed, every buildable app built from its current
 * sources, and one live preview server per app that is not paused.
 *
 * @typedef {{ type: 'install' }
 *   | { type: 'build', app: string }
 *   | { type: 'start', app: string }
 *   | { type: 'stop', app: string, reason: string }} Action
 *
 * @param {object} snapshot
 * @param {string[]} snapshot.apps buildable app names
 * @param {{ current: string, saved: string | null, ready: boolean }} snapshot.install
 * @param {Record<string, { current: string, saved: string | undefined, distExists: boolean }>} snapshot.builds
 * @param {string[]} snapshot.liveServers apps with a live preview server
 * @param {string[]} snapshot.paused apps the user stopped on purpose
 * @returns {Action[]}
 */
export function planSync({ apps, install, builds, liveServers, paused }) {
  /** @type {Action[]} */
  const actions = [];
  const buildable = [...apps].sort();
  const live = new Set(liveServers);
  const pausedSet = new Set(paused);

  if (!install.ready || install.current !== install.saved) actions.push({ type: 'install' });

  for (const app of buildable) {
    const b = builds[app];
    if (!b || !b.distExists || b.current !== b.saved) actions.push({ type: 'build', app });
  }

  for (const app of [...live].sort()) {
    if (!buildable.includes(app)) actions.push({ type: 'stop', app, reason: 'no longer a buildable app' });
    else if (pausedSet.has(app)) actions.push({ type: 'stop', app, reason: 'paused' });
  }

  for (const app of buildable) {
    if (!live.has(app) && !pausedSet.has(app)) actions.push({ type: 'start', app });
  }

  return actions;
}

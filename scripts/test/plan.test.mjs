import { describe, expect, it } from 'vitest';
import { planSync } from '../lib/plan.mjs';

const fresh = { current: 'a', saved: 'a', distExists: true };
const installed = { current: 'i', saved: 'i', ready: true };

describe('planSync', () => {
  it('does nothing when everything is installed, built and served', () => {
    expect(planSync({ apps: ['app-1'], install: installed, builds: { 'app-1': fresh }, liveServers: ['app-1'], paused: [] })).toEqual([]);
  });

  it('installs, builds and starts a brand-new app', () => {
    expect(
      planSync({
        apps: ['app-1', 'app-3'],
        install: { current: 'j', saved: 'i', ready: true },
        builds: { 'app-1': fresh, 'app-3': { current: 'x', saved: undefined, distExists: false } },
        liveServers: ['app-1'],
        paused: [],
      }),
    ).toEqual([{ type: 'install' }, { type: 'build', app: 'app-3' }, { type: 'start', app: 'app-3' }]);
  });

  it('installs when node_modules is missing even if the stamp matches', () => {
    expect(planSync({ apps: [], install: { ...installed, ready: false }, builds: {}, liveServers: [], paused: [] })).toEqual([{ type: 'install' }]);
  });

  it('only rebuilds when sources changed and the server is alive', () => {
    expect(
      planSync({ apps: ['app-1'], install: installed, builds: { 'app-1': { ...fresh, current: 'b' } }, liveServers: ['app-1'], paused: [] }),
    ).toEqual([{ type: 'build', app: 'app-1' }]);
  });

  it('rebuilds when dist was deleted', () => {
    expect(planSync({ apps: ['app-1'], install: installed, builds: { 'app-1': { ...fresh, distExists: false } }, liveServers: ['app-1'], paused: [] })).toEqual([
      { type: 'build', app: 'app-1' },
    ]);
  });

  it('restarts a dead server without rebuilding', () => {
    expect(planSync({ apps: ['app-1'], install: installed, builds: { 'app-1': fresh }, liveServers: [], paused: [] })).toEqual([
      { type: 'start', app: 'app-1' },
    ]);
  });

  it('keeps paused apps stopped and stops a paused app that is still running', () => {
    expect(planSync({ apps: ['app-1', 'app-2'], install: installed, builds: { 'app-1': fresh, 'app-2': fresh }, liveServers: ['app-2'], paused: ['app-1', 'app-2'] })).toEqual([
      { type: 'stop', app: 'app-2', reason: 'paused' },
    ]);
  });

  it('stops servers of apps that are no longer buildable', () => {
    expect(planSync({ apps: [], install: installed, builds: {}, liveServers: ['gone'], paused: [] })).toEqual([
      { type: 'stop', app: 'gone', reason: 'no longer a buildable app' },
    ]);
  });

  it('orders actions deterministically: install, builds, stops, starts', () => {
    const actions = planSync({
      apps: ['b', 'a'],
      install: { ...installed, saved: null },
      builds: {},
      liveServers: ['zombie'],
      paused: [],
    });
    expect(actions.map((a) => `${a.type}:${a.app ?? ''}`)).toEqual(['install:', 'build:a', 'build:b', 'stop:zombie', 'start:a', 'start:b']);
  });
});

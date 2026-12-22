'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { arrange, registerLoadOrder } = require('../lib/loadOrder');

const GAME = 'kingdomsofamalurrereckoning';
const ids = (entries) => entries.map((entry) => entry.id);
const byName = (a, b) => a.toUpperCase() < b.toUpperCase() ? -1 : 1;

async function setup(t, mods) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'amalur-order-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const staging = path.join(root, 'staging');
  const gamePath = path.join(root, 'game');
  for (const [id, { files }] of Object.entries(mods)) {
    for (const file of files) {
      const target = path.join(staging, id, file);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, JSON.stringify({ scripts: [{ trigger: 'x', path: `${id}:${path.basename(file)}` }] }));
    }
  }
  const profile = { id: 'p', gameId: GAME, modState: Object.fromEntries(Object.keys(mods).map((id) => [id, { enabled: true }])) };
  const state = {
    settings: { gameMode: { discovered: { [GAME]: { path: gamePath } } } },
    persistent: {
      profiles: { p: profile, other: { id: 'other', gameId: 'skyrim' } },
      loadOrder: {},
      mods: { [GAME]: Object.fromEntries(Object.entries(mods).map(([id, mod]) => [id, { id, installationPath: id, type: '', ...mod }])) },
    },
  };
  const dispatched = [];
  let order;
  let merger;
  const { prepare } = registerLoadOrder({
    api: { store: { getState: () => state, dispatch: (action) => dispatched.push(action) } },
    registerLoadOrder: (info) => { order = info; },
    registerMerge: (match, merge, modType) => { merger = { match, merge, modType }; },
  }, GAME, {
    fs: { readdirAsync: fs.readdir, writeFileAsync: fs.writeFile },
    util: { sortMods: async (gameId, list) => list, renderModName: (mod) => mod.id.toUpperCase() },
    selectors: { installPathForGame: () => staging, activeProfile: () => profile },
    actions: { setDeploymentNecessary: (gameId, necessary) => ({ gameId, necessary }) },
  });

  // What Vortex 2.8.1 and 2.12.0 do: modMerging.ts, then modActivation.ts, which deploys the
  // originals as well and lets the merged folder win on identical paths.
  async function deploy() {
    await prepare('p');
    const merged = path.join(staging, '__merged');
    await fs.rm(merged, { recursive: true, force: true });
    const match = merger.match({ id: GAME });
    const copied = new Set();
    const deployed = new Map();
    for (const id of Object.keys(mods).filter((key) => profile.modState[key].enabled)) {
      for (const file of mods[id].files) {
        const source = path.join(staging, id, file);
        const target = path.join(gamePath, file).toLowerCase();
        if (!mods[id].fileOverrides?.some((item) => path.join(gamePath, item).toLowerCase() === target)) deployed.set(file.toLowerCase(), [file, source]);
        if (!match.filter(source)) continue;
        for (const base of match.baseFiles([])) {
          if (copied.has(base.out)) continue;
          copied.add(base.out);
          await fs.mkdir(path.dirname(path.join(merged, base.out)), { recursive: true });
          await fs.copyFile(base.in, path.join(merged, base.out));
        }
        await merger.merge(source, merged);
      }
    }
    for (const name of await fs.readdir(path.join(merged, 'mods')).catch(() => [])) {
      const file = path.join('mods', name);
      deployed.set(file.toLowerCase(), [file, path.join(merged, file)]);
    }
    // The framework: files directly in mods/, in NTFS name order, running each script it lists.
    const names = [...deployed.values()].filter(([file]) => path.dirname(file) === 'mods' && file.includes('.json'));
    const scripts = [];
    for (const [, source] of names.sort((a, b) => byName(a[0], b[0]))) {
      scripts.push(...JSON.parse(await fs.readFile(source, 'utf8')).scripts.map((script) => script.path));
    }
    return { scripts, files: [...deployed.values()].map(([file]) => file) };
  }
  // Vortex stores a changed order, then calls serializeLoadOrder
  async function drag(list) {
    const previous = state.persistent.loadOrder.p || [];
    state.persistent.loadOrder.p = list;
    await order.serializeLoadOrder(list, previous);
  }
  return { state, profile, dispatched, order, merger, prepare, deploy, drag, gamePath };
}

const manifest = (name) => path.join('mods', name);
const MODS = {
  zeta: { files: [manifest('alpha.json')] },
  reforged: { files: [manifest('book.json'), manifest('Transmog.json'), path.join('mods', 'Book', 'book.lua')] },
  console: { files: [manifest('f2Console.json')] },
  video: { files: [path.join('data', 'logo.bik')] },
};

test('arrange keeps the framework order until the user changes it, then puts new mods last', () => {
  const mods = ['a', 'b', 'c'].map((id) => ({ id }));
  assert.equal(arrange([], mods), mods);
  assert.equal(arrange(['a', 'c'], mods), mods, 'a mod enabled later takes its default place');
  assert.deepEqual(ids(arrange(['c', 'gone', 'a'], mods)), ['c', 'a', 'b']);
});

test('without a user order, deployment is unchanged', async (t) => {
  const { order, drag, deploy, dispatched } = await setup(t, MODS);
  const list = await order.deserializeLoadOrder();
  assert.deepEqual(ids(list), ['zeta', 'reforged', 'console'], 'only framework mods, in file name order');
  assert.equal(list[0].name, 'ZETA');
  await drag(list);
  assert.deepEqual(dispatched, [], 'first display must not ask for a deployment');
  const { scripts, files } = await deploy();
  assert.deepEqual(scripts, ['zeta:alpha.json', 'reforged:book.json', 'console:f2Console.json', 'reforged:Transmog.json']);
  assert.ok(files.every((file) => !/\d{3}-/.test(file)));
});

test('a moved mod loads where the user put it, each script once, and moving back restores the original files', async (t) => {
  const { order, drag, deploy, dispatched } = await setup(t, MODS);
  const list = await order.deserializeLoadOrder();
  await drag(list);
  await drag([list[1], list[2], list[0]]);
  assert.deepEqual(dispatched, [{ gameId: GAME, necessary: true }]);
  assert.deepEqual(ids(await order.deserializeLoadOrder()), ['reforged', 'console', 'zeta']);
  const { scripts, files } = await deploy();
  assert.deepEqual(scripts, ['reforged:book.json', 'reforged:Transmog.json', 'console:f2Console.json', 'zeta:alpha.json']);
  assert.ok(files.includes(manifest('001-book.json')) && files.includes(path.join('mods', 'Book', 'book.lua')));
  await drag(list);
  const restored = await deploy();
  assert.equal(restored.scripts[0], 'zeta:alpha.json');
  assert.ok(restored.files.every((file) => !/\d{3}-/.test(file)));
});

test('disabled mods leave the order and its deployment', async (t) => {
  const { order, drag, deploy, profile } = await setup(t, MODS);
  const list = await order.deserializeLoadOrder();
  await drag([list[2], list[1], list[0]]);
  profile.modState.reforged.enabled = false;
  assert.deepEqual(ids(await order.deserializeLoadOrder()), ['console', 'zeta']);
  assert.deepEqual((await deploy()).scripts, ['console:f2Console.json', 'zeta:alpha.json']);
});

test('two mods with the same manifest: only the winner of Vortex\'s conflict rules loads', async (t) => {
  const mods = () => ({ a: { files: [manifest('same.json')] }, b: { files: [manifest('Same.json')] }, c: { files: [manifest('aaa.json')] } });
  const reversed = async (host) => host.drag((await host.order.deserializeLoadOrder()).reverse());
  const rules = await setup(t, mods());
  await reversed(rules);
  assert.deepEqual((await rules.deploy()).scripts, ['b:Same.json', 'c:aaa.json']);

  const override = mods();
  const host = await setup(t, override);
  // Vortex records a per-file choice on the mod that gives way, as a path in the game folder
  host.state.persistent.mods[GAME].b.fileOverrides = [path.join(host.gamePath, 'mods', 'Same.json')];
  override.b.fileOverrides = [manifest('Same.json')];
  await reversed(host);
  assert.deepEqual((await host.deploy()).scripts, ['a:same.json', 'c:aaa.json']);
});

test('other games are left alone', async (t) => {
  const { merger, prepare, order, profile } = await setup(t, MODS);
  assert.equal(merger.modType, '');
  assert.equal(merger.match({ id: 'skyrim' }), undefined);
  await prepare('other');
  profile.gameId = 'skyrim';
  assert.deepEqual(await order.deserializeLoadOrder(), []);
});

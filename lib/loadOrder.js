'use strict';

// The Load Order page for Mod Framework mods. The framework reads mods/ in file name order
// (std::filesystem::directory_iterator on NTFS), so once the user changes the order, each
// deployment puts numbered copies of the manifests in Vortex's merged folder. Staged mods
// and their Lua files are never renamed.
const path = require('path');

const EMPTY_MANIFEST = '{"scripts":[]}';
const upper = (left, right) => {
  const [a, b] = [left.toUpperCase(), right.toUpperCase()];
  return a < b ? -1 : a > b ? 1 : 0;
};

// mods: in the framework's own order. That order is kept until the user changes it;
// afterwards, newly enabled mods load last.
function arrange(savedIds, mods) {
  const known = savedIds.filter((id) => mods.some((mod) => mod.id === id));
  const untouched = mods.filter((mod) => known.includes(mod.id)).every((mod, i) => mod.id === known[i]);
  if (untouched) return mods;
  return [...known.map((id) => mods.find((mod) => mod.id === id)), ...mods.filter((mod) => !known.includes(mod.id))];
}

// winners: lower-case manifest name -> id of the mod whose copy is deployed
function numbered(order, winners) {
  return order.flatMap((mod, index) => mod.manifests
    .filter((name) => winners.get(name.toLowerCase()) === mod.id)
    .map((name) => ({
      in: path.join(mod.directory, name),
      out: path.join('mods', `${String(index + 1).padStart(3, '0')}-${name}`),
    })));
}

function registerLoadOrder(context, gameId, { fs, util, selectors, actions }) {
  const { api } = context;
  const state = () => api.store.getState();
  let copies = [];
  let originals = new Set();

  // Enabled mods with manifests, in the framework's own order
  async function frameworkMods(profile) {
    const staging = selectors.installPathForGame(state(), gameId);
    const mods = [];
    for (const mod of Object.values(state().persistent.mods?.[gameId] || {})) {
      // Other mod types deploy separately and never reach this merge.
      if (!profile.modState?.[mod.id]?.enabled || !mod.installationPath || mod.type) continue;
      const directory = path.join(staging, mod.installationPath, 'mods');
      let names = [];
      try { names = await fs.readdirAsync(directory); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      // Same case-sensitive test as the framework.
      const manifests = names.filter((name) => name.includes('.json')).sort(upper);
      if (manifests.length) mods.push({ id: mod.id, mod, directory, manifests });
    }
    return mods.sort((a, b) => upper(a.manifests[0], b.manifests[0]));
  }

  const ordered = (profile, mods) => {
    const saved = state().persistent.loadOrder?.[profile.id];
    return arrange(Array.isArray(saved) ? saved.map((entry) => entry.id) : [], mods);
  };

  async function prepare(profileId) {
    const profile = state().persistent.profiles[profileId];
    if (profile?.gameId !== gameId) return;
    copies = [];
    originals = new Set();
    const mods = await frameworkMods(profile);
    const order = ordered(profile, mods);
    if (order === mods) return;
    // Two mods can ship the same manifest: keep the winner of Vortex's conflict rules.
    const gamePath = state().settings.gameMode.discovered[gameId].path;
    const winners = new Map();
    for (const { id } of await util.sortMods(gameId, mods.map((entry) => entry.mod), api)) {
      const { mod, manifests } = mods.find((entry) => entry.id === id);
      const yielded = (mod.fileOverrides || []).map((file) => file.toLowerCase());
      for (const name of manifests) {
        if (!yielded.includes(path.join(gamePath, 'mods', name).toLowerCase())) winners.set(name.toLowerCase(), id);
      }
    }
    copies = numbered(order, winners);
    originals = new Set(mods.flatMap((entry) => entry.manifests.map((name) => path.join(entry.directory, name).toLowerCase())));
  }

  // Always answer for this game: Vortex only clears its merged folder when a merge applies,
  // so numbered copies would otherwise outlive a return to the default order.
  context.registerMerge((game) => game.id === gameId ? {
    baseFiles: () => copies,
    filter: (file) => originals.has(file.toLowerCase()),
  } : undefined,
  // Vortex has already copied baseFiles. It still deploys the originals, which would run every
  // script twice, so an empty manifest takes their place.
  (file, mergeDirectory) => fs.writeFileAsync(path.join(mergeDirectory, 'mods', path.basename(file)), EMPTY_MANIFEST), '');

  context.registerLoadOrder({
    gameId,
    toggleableEntries: false,
    // Vortex's stored order is the only copy.
    clearStateOnPurge: false,
    usageInstructions: 'Drag Mod Framework mods to set the order they load in, then deploy. Mods lower in the list '
      + 'load later: when two scripts change the same thing, the lower one normally wins. For JSON patches to the same '
      + 'game code, the upper one normally wins, because the second no longer finds the code it looks for. '
      + 'PAK, video and ReShade mods are not listed: choose their winner with Vortex\'s conflict rules. '
      + 'Once you change the order, manifests in the game\'s mods folder are numbered copies: edit them in the mod\'s staging folder.',
    validate: async () => undefined,
    deserializeLoadOrder: async () => {
      const profile = selectors.activeProfile(state());
      if (profile?.gameId !== gameId) return [];
      return ordered(profile, await frameworkMods(profile))
        .map(({ id, mod }) => ({ id, modId: id, name: util.renderModName(mod), enabled: true }));
    },
    // Vortex stores the order itself; only a move needs a new deployment.
    serializeLoadOrder: async (current, previous) => {
      const shared = (list, other) => list.map((entry) => entry.id).filter((id) => other.some((entry) => entry.id === id));
      if (shared(current, previous).join('\n') !== shared(previous, current).join('\n')) {
        api.store.dispatch(actions.setDeploymentNecessary(gameId, true));
      }
    },
  });

  return { prepare };
}

module.exports = { arrange, registerLoadOrder };

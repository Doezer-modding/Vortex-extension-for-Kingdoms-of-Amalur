# Changelog

## 1.3.0 — Load Order

- Add a **Load Order** page for Mod Framework mods. Drag mods to set the order they load in, then deploy. Until you change the order, deployment is the same as before.

## 1.2.0

- Prototype **Assistant** page: ask an AI model about crashes and mod conflicts with your own API key (Anthropic or OpenAI-compatible). It sends the mod list and, for some analyses, the end of `vortex.log` and of the newest logs in the game folder, only when you click, and shows the request first.

## 1.1.0 — Advanced Configurator and DXVK in Essentials

- Add **Advanced Configurator** (Nexus mod 111) as an optional download in Amalur Essentials, with a short usage guide (F1 menu, free camera, dinput8.dll conflict with Mod Framework).
- Add **DXVK** as an optional manual tool: Essentials detects a DXVK `d3d11.dll`/`dxgi.dll` beside `koa.exe`, opens the official releases page, and explains how to install, verify and remove it.
- Install NativeCore (Nexus mod 102) and similar bundles: DLLs in `mods/<Name>/` are accepted when a manifest sits directly in `mods/`. Nested manifests, and nested DLLs without such a manifest, are still rejected.
- Add a "How to use" section to those two cards, and regression tests for the new checks and the Advanced Configurator archive layout.

## 1.0.4 — Adjacent documentation

- Ignore common document and image files beside mod payloads regardless of filename, including PACKAGE-STATUS.txt, release notes, PDFs and cover images.
- Preserve resources inside explicit data, mods and shader folders, plus unlabelled companion resources in DLL-loader packages.
- Keep rejecting malformed JSON, unsafe paths, executables and ambiguous variants. Downloaded archives are unchanged.
- Add regression coverage for loose and wrapped packages, framework mods, presets, optional components and runtime resources.

## 1.0.3 — Nexus listing metadata

- Add numerical Nexus game ID `3428` to `info.json`, as required by the updated extension listing process.
- Validate that the ID is included in the packaged extension and update Nexus upload instructions. GitHub review requests are no longer required.

## 1.0.2 — Mod archive compatibility

- Offer optional-component selection for archives with main files and clearly named optional folders, including No-Intro Fix's Optional Openings Removal.
- Skip installation/instruction documents and tutorial images outside game payload folders, while preserving data and shader textures.
- Add regression tests for No-Intro Fix and documentation filtering. Invalid framework JSON remains rejected for the mod author to fix.

## 1.0.1 — Packaging compliance

- Use an official Steam screenshot as the required text-free 640×360 `gameart.png` thumbnail.
- Match `info.json.name` to the game's display name.
- Shorten the README to installation, supported mods, Essentials and troubleshooting.
- Verify the published ZIP against the official packaging and testing guides.

## 1.0.0 — Initial release

Vortex support for **Kingdoms of Amalur: Re-Reckoning** on Windows, including Fatesworn installations.

- Discover Steam, GOG and Epic installations, with manual game-folder selection when needed.
- Install replacement PAKs, data and video replacements, Mod Framework packages, Lua scripts, and ReShade presets while preserving their intended game-relative paths.
- Support wrapped archives and KOA Reforged packages; handle framework script references without rewriting manifests.
- Require Mod Framework 1.4 or newer for framework mods. Independent PAK, video and ReShade packages remain independent of the framework.
- Provide **Amalur Essentials** for framework runtime checks and optional Save Editor, F2 Console and No Logos recommendations, with status badges, expandable details and automatic refresh after relevant changes.
- Download current Nexus files through Vortex, with an in-app file picker when needed. Nexus account and author permissions determine whether browser authorization is required.
- Install user-downloaded remaster Save Editor 3.x as a standalone tool in `<game>/tools/KoAR.SaveEditor/`, preserve its companion files, link it in Dashboard > Tools, and retain a backup when updating.
- Handle duplicate saved extension entries from manual ZIP upgrades without deleting the shared installation folder.
- Reject unsafe paths, ambiguous variants, incompatible packages and unrelated executable/save archives. Delegate scripted FOMOD packages to Vortex.
- Use Vortex staging, conflict rules, deployment and purge for mods. PAK conflicts are resolved as whole files; internal assets are not merged.

### Installation

Requires **Vortex 1.9 or newer** and the PC remaster; the original 2012 Reckoning is not supported.

Drop `game-kingdomsofamalurrereckoning-1.0.1.zip` into **Extensions**, restart Vortex, then manage Re-Reckoning from **Games**. Use **Amalur Essentials** to review the setup and download optional additions.

Mod Framework, Save Editor and recommended mods are downloaded separately from their authors. No third-party mod, tool or game binaries are bundled.

### Validation

136 automated tests cover archive installation, dependencies, runtime checks, downloads, standalone tool installation, backups and rollback, page actions, and the packaged extension. GitHub Actions validates and builds on Windows and Linux with Node.js 22 and 24.

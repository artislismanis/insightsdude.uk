# insightsdude.uk

For framework architecture (cascade, override resolution, security model, etc.), read [Cascade Resolution](https://github.com/artislismanis/eleventy-plugin-themer/blob/main/packages/core/README.md#cascade-resolution) and the other READMEs of the plugin — this file covers integration only.

## Project shape

This is an Eleventy site that consumes the `@eleventy-plugin-themer` framework as a black box. The plugin owns theming, cascade, and build integration; this repo owns content, overrides, deployment, and project-level tooling.

**Repo boundary:** This repo and the plugin repo are independent. The only coupling is the published-package consumption. Dev-time configs (ESLint, Stylelint, Prettier, Vitest) are deliberately **not** shared — each repo owns its own tooling end-to-end. The two setups can borrow good patterns from each other and stay roughly aligned, but unifying them (e.g. by exporting "configs" from the plugin) is out of scope. Don't propose it.

Pieces:

- `content/` — site content (pages, posts, `_data/`)
- `overrides/` — theme overrides (`layouts/`, `styles/`, `scripts/`, `features/`, `lib/`)
- `public/` — static passthrough assets
- `__tests__/` — Vitest suite (build smoke, front-matter schema, output sanity, plugin wiring)
- `eleventy.config.mjs` — the integration: calls `themer.eleventyPlugin()` from `createThemerProject` (core) and registers `eleventyPluginThemerVite` (build adapter)
- `scripts/deploy.mjs` — AWS S3 + Amplify deployment

For how the override cascade works under the hood, see [Cascade Resolution](https://github.com/artislismanis/eleventy-plugin-themer/blob/main/packages/core/README.md#cascade-resolution).

## Common commands

```bash
npm run dev        # dev server with HMR
npm run build      # clean + production build
npm run serve      # serve _site/
npm test           # Vitest suite (builds the site first, via global setup)

npm run lint       # format + js + css + md
npm run lint:md    # markdownlint only (content authoring)
npm run lint:md:fix

npm run deploy        # deploy to AWS (main only)
npm run deploy:dry    # show what would change (main only, needs a built _site/)
npm run deploy:force  # deploy from any branch
```

Run `npm run build` before any deploy command. Deploy uploads `_site/` as it stands, and after `npm run dev` it can hold drafts.

`deploy:force` on any git branch goes to the `AMPLIFY_BRANCH_NAME` target (default `main`). It replaces what is there and deletes files missing from `_site/`.

Every deploy also deletes files outside the target that start with its name. With the target `main`, that takes in `main-old/` and `main.zip`.

## Integration patterns

### Where the plugin and theme come from

Both come from npm on semver ranges: `@eleventy-plugin-themer/core` and `/build-vite`, and `eleventy-theme-aurora`. The committed `package-lock.json` pins the exact versions that clean installs (CI included) fetch.

To **iterate on aurora locally** (the override→promote workflow), symlink the sibling checkout over the installed copy:

```bash
cd ../theme-aurora && npm link            # once, registers the global link
cd ../insightsdude.uk && npm link eleventy-theme-aurora
```

Re-run `npm link eleventy-theme-aurora` after any `npm install` (install restores the npm copy).

To ship aurora changes: publish a new version of the theme, then bump the range in `package.json`. Run `npm install eleventy-theme-aurora@^X.Y.Z` so `package-lock.json` changes with it, as `npm ci` fails on a mismatch.

### Theme configuration

User-facing theme config lives in the default export of `theme.config.mjs` (project root, **not** `content/_data` — a `theme.*` file in the Eleventy data dir would be auto-loaded as a second `theme` global and duplicate array keys like social links). The plugin validates it against the theme's declared schema — unknown top-level keys throw. Inner shapes are unconstrained, so themes can evolve their config without breaking the starter.

The default export is empty (`defineThemeConfig({})`), so the palette, footer format and toggles come from aurora's defaults. Add keys only to diverge from the theme.

### Adding a page or post

1. Create a markdown or `.njk` file under `content/` (or `content/posts/` for blog posts).
2. Front-matter sets navigation + features. Layout names are bare filenames (`post.njk`), not `layouts/`-prefixed paths. Posts inherit `layout` and `tags` from `content/posts/posts.11tydata.js`, so a post only needs its own metadata:

   ```yaml
   ---
   title: My Post
   description: One line for meta description and the feed.
   date: 2026-08-30
   tags:
     - musings
   features:
     - code-highlighting
   ---
   ```

3. Feature names in the `features` list are validated against features actually available in the cascade (theme + overrides). Schema lives in `content/_data/eleventyDataSchema.js` and pulls from the plugin.
4. Add `draft: true` to the front-matter to leave a post out of a build. `npm run dev` still shows it, with `(draft)` after the title.

### Overriding a layout, style, script, or feature

Place the file at the matching path under `overrides/`. The plugin's cascade picks the override automatically — no registration needed.

**`overrides/README.md` is the reference** for the paths and the resolution rules for each resource type. It sits next to the thing it describes, so read it there rather than trusting a copy here. `theme.config.mjs` carries a shorter version of the same list in its header comment.

### Build optimizations

Configured in `eleventy.config.mjs` under `optimizations`. Keep `preserveNonHtml` before `validateLinks`, so the restored files (`feed.xml`, `sitemap.xml`, `robots.txt`) exist when links are checked.

PurgeCSS safelist patterns merge from three layers — see `README.md` for the merge rules.

### Integration sanity check

`eleventyPluginThemerVite` emits `[themer/build-vite x.y.z] integration check: OK` on startup. Warnings appear if Node, Vite, or `@11ty/eleventy-plugin-vite` versions are outside the plugin's declared peer ranges. Treat warnings as actionable — they usually predict a runtime break.

## Key files

| File                                  | Purpose                                                                           |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| `eleventy.config.mjs`                 | Plugin registration, optimizations, dirs                                          |
| `theme.config.mjs`                    | Theme constants + presentation overrides (validated vs schema)                    |
| `content/_data/site.mjs`              | Site identity + theme-agnostic data (social/analytics/branding/comments/features) |
| `content/_data/eleventyDataSchema.js` | Front-matter validation (re-exports `themerDataSchema`)                           |

## Conventions

- **Indentation: tabs (width 2).** `.editorconfig` and Prettier agree. Markdown is space-indented.
- **`lint:js` echoes a success line.** ESLint prints nothing on a clean run, which reads as "did it even run?". The script appends `&& echo "✓ ESLint: no problems"` so a passing run is visible. Don't swap this for a `DEBUG=eslint:*` flag — that's an ESLint-private namespace and it needs `cross-env` to be portable.
- **Husky pre-commit runs `lint-staged`.** The `prepare` script installs the hook on `npm install`, so Prettier and markdownlint (`--fix`) rewrite staged files before they are committed. If a commit reformats files unexpectedly, that's this.
- **Markdown lint rules** are relaxed for content-author ergonomics (no MD013/MD033).
- **Lightweight Vitest suite** at `__tests__/` covers build smoke, plugin wiring, content front-matter schema validation, and output sanity. Run with `npm test`.

## Dependencies & security

- **Node 26 LTS.** Change `.nvmrc`, `engines` and the devcontainer image together. CI reads `.nvmrc`.
- **`dependencies` vs `devDependencies`.** `dependencies` is everything needed to produce `_site/` or ship it: Eleventy and its plugins, themer, aurora, the Vite/PostCSS/Sass chain, `del-cli`, and the deploy path (`@aws-sdk/*`, `s3-sync-client`, `dotenv`, `git-branch`). `devDependencies` is everything only a person working on the repo needs: linters, formatters, Vitest, `husky`, `lint-staged`, `serve`, `unlighthouse`. `npm ci --omit=dev` must still build the site, so check it when you add a package.
- **`prepare` is `husky || true`** so `npm ci --omit=dev` doesn't fail. npm runs `prepare` on every install, and `husky` isn't there in a production install.
- **Auditing.** The CI gate deliberately audits the **whole** tree at `--audit-level=high`: dev tooling runs on developer machines and in CI with repo access, so it is in scope. Use `npm audit --omit=dev` as a triage question — "does this advisory reach the built site?" — not as the gate.
- **`overrides` in `package.json`** patch security holes in packages that other packages pull in. Before you drop one, install without it and run `npm audit`. Never run `npm audit fix --force`: it moves `unlighthouse` and `markdownlint-cli2` back by several versions.
- **Leave `js-yaml` 3 under `gray-matter`.** `gray-matter` calls `safeLoad()`, which `js-yaml` 4 removed. Forcing 4 breaks the build.

## When in doubt

- Plugin internals → read [the plugin repo](https://github.com/artislismanis/eleventy-plugin-themer/blob/main/AGENTS.md)
- This repo's structure → read `README.md`
- Don't reach into the plugin's internal modules. Only `@eleventy-plugin-themer/core` and `/build-vite` (plus their documented subpaths) are stable surfaces.

# Pinpoint's docs site

The docs in `docs/*.md` and the learning cards in `learning-log.md`, as a website, built with Astro's Starlight in a design of Pinpoint's own ([STYLES.md](STYLES.md), argued in `docs/m6-docs-design.md`). The docs are written once, in `docs/`; this folder only shows them.

It sits outside Pinpoint's npm workspaces: it needs Node.js 22.12 or later, and installing Pinpoint never installs it.

| Command, in this folder | What it does |
|---|---|
| `npm install` | Installs Astro and Starlight |
| `npm run dev` | Makes the pages from `docs/`, then serves the site at <http://localhost:4321>, reloading on change |
| `npm run build` | Makes the pages, then the finished site in `dist/`, with its search index |
| `npm test` | Tests the sync's decisions: where each link lands, which part is a card, what each layer says |

Without Node.js 22, the same in Docker, from the repository's root:

```
docker run --rm -v "$PWD:/repo" -w /repo/site node:24-bookworm-slim sh -c "npm install && npm run build"
```

`npm run sync` (part of `dev` and `build`) writes `src/content/docs/`, `src/data/` and `public/md/`; they are not kept in git and are never edited by hand.

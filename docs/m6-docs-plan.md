# M6: how Pinpoint's docs site could be arranged (a proposal)

Written 29 Dec 2026, from the research M6 asks for first (D-144, D-146). Nothing here is built yet: it is for the user to decide on. Not part of the docs page.

## What the research says

1. **Four kinds of page, kept apart.** The Diátaxis framework, used by Canonical (Ubuntu), and reported by Cloudflare and Gatsby, sorts every page by what the reader needs at that moment ([diataxis.fr](https://diataxis.fr/), [Canonical](https://ubuntu.com/blog/diataxis-a-new-foundation-for-canonical-documentation)):
   - **Tutorials**, for learning: one guided path to one result.
   - **How-to guides**, for a goal: the steps for one task, for someone who already knows the basics.
   - **Reference**, for looking things up: every setting, command and option, complete and dry.
   - **Explanation**, for understanding: why it works the way it does.
   A page that mixes two kinds serves neither well: a how-to that stops to explain loses the person in a hurry, and an explanation full of steps loses the person trying to understand.
2. **The quickstart comes first, with one result.** Developer-docs guides agree the first page a newcomer tries is the quickstart, and that it should end at one result they can see: here, their own comment pinned to their own app. Anything optional comes after ([Mintlify](https://www.mintlify.com/library/developer-documentation-best-practices), [quick-start guides](https://www.mintlify.com/library/quick-start-guides-for-software-products)). Time it on a clean machine; a common target is under 15 minutes.
3. **Arranged by the reader's questions, not the product's parts.** Stripe's docs are praised for answering questions in the order a developer asks them, not by the company's own structure; Supabase rebuilt its docs on that model ([Moesif's teardown of Stripe](https://www.moesif.com/blog/best-practices/api-product-management/the-stripe-developer-experience-and-docs-teardown/), [Supabase](https://supabase.com/blog/new-supabase-docs-built-with-nextjs)).

## What a great docs site has (researched 29 Dec 2026)

The arrangement above says where each page goes. This list says what the site itself must do, from the best-regarded docs sites and studies of them. Both builders in the comparison are scored on it.

| # | The site | Seen on, or found by |
|---|---|---|
| 1 | **The first page reaches a result fast.** The best sites get a reader to one working thing within minutes; the worst open with the company, or with account and set-up steps before anything runs. | An audit of 30 docs sites ([Liora, 2026](https://dev.to/liora_22/i-audited-30-developer-documentation-sites-heres-what-the-best-ones-do-differently-5f2a)) |
| 2 | **Search is the main way in, always in view, with a key to open it.** Most developers search docs instead of browsing them. A good result is the answer itself, a heading inside a page, not only the page's name. | [Framer's docs-design guide](https://framerwebsites.com/blog/documentation-site-design), the same audit |
| 3 | **A menu on the left that stays while scrolling**, grouped, with the page you are on marked, and only one level marked at a time. | Astro and Tailwind; [Fern's fixes](https://buildwithfern.com/post/ui-fixes) |
| 4 | **"On this page" on the right**, the page's headings, marking the one being read. | Astro, Tailwind |
| 5 | **Previous and Next at the foot of each page**, with the pages' names, so a guide read in order flows and someone who lands in the middle sees what came before. | [Square](https://developer.squareup.com/blog/documentation-details-matter/) |
| 6 | **Code that can be copied**: a copy button on each block, at its top right, named for screen readers, with "Copied" replacing the icon. The file a block belongs in is named on it. | Square; [copy-button practice](https://www.poper.ai/blog/copy-code-button-best-practices/) |
| 7 | **Every example works as pasted**, kept so by running them. 11 of the 30 sites had a broken quickstart. | The audit |
| 8 | **Notes, tips and warnings look different**, each with its own colour, so a warning is not skimmed past. | Square |
| 9 | **Readable on a phone, quick to load, light and dark following the reader's computer.** | Astro; [Mintlify](https://www.mintlify.com/library/technical-documentation-software-what-to-look-for) |
| 10 | **Readable by coding agents**: each page also as plain Markdown, and an `llms.txt` listing them, so an agent can be handed the docs. Cloudflare's docs offer "Copy page as Markdown" on every page. For Pinpoint, a tool for agents, this matters more than for most. | [llms.txt](https://github.com/AnswerDotAI/llms-txt), [Cloudflare](https://2fdadfb8.preview.developers.cloudflare.com/style-guide/how-we-docs/ai-consumability) |
| 11 | **Errors point to the docs.** An error that carries the link to its page saves a search; 3 of the 30 sites did, and had fewer support questions. For Pinpoint: its start and error messages could name the docs page that helps. | The audit |
| 12 | **A changelog that says why**, and how to move to the new way, not only what changed. | The audit |
| 13 | **A way to say a page did not help**, kept light: one in a thousand readers or so leaves any feedback. For Pinpoint the natural way is Pinpoint itself, on its own docs. | [Netlify](https://www.netlify.com/blog/how-user-feedback-improves-our-documentation.md) |

Several of these are true of the docs already: Pinpoint's messages are written to say what to do (11 in part), and design-changes.md records why each change was made (12 in part). Items 1, 5, 7 and 11 are about the writing and are done whichever builder is chosen; 2, 3, 4, 6, 8, 9, 10 are what the builder must give.

## Where Pinpoint's docs are today

One long page, arranged by Pinpoint's own layers (build plugin, manifest, loader, widget, server, storage, agents), each layer page mixing all four kinds: what it does (explanation), worked examples (tutorial), how to change it (how-to), settings (reference). That suits someone studying how Pinpoint is built, which is what the page was made for. It does not suit someone who wants to use Pinpoint: the steps to put it in an app were missing until last night (D-191), and the settings, commands and agent tools are spread over several layers.

## The proposed arrangement

Everything that exists keeps its place somewhere; nothing is lost. The left-hand menu, in this order:

**Get started** (tutorials)
1. What Pinpoint is: a short page with the demo, three screenshots and the loop in one picture (comment, brief, fix, pin goes green).
2. Quickstart: `adding-to-your-app.md`, ending at the first comment. With the packages on npm (M6), step 5 becomes one line.
3. Your first fix with an agent: pull a comment, hand it to an agent, mark it fixed, see the pin change.

**Guides** (how-to)
- Commenting: choosing a part, areas, highlighted words, freezing the page for tooltips and menus, the pins.
- Using Pinpoint with a team: team mode, the first Owner, inviting people, roles.
- Choosing a database, and each one's set-up (today in running.md and layer 6).
- Pictures in a bucket (S3, R2, B2, Neon Object Storage, MinIO).
- Running it with Docker, and on hosted services (today in running.md and docs/accounts).
- Review builds and deploys from CI (today in layers 2, 5 and running.md).
- Connecting agents: the comments folder, MCP, keys.
- Telling Pinpoint the app's state (`setContext`).
- When something goes wrong (the table in the quickstart, grown into its own page).

**Reference**
- Every setting (today at the end of running.md).
- The `pinpoint` command: every command and option.
- The MCP tools.
- `withPinpoint`, `startPinpoint` and `setContext`: every option.
- Roles and permissions: who may do what.
- Keyboard shortcuts in the widget.
- The server's API, for anyone building on it.

**How it works** (explanation)
- The seven layers, as today, with the how-to and reference parts moved out to their pages above and linked.
- The spikes, design decisions and the learning cards ("Ideas behind it").

Each page says at the top which kind it is, by where it sits. A search box over all of it.

## Decisions for the user

| # | Decision | Options | My suggestion |
|---|---|---|---|
| 1 | The arrangement above | As proposed, or changed | As proposed: it keeps everything and puts using Pinpoint first |
| 2 | What builds the site | Grow Pinpoint's own builder (`tools/docs-site`), or a docs framework made for this, such as Astro's Starlight or Fumadocs (Next.js) | To compare in M6 by building the quickstart page in each: search, a menu, one page per topic and our colours must all be easy. Our own builder is one long page today, and search and many pages would all have to be built |
| 3 | Where it lives | On the user's own site beside the demo, or a docs host | Beside the demo, on the user's site, as M6 plans |
| 4 | The learning cards | Public in "How it works", or kept for the user only | Public: they explain the ideas well, and show how the tool was thought through |

**Decided 29 Dec 2026 (D-192):** 1 as proposed; 2 chosen by comparing, the quickstart built in Starlight and in our own builder; 3 on the user's own site, on Google Cloud Run beside their other sites; 4 public.

## The builder comparison (29 Dec 2026)

The same five pages (what Pinpoint is, the quickstart, running your own, the build plugin, the server) were built in Starlight and in a prototype of our own builder grown into many pages, and scored on the list above:

- **Search:** Starlight's (Pagefind) found "gitignore" inside the quickstart, with the words around it; ours searched only titles and headings and found nothing.
- **Phones:** Starlight puts the menu behind a button; ours put the whole menu above the page.
- **Both had:** the menu, "On this page", Previous and Next, copy buttons, light and dark, and `llms.txt` (Starlight's through the `starlight-llms-txt` plugin).
- **Starlight also has** notes and warnings, a theme switch, a sitemap, and is kept up by the Astro team. It needs Node.js 22 or later to build the docs; readers and Pinpoint's users need nothing.
- **Size:** Starlight 1.5 MB, mostly the search index; ours 0.25 MB.

**Chosen by the user: Starlight**, with a design of Pinpoint's own: [m6-docs-design.md](m6-docs-design.md).

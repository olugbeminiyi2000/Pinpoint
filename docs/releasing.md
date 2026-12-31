# Publishing a version on npm

Pinpoint is published on npm as five packages, under the `@pinpointjs` organisation:

| Package | Who installs it | What it is |
|---|---|---|
| `@pinpointjs/build-plugin` | the app, as a dev package | marks each part of the page with where it was written (`withPinpoint`, `pinpoint-build`) |
| `@pinpointjs/loader` | the app, as a dev package | adds the comment button where Pinpoint is turned on |
| `@pinpointjs/cli` | the app, as a dev package | the `pinpoint` command |
| `@pinpointjs/mcp` | the app, as a dev package | the MCP server a coding agent starts (`pinpoint-mcp`) |
| `@pinpointjs/server` | the server's computer | the server, with the inbox and the widget inside it (`pinpoint-server`) |

The other four packages in `packages/` (shared, line-map, widget, inbox) are not published: their code is inside the five.

## What a published copy is

In the repository, most packages are TypeScript, run as they are. A published copy is made for people who have only npm:

- **Plain JavaScript.** Each command is one JavaScript file, with Pinpoint's own packages inside it. Outside packages, such as `zod` or the database drivers, stay as the copy's dependencies, at the versions the repository asks for.
- **What runs, and nothing else.** The copy holds its JavaScript, its commands, its README, the licence and, for the server, the database migrations and the built inbox and widget. No tests, no TypeScript source.
- **Marked public.** A scoped package is otherwise published as private. Each copy says `"publishConfig": { "access": "public" }`.

The packages in the repository stay marked `"private": true`. That stops `npm publish` from inside the repository, which would publish the TypeScript source instead of the copy.

An installed server keeps its data where it is started: a `pinpoint-data` folder holds the SQLite file and the pictures, unless settings name another database or picture store. The repository's server keeps its own defaults.

## Before a version

1. Every change for the version is committed.
2. The version is raised in the `packages/*/package.json` file of each package that changed, and wherever another package of the repository names it: `"@pinpointjs/server": "0.1.1"` in `packages/cli`, for example. A package that did not change keeps its version and is not published again. The inbox and the widget are inside the server, so a change to either raises the server's version. Then `npm install` updates `package-lock.json`. While Pinpoint is below 1.0, the middle number goes up for a change people must act on, and the last for a fix.
3. The full test round passes ([Improving Pinpoint](improving.md#the-tests)).

## Make the copies

In Pinpoint's folder, with Docker running:

```
npm run pack:release
```

It refuses to start when what goes into the copies has changes not yet committed. In a fresh container it takes the last commit, installs exactly what `package-lock.json` names, builds the widget and the inbox, and makes the five copies in `packed/release/`, one `.tgz` file each. It takes a few minutes, most of them installing.

Each copy can be tried before it is published. A new folder, a fresh Next.js app and these files are all a stranger needs: `npm install -D <the files>` in the app, and `npm install <the server's file>` in another folder.

## Publish them

Publishing needs the npm account that owns `@pinpointjs`, with two-step sign-in on. Sign in once in the terminal:

```
npm login --auth-type=web
```

npm prints a link and opens the browser, where the account's passkey approves it. Then, in Pinpoint's folder, publish the copies whose version was raised, in any order. Each file's name carries its version; for the five at 0.1.0:

```
npm publish packed/release/pinpointjs-build-plugin-0.1.0.tgz
```

```
npm publish packed/release/pinpointjs-loader-0.1.0.tgz
```

```
npm publish packed/release/pinpointjs-cli-0.1.0.tgz
```

```
npm publish packed/release/pinpointjs-mcp-0.1.0.tgz
```

```
npm publish packed/release/pinpointjs-server-0.1.0.tgz
```

With two-step sign-in on, npm asks for the passkey again when it needs it, with a link in the terminal. A published version can never be published again with other contents: a mistake is mended by the next version.

## After publishing

- Each package's page on npm (`https://www.npmjs.com/package/@pinpointjs/server`, for example) shows its README.
- `npm view @pinpointjs/server version` prints the new version.
- A package published for the first time can take a few minutes to show: until then npm answers "not found", even though the organisation lists it.
- A package published for the first time also lists a version `0.0.0-stage`, with the description "Temporary package placeholder for staged publishing". npm adds it by itself to keep the name. `npm install` never picks it, as `latest` names the real version; leave it alone, as unpublishing it is not needed.

## If something goes wrong

| What you see | Why | What to do |
|---|---|---|
| `This operation requires a one-time password` | npm in the terminal still has an older sign-in, from before the passkey | `npm logout`, then `npm login --auth-type=web` |
| `You do not have permission to publish "@pinpointjs/..."` | the terminal is signed in to another npm account | `npm whoami` names it; sign in with the account that owns the organisation |
| `You cannot publish over the previously published versions` | that version is already on npm | raise the version (Before a version, step 2) and make the copies again |
| `Not packed: these are changed and not committed` | `pack:release` makes copies only from a commit | commit, then run it again |
| The server says `cannot open the SQLite file` and `npm install-scripts approve better-sqlite3` | npm 12 installed SQLite's driver without its compiled part | in the folder the server is installed in, run the two commands it names |

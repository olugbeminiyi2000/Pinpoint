# @pinpointjs/build-plugin

Part of [Pinpoint](https://github.com/olugbeminiyi2000/Pinpoint): reviewers comment on the running web app, and each comment lands on the file and line of code that drew the part they pointed at.

This package goes in your Next.js app (16 or later, App Router, Turbopack). While the app is built with Pinpoint turned on, it marks each part of the page with where it was written. An ordinary `next dev` or `next build` is unchanged.

```
npm install -D @pinpointjs/build-plugin @pinpointjs/loader
```

Wrap your config in `next.config.ts`:

```ts
import { withPinpoint } from "@pinpointjs/build-plugin/next";

export default withPinpoint(nextConfig, { project: "shop" });
```

Then start the app with `pinpoint-build --dev next dev`, or make a review build with `pinpoint-build next build`.

It works with [@pinpointjs/loader](https://www.npmjs.com/package/@pinpointjs/loader), which adds the comment button, and a Pinpoint server ([@pinpointjs/server](https://www.npmjs.com/package/@pinpointjs/server)), which keeps the comments.

Every step, from install to your first comment: [the Quickstart](https://olugbeminiyi2000.github.io/Pinpoint/start/quickstart/).

MIT licence.

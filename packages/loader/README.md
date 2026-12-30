# @pinpointjs/loader

Part of [Pinpoint](https://github.com/olugbeminiyi2000/Pinpoint): reviewers comment on the running web app, and each comment lands on the file and line of code that drew the part they pointed at.

This package adds Pinpoint's comment button to your Next.js app. For everyone who has not turned Pinpoint on, it checks two things and stops, so your app's visitors never load the comment button.

```
npm install -D @pinpointjs/build-plugin @pinpointjs/loader
```

In `src/instrumentation-client.ts` (beside `package.json` if your app has no `src` folder):

```ts
import { startPinpoint } from "@pinpointjs/loader";

startPinpoint({
  project: "shop",
  server: "http://localhost:3475",
  build: process.env.PINPOINT_BUILD_INFO,
});
```

It works with [@pinpointjs/build-plugin](https://www.npmjs.com/package/@pinpointjs/build-plugin) and a Pinpoint server ([@pinpointjs/server](https://www.npmjs.com/package/@pinpointjs/server)).

Every step, from install to your first comment: [the Quickstart](https://olugbeminiyi2000.github.io/Pinpoint/start/quickstart/).

MIT licence.

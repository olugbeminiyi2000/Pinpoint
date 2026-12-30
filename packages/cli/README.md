# @pinpointjs/cli

Part of [Pinpoint](https://github.com/olugbeminiyi2000/Pinpoint): reviewers comment on the running web app, and each comment lands on the file and line of code that drew the part they pointed at.

This package is the `pinpoint` command. In your app's folder it reads the comments left on the app as briefs, for you or your coding agent: what was asked, the page, the pictures, and the file and line. It also replies, and marks comments fixed.

```
npm install -D @pinpointjs/cli
```

```
npx pinpoint pull
npx pinpoint brief SHOP-1
npx pinpoint fixed SHOP-1 "Made the total bold"
```

It talks to a Pinpoint server ([@pinpointjs/server](https://www.npmjs.com/package/@pinpointjs/server)), at `http://localhost:3475` unless `--server` or `PINPOINT_SERVER` names another. On a team server, an agent key goes in `PINPOINT_KEY`.

Every command: [the commands page](https://olugbeminiyi2000.github.io/Pinpoint/reference/commands/).

MIT licence.

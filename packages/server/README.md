# @pinpointjs/server

Part of [Pinpoint](https://github.com/olugbeminiyi2000/Pinpoint): reviewers comment on the running web app, and each comment lands on the file and line of code that drew the part they pointed at.

This package is Pinpoint's server. It keeps the comments and their pictures, signs people in on a team server, and serves the inbox (where comments are read and answered) and the comment button your app loads.

It needs Node.js 20.12 or later (22 or later to keep pictures in an S3 bucket).

```
npm install @pinpointjs/server
npx pinpoint-server
```

With npm 12, approve SQLite's driver once, in the same folder, or the server cannot open its database file (it says so, with these two commands):

```
npm install-scripts approve better-sqlite3
npm rebuild better-sqlite3
```

With no settings, it runs on this computer only, at `http://localhost:3475`, and keeps its database file and pictures in a `pinpoint-data` folder inside the folder you start it in. The inbox is at `http://localhost:3475/inbox/`.

Settings are environment variables, such as `PINPOINT_DATABASE_URL` for PostgreSQL, MySQL, SQL Server or MongoDB instead of the SQLite file, and `PINPOINT_MODE=team` for a server people sign in to. Every setting, and the Docker image: [running Pinpoint](https://olugbeminiyi2000.github.io/Pinpoint/local/choices/).

MIT licence.

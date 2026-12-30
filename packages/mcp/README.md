# @pinpointjs/mcp

Part of [Pinpoint](https://github.com/olugbeminiyi2000/Pinpoint): reviewers comment on the running web app, and each comment lands on the file and line of code that drew the part they pointed at.

This package is Pinpoint's MCP server. It gives a coding agent that speaks MCP (the Model Context Protocol) the comments left on your app as tools: list them, read one with its file, line, pictures and page, reply, and mark it fixed.

```
npm install -D @pinpointjs/mcp
```

In your app's `.mcp.json`:

```json
{
  "mcpServers": {
    "pinpoint": { "command": "npx", "args": ["pinpoint-mcp"] }
  }
}
```

It talks to a Pinpoint server ([@pinpointjs/server](https://www.npmjs.com/package/@pinpointjs/server)), at `http://localhost:3475` unless `PINPOINT_SERVER` names another. On a team server, an agent key goes in `PINPOINT_KEY`.

Every tool: [the commands page](https://olugbeminiyi2000.github.io/Pinpoint/reference/commands/).

MIT licence.

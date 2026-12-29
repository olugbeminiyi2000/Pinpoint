# Words and abbreviations

Every short form these docs use, and what Pinpoint's own codes stand for. On the docs site, the first time a page uses one, it links here. Pinpoint's own words (host app, reviewer, brief, pin, anchor and the rest) are explained in [design.md](../design.md) section 1.

## Pinpoint's own codes

The docs grew with Pinpoint, so they point at the decisions, milestones and lists behind each part. On the docs site every code links to where it is written out.

| Code | Stands for | Where each one is |
|---|---|---|
| D-115 | A decision, numbered in the order it was made: what changed, why, and what it affects | [design-changes.md](../design-changes.md) |
| M1 to M6 | A milestone: one stage of building Pinpoint, from capture on one computer (M1) to its own site (M6) | The milestone table in [design.md](../design.md) section 21 |
| step | A numbered piece of a milestone, as in "M3 step 5"; the decisions of that step say what it did | [design-changes.md](../design-changes.md) |
| the real app | The client's web app Pinpoint was first built for and tuned on, in a private copy. It is not named, and nothing from it (code, screens, figures) is kept here | [why.md](why.md), "How it was tried" |
| stage | One of the four stages of using Pinpoint on the real app | [design.md](../design.md) section 16.1 |
| L-012 | A learning card: one general idea explained from the ground up | [learning-log.md](../learning-log.md) |
| T-16 | A row of the list of what using Pinpoint on a real app turned up | [m5-tuning.md](m5-tuning.md) |
| A1 to A22 | An action whose cost grows with the size of an app, in the table of how Pinpoint scales | [design.md](../design.md) section 4.8 |
| R1 to R8 | A risk, and what is done about it | [design.md](../design.md) section 22 |
| Q1 to Q8 | A question that was open at the start, and its answer | [design.md](../design.md) section 24 |
| P1 to P8 | An engineering principle, and where it is applied | [design.md](../design.md) section 25 |
| S1 to S4 | The first spikes, short trials of an unproven idea: S1 stamping, S2 the component chain, S3 pictures, S4 style isolation | [spikes.md](spikes.md) |
| rule 17.8 | A rule of the design's fixed rules: rule 17.8 is the eighth in section 17 | [design.md](../design.md) section 17 |

## Short forms

| Short form | Means |
|---|---|
| AI | Artificial intelligence. Here, a coding agent such as Claude Code, which reads Pinpoint's briefs and changes the code. |
| API | Application programming interface: the addresses and requests one program offers another. Pinpoint's server API is the addresses its widget, its inbox and the agents call. |
| AST | Abstract syntax tree: code read into a tree of its parts (a tag, its attributes, the tags inside it), so a program can change the code without breaking it. |
| AWS | Amazon Web Services, Amazon's cloud. |
| CA | Certificate authority: whoever signs the certificate that proves a server is the one its address names. A database service that signs its own needs its authority's file given to Pinpoint. |
| CI | Continuous integration: the robot that builds and tests the code each time it is pushed, such as GitHub Actions. |
| CLAUDE.md | The rules file in Pinpoint's repository that the coding agent reads at the start of every session: how to work, test and write there. |
| CLI | Command-line interface: a program used by typing commands in a terminal. Pinpoint's is `pinpoint`, with commands such as `pinpoint pull`. |
| CORS | Cross-origin resource sharing: the browser's rules for when a page from one site may call another site. The widget runs on the reviewed app's site and calls Pinpoint's server, so the server names the sites it answers. |
| CSP | Content Security Policy: a header in which a site tells the browser which scripts and connections its pages may use. |
| CSRF | Cross-site request forgery: another site making a person's browser send a request that carries their sign-in cookie. |
| CSS | The language that styles web pages: colours, sizes, layout. |
| DB | Database. |
| DOM | Document Object Model: the browser's live tree of a page's elements, which scripts read and change. |
| GB | Gigabyte: about a thousand megabytes. |
| HEAD | In git, the commit that is checked out now. |
| HMAC | A signature made from a message and a secret key, so whoever holds the key can check the message was not changed. Google Cloud Storage calls its S3 keys HMAC keys. |
| HTML | The language web pages are written in. |
| HTTPS | The web's encrypted way of talking; such an address starts with `https://`. |
| IP | Internet Protocol. An IP address is a computer's number on the internet. |
| ISC | A short open-source licence that lets anyone use the work, keeping its notice. |
| ISO | The International Organization for Standardization. An ISO date is written year first, as 2026-12-29. |
| JPEG | A picture format that makes photos smaller by dropping detail the eye hardly sees. |
| JSON | JavaScript Object Notation: data written as plain text, names and values, which nearly every language reads. |
| JSX | The HTML-like tags written inside React's JavaScript. |
| KB | Kilobyte: about a thousand bytes, the unit of a computer's data. |
| LTS | Long-term support: a version of a program kept and patched for years, such as Node.js 22. |
| MB | Megabyte: about a thousand kilobytes. |
| MCP | Model Context Protocol: an open standard by which a coding agent uses tools another program offers. Pinpoint's MCP server lets an agent read comments and mark them fixed. |
| npm | Node.js's package manager: it installs packages and runs a project's scripts (`npm run ...`). |
| ORM | Object-relational mapper: a library that turns a database's rows into a language's objects. |
| OWASP | The Open Worldwide Application Security Project, which publishes the common lists of web security risks. |
| PNG | A picture format that keeps every pixel exactly. |
| RDS | Amazon Relational Database Service: Amazon's hosted databases. |
| README | The file that introduces a folder or project; GitHub shows it first. |
| REST | A common style of web API: each thing has its own address, and a request to it reads, adds, changes or deletes it. |
| S3 | Amazon's Simple Storage Service, and its way of talking, which many other picture stores speak too. |
| SDK | Software development kit: a library for using a service from code. |
| SHA | Secure Hash Algorithm. SHA-256 turns any data into a 64-character fingerprint: the same data always gives the same one, and the data cannot be worked back from it. |
| SQL | Structured Query Language: the language for asking a database for rows. "The SQL databases" are the ones that speak it: PostgreSQL, MySQL, SQLite and SQL Server (Microsoft's). |
| SSL | The older name of TLS. Databases still use it in their settings, as in `sslmode`. |
| SVG | Scalable Vector Graphics: a picture drawn as shapes, sharp at any size. |
| SWC | A fast compiler for JavaScript and TypeScript, written in Rust; Next.js uses it. |
| TB | Terabyte: about a thousand gigabytes. |
| TLS | Transport Layer Security: the encryption under HTTPS, also used to reach a database across the internet. |
| TSX | JSX written in TypeScript. |
| UI | User interface: what a person sees and uses on a screen. |
| UTC | Coordinated Universal Time, the world's reference clock, the same in every country. |
| UUID | Universally unique identifier: a random 36-character id, such as `9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d`, that anyone can make without asking and that practically never repeats. |
| VS Code | Visual Studio Code, Microsoft's free code editor. |
| W3C | The World Wide Web Consortium, which writes the web's standards. |
| WAL | Write-ahead log: a database writes each change to a log before its tables, so a crash loses nothing. |
| WCAG | Web Content Accessibility Guidelines. Level AA asks, among other things, that text stands out from its background at a contrast of at least 4.5 to 1. |
| WSL | Windows Subsystem for Linux: Linux running inside Windows; Docker Desktop runs on it. |
| XSS | Cross-site scripting: someone's text run as code on another person's page. |

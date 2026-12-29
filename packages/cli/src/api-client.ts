// Talking to the Pinpoint server (design.md 9.2). Every answer is checked against its shared
// schema, so a server that answers in another shape is caught here, not in a file written later.
import {
  apiErrorSchema,
  buildAnswerSchema,
  deployAnswerSchema,
  environmentStateSchema,
  type DeployAnswer,
  type DeployReport,
  type DeployedEnvironment,
  type EnvironmentState,
  pieceAnswerSchema,
  type BuildAnswer,
  type BuildUpload,
  type PieceAnswer,
  commitLinksSchema,
  commentSchema,
  commentSummarySchema,
  fileTicketSchema,
  pageOf,
  type Comment,
  type CommitLink,
  type CommitReport,
  type CommentSummary,
  type Fix,
  type PageOf,
  type Reply,
  type StatusChange,
  waitingAnswerSchema,
  type WaitingAnswer,
} from "@pinpointjs/shared";
import type { z } from "zod";

export const DEFAULT_SERVER = "http://127.0.0.1:3475";

// A server in local mode records an agent's actions under "Agent" when asked with this header
// (D-079). A team server ignores it: there an agent sends its key (M3 step 4), and its actions are
// recorded under the key's person as "Ada's agent".
const ACTING_AS_HEADER = "X-Pinpoint-As";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

// A refusal or failure, said for a person: what the server said, or why it could not be reached.
export class PinpointError extends Error {}

// `key`: a key made in the inbox (PINPOINT_KEY), for a team server; none for a local one.
export type ClientOptions = { server: string; asAgent: boolean; key?: string | undefined; fetch?: Fetch };

// `mine`: only the comments whoever asks has claimed (D-086).
export type ListFilter = { status?: string; kind?: string; page?: string; file?: string; mine?: "true" };

export class ApiClient {
  // The address it talks to, said on every line the hook and a deploy print (D-118).
  readonly server: string;
  private readonly fetch: Fetch;
  private readonly asAgent: boolean;
  private readonly key: string | undefined;

  constructor({ server, asAgent, key, fetch: fetcher = (url, init) => fetch(url, init) }: ClientOptions) {
    this.server = server.replace(/\/+$/, "");
    this.fetch = fetcher;
    this.asAgent = asAgent;
    this.key = key?.trim() || undefined;
  }

  private async call(pathname: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (this.asAgent) headers.set(ACTING_AS_HEADER, "agent");
    if (this.key) headers.set("Authorization", `Bearer ${this.key}`);
    let response: Response;
    try {
      response = await this.fetch(`${this.server}${pathname}`, { ...init, headers });
    } catch (error) {
      throw new PinpointError(`Cannot reach the Pinpoint server at ${this.server} (${(error as Error).message}). Is it running? Start it with "npm run start -w @pinpointjs/server".`);
    }
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      const said = apiErrorSchema.safeParse(body);
      throw new PinpointError(said.success ? said.data.error.message : `The server answered ${response.status}.`);
    }
    return response;
  }

  private async json<T extends z.ZodType>(schema: T, pathname: string, init?: RequestInit): Promise<z.infer<T>> {
    const response = await this.call(pathname, init);
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) throw new PinpointError(`The server's answer to ${pathname} is not in the shape this version of Pinpoint expects.`);
    return parsed.data;
  }

  private post<T extends z.ZodType>(schema: T, pathname: string, body: unknown) {
    return this.json(schema, pathname, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }

  // One page of the comments the filter lets through, newest first.
  listPage(project: string, filter: ListFilter, limit: number, next: string | null = null): Promise<PageOf<CommentSummary>> {
    const query = new URLSearchParams({ limit: String(limit) });
    for (const [key, value] of Object.entries(filter)) if (value) query.set(key, value);
    if (next) query.set("next", next);
    return this.json(pageOf(commentSummarySchema), `/api/projects/${encodeURIComponent(project)}/comments?${query}`);
  }

  // Every comment the filter lets through, newest first, all pages.
  async listAll(project: string, filter: ListFilter): Promise<CommentSummary[]> {
    const all: CommentSummary[] = [];
    let next: string | null = null;
    do {
      const page = await this.listPage(project, filter, 100, next);
      all.push(...page.items);
      next = page.next;
    } while (next);
    return all;
  }

  comment(number: string): Promise<Comment> {
    return this.json(commentSchema, `/api/comments/${encodeURIComponent(number)}`);
  }

  // A picture's bytes, through its short-lived address (design.md 9.4).
  async picture(id: string): Promise<Uint8Array> {
    const ticket = await this.json(fileTicketSchema, `/api/files/${encodeURIComponent(id)}`);
    const url = new URL(ticket.url);
    const response = await this.call(url.pathname + url.search);
    return new Uint8Array(await response.arrayBuffer());
  }

  // Commits whose messages may name comments (12.4): what the server did for each number.
  // A review build (M3 step 7): its list first, then each piece the server says it lacks, sent as
  // the exact text its fingerprint was made from.
  // A deploy (12.3, M3 step 8): where the environment stands, then what went out.
  environmentState(project: string, environment: DeployedEnvironment): Promise<EnvironmentState> {
    return this.json(environmentStateSchema, `/api/projects/${encodeURIComponent(project)}/environments/${environment}`);
  }

  reportDeploy(project: string, environment: DeployedEnvironment, report: DeployReport): Promise<DeployAnswer> {
    return this.post(deployAnswerSchema, `/api/projects/${encodeURIComponent(project)}/environments/${environment}/deploys`, report);
  }

  sendBuild(project: string, list: BuildUpload): Promise<BuildAnswer> {
    return this.post(buildAnswerSchema, `/api/projects/${encodeURIComponent(project)}/builds`, list);
  }

  sendPiece(project: string, fingerprint: string, text: string): Promise<PieceAnswer> {
    return this.json(pieceAnswerSchema, `/api/projects/${encodeURIComponent(project)}/pieces/${fingerprint}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: text });
  }

  // The reminder after a commit (D-123): comments still waiting for a fix that point into these files.
  waitingAt(project: string, files: string[]): Promise<WaitingAnswer> {
    return this.post(waitingAnswerSchema, `/api/projects/${encodeURIComponent(project)}/waiting-comments`, { files });
  }

  async reportCommits(project: string, commits: CommitReport["commits"]): Promise<CommitLink[]> {
    return (await this.post(commitLinksSchema, `/api/projects/${encodeURIComponent(project)}/commits`, { commits })).links;
  }

  reply(number: string, body: Reply): Promise<Comment> {
    return this.post(commentSchema, `/api/comments/${encodeURIComponent(number)}/replies`, body);
  }

  changeStatus(number: string, body: StatusChange): Promise<Comment> {
    return this.post(commentSchema, `/api/comments/${encodeURIComponent(number)}/status`, body);
  }

  fix(number: string, body: Fix): Promise<Comment> {
    return this.post(commentSchema, `/api/comments/${encodeURIComponent(number)}/fix`, body);
  }
}

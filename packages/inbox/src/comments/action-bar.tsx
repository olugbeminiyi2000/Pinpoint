// The actions on the chosen comment (12.2, D-149, D-153): a button for each action the person's role
// holds and the comment's status allows, each with its key. An action that needs words opens a box
// that asks for them; marking fixed asks for the commit and a note. What the server refuses, and
// why, is said in the box (or under the buttons), in its own words: someone may have changed the
// comment a moment before.
import { chosenCommentSchema, type ChosenComment } from "@pinpointjs/shared/inbox";
import { Menu } from "@base-ui/react/menu";
import { Check, ChevronDown, CircleCheck, Ellipsis, Forward, Hand, MessageCircleQuestion, RotateCcw, Undo2, Wrench, X } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { messageOf, request } from "../lib/api";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { CopyBox } from "../ui/copy-box";
import { Dialog, DialogFoot } from "../ui/dialog";
import { Hint } from "../ui/hint";
import { TextField } from "../ui/text-field";
import { ASKS, type Action, type ActionName } from "./comment-actions";
import { PassToField, usePassTargets } from "./pass-to-field";

export const ICONS: Record<ActionName, ReactNode> = {
  claim: <Hand size={16} aria-hidden="true" />,
  unclaim: <Undo2 size={16} aria-hidden="true" />,
  fix: <Wrench size={16} aria-hidden="true" />,
  answer: <MessageCircleQuestion size={16} aria-hidden="true" />,
  accept: <CircleCheck size={16} aria-hidden="true" />,
  reopen: <RotateCcw size={16} aria-hidden="true" />,
  wont_do: <X size={16} aria-hidden="true" />,
  pass: <Forward size={16} aria-hidden="true" />,
};

const COMMIT = /^[0-9a-f]{40}$/;
// Commits Pinpoint already saw naming the comment (the git hook or a deploy wrote "see SAMPLE-12"):
// offered at one press, newest first, each once.
export function commitsNaming(comment: ChosenComment): { commit: string; line: string }[] {
  const seen = new Set<string>();
  return [...comment.thread]
    .reverse()
    .filter((e) => e.type === "commit_mentioned" && e.commit !== null)
    .filter((e) => !seen.has(e.commit!) && seen.add(e.commit!))
    .map((e) => ({ commit: e.commit!, line: firstLineOf(e.text ?? "") }));
}
const firstLineOf = (text: string) => text.split(/\r?\n/)[0]?.trim() ?? "";

// The commit as pasted: spaces taken away, and the word "commit" before it, as git log prints it.
export const commitOf = (pasted: string): string => pasted.trim().replace(/^commit\s+/i, "").toLowerCase();
const GIT_COMMAND = "git log -1 --format=%H";

// What is sent for each action, and where.
export function sendAction(number: string, name: ActionName, words: { text: string; commit: string; to?: string }): Promise<ChosenComment> {
  const base = `/api/comments/${encodeURIComponent(number)}`;
  if (name === "pass") return request("POST", `${base}/pass`, chosenCommentSchema, "Passing it on", { to: words.to ?? "", note: words.text });
  // The commit only when one was given (D-164): without it the fix waits for a person to accept it.
  if (name === "fix") return request("POST", `${base}/fix`, chosenCommentSchema, "Marking it fixed", { ...(commitOf(words.commit) ? { commit: commitOf(words.commit) } : {}), note: words.text });
  const body = name === "answer" || name === "wont_do" || name === "reopen" ? { action: name, text: words.text } : { action: name };
  return request("POST", `${base}/status`, chosenCommentSchema, "Changing it", body);
}

// Whether a key press belongs to the page: not while typing, not with a box open, not with Ctrl.
export function pageKey(event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return false;
  const target = event.target as HTMLElement | null;
  if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return false;
  return document.querySelector("[role='dialog']") === null;
}

// Up to three actions are buttons; with more, the first two stay buttons and the rest, Won't do
// among them, are in a More menu, so the row never wraps into a ragged second line (D-171). Every
// action keeps its key.
export const BUTTONS_SHOWN = 3;
export function splitActions(actions: readonly Action[]): { shown: Action[]; more: Action[] } {
  if (actions.length <= BUTTONS_SHOWN) return { shown: [...actions], more: [] };
  return { shown: actions.slice(0, BUTTONS_SHOWN - 1), more: actions.slice(BUTTONS_SHOWN - 1) };
}

export function ActionBar({ comment, actions, onChanged, onReplyKey }: { comment: ChosenComment; actions: Action[]; onChanged: (comment: ChosenComment) => void; onReplyKey: (() => void) | null }) {
  const [asking, setAsking] = useState<Action | null>(null);
  const [busy, setBusy] = useState<ActionName | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  // A new comment, or a new status, starts with nothing said.
  useEffect(() => setFailed(null), [comment.number, comment.status]);

  const run = async (action: Action) => {
    if (action.asks !== "nothing") {
      setAsking(action);
      return;
    }
    setBusy(action.name);
    setFailed(null);
    try {
      onChanged(await sendAction(comment.number, action.name, { text: "", commit: "" }));
    } catch (error) {
      setFailed(messageOf(error));
    } finally {
      setBusy(null);
    }
  };

  // The keys for the actions shown, and R for the reply box.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!pageKey(event) || busy) return;
      const key = event.key.toLowerCase();
      if (onReplyKey && key === "r") {
        event.preventDefault();
        onReplyKey();
        return;
      }
      const action = actions.find((a) => a.key === key);
      if (!action) return;
      event.preventDefault();
      void run(action);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  if (actions.length === 0) return null;
  const { shown, more } = splitActions(actions);
  const busyInMenu = more.find((a) => a.name === busy);
  return (
    <div className="action-bar">
      <div className="action-buttons" role="group" aria-label="What you can do">
        {shown.map((action) => (
          <Hint key={action.name} text={<>{action.label} <kbd>{action.key.toUpperCase()}</kbd></>}>
            <Button look={action.look} icon={ICONS[action.name]} busy={busy === action.name} busyText={`${action.label}…`} disabled={busy !== null} aria-keyshortcuts={action.key.toUpperCase()} onClick={() => void run(action)}>
              {action.label}
            </Button>
          </Hint>
        ))}
        {more.length ? (
          <Menu.Root>
            {/* Drawn by Button itself, so More has the same height, icon, gap and words as the
                buttons beside it; the arrow after the words says it opens a list. */}
            <Menu.Trigger
              render={(props) => (
                <Button {...props} look="secondary" className="more-button" icon={<Ellipsis size={16} aria-hidden="true" />} iconAfter={<ChevronDown className="more-arrow" size={16} aria-hidden="true" />} disabled={busy !== null} busy={busyInMenu !== undefined} busyText={busyInMenu ? `${busyInMenu.label}…` : undefined}>
                  More
                </Button>
              )}
            />
            <Menu.Portal>
              <Menu.Positioner sideOffset={4} align="start" className="menu-positioner">
                <Menu.Popup className="menu">
                  {more.map((action) => (
                    <Menu.Item key={action.name} className={action.look === "danger" ? "menu-item menu-item-danger" : "menu-item"} onClick={() => void run(action)}>
                      {ICONS[action.name]}
                      <span className="menu-item-words">{action.label}</span>
                      <kbd>{action.key.toUpperCase()}</kbd>
                    </Menu.Item>
                  ))}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        ) : null}
      </div>
      {failed ? <Alert title="That did not happen">{failed}</Alert> : null}
      {asking ? (
        <AskBox
          key={asking.name}
          number={comment.number}
          action={asking}
          commits={commitsNaming(comment)}
          onClose={() => setAsking(null)}
          onDone={(changed) => {
            setAsking(null);
            onChanged(changed);
          }}
        />
      ) : null}
    </div>
  );
}

export function AskBox({ number, action, commits = [], onClose, onDone }: { number: string; action: Action; commits?: { commit: string; line: string }[]; onClose: () => void; onDone: (comment: ChosenComment) => void }) {
  const [text, setText] = useState("");
  const [commit, setCommit] = useState("");
  const [to, setTo] = useState("");
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const textId = useId();
  const fix = action.name === "fix";
  const passing = action.name === "pass";
  // Read only for passing on; the hook is called every time, as hooks must be, and asks nothing otherwise.
  const targets = usePassTargets(passing ? number : "");
  const ask = fix
    ? {
        title: "Mark fixed",
        label: "What was changed",
        hint: "Say what was changed; the person who made the comment reads it. With a commit, Pinpoint also shows the fix as live once it is deployed.",
        send: "Mark fixed",
      }
    : ASKS[action.name as keyof typeof ASKS];
  const commitWrong = fix && commit.trim() && !COMMIT.test(commitOf(commit)) ? "That is not a commit's id. Paste what the command below prints, or leave the box empty." : null;
  const textWrong = text.trim() ? null : `Write ${ask.label.toLowerCase()}.`;
  const toWrong = passing && !to ? "Choose who it goes to." : null;
  const cannotPass = passing && (targets.state !== "ready" || targets.items.length === 0);

  const send = async () => {
    setTried(true);
    if (commitWrong || textWrong || toWrong || cannotPass) return;
    setSending(true);
    setFailed(null);
    try {
      onDone(await sendAction(number, action.name, { text, commit, to }));
    } catch (error) {
      setFailed(messageOf(error));
      setSending(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={`${ask.title}: ${number}`} tone={action.look === "danger" ? "danger" : "plain"} intro={ask.hint}>
      <form
        className="ask-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {failed ? <Alert title="That did not happen">{failed}</Alert> : null}
        {fix && commits.length > 0 ? (
          <fieldset className="commit-choices">
            <legend className="field-label">Commits that named {number}</legend>
            {commits.map((c) => (
              <button key={c.commit} type="button" className="commit-choice" aria-pressed={commitOf(commit) === c.commit} onClick={() => setCommit(commitOf(commit) === c.commit ? "" : c.commit)}>
                <code>{c.commit.slice(0, 7)}</code>
                <span>{c.line || "A commit with no message"}</span>
              </button>
            ))}
          </fieldset>
        ) : null}
        {fix ? (
          <TextField
            label="The commit's id, if there is one"
            autoFocus={commits.length === 0}
            spellCheck={false}
            autoComplete="off"
            className="mono-field"
            value={commit}
            onChange={(event) => setCommit(event.target.value)}
            hint="Optional: leave it empty if the fix is not in a commit."
            error={tried ? commitWrong : null}
          />
        ) : null}
        {fix ? <CopyBox label="To get the id of your last commit, run this in your app's folder" text={GIT_COMMAND} /> : null}
        {passing ? <PassToField targets={targets} value={to} onChange={setTo} error={tried ? toWrong : null} /> : null}
        <div className={`field${tried && textWrong ? " field-wrong" : ""}`}>
          <label className="field-label" htmlFor={textId}>
            {ask.label}
          </label>
          <textarea
            id={textId}
            className="field-input ask-text"
            rows={4}
            autoFocus={!fix && !passing}
            value={text}
            aria-invalid={tried && textWrong ? true : undefined}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void send();
              }
            }}
          />
          {tried && textWrong ? (
            <p className="field-error" role="alert">
              {textWrong}
            </p>
          ) : null}
        </div>
        <DialogFoot>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" look={action.look === "danger" ? "danger" : "primary"} icon={passing ? ICONS.pass : <Check size={16} aria-hidden="true" />} busy={sending} busyText="Sending…" disabled={cannotPass}>
            {ask.send}
          </Button>
        </DialogFoot>
      </form>
    </Dialog>
  );
}

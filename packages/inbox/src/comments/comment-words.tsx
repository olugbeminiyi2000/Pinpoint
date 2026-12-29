// How the inbox names and marks a comment's kind, status and environment, in one place, so the
// home's cards and the comments page say the same. Status colours follow the home's four places a
// comment can stand (D-099): waiting, being worked on, fixed, done.
import { STATUS_WORDS, type Environment, type Kind, type Status } from "@pinpointjs/shared/inbox";
import { Ban, Bug, Circle, CircleCheck, CircleCheckBig, CircleHelp, Globe, Laptop, LoaderCircle, MessageCircleReply, MessageSquare, Pencil, Presentation, Rocket, RotateCcw, type LucideIcon } from "lucide-react";
import { STANDING_OF } from "@pinpointjs/shared/rules";
import { initials } from "../home/app-shell";

export const KINDS: Record<Kind, { icon: LucideIcon; words: string; many: string }> = {
  change: { icon: Pencil, words: "Change", many: "Changes" },
  bug: { icon: Bug, words: "Bug", many: "Bugs" },
  question: { icon: CircleHelp, words: "Question", many: "Questions" },
  note: { icon: MessageSquare, words: "Note", many: "Notes" },
};

export const ENVIRONMENT_WORDS: Record<Environment, string> = { local: "Local", demo: "Demo", production: "Production" };

// Where a comment was made: a computer, a demo shown to people, the live app.
export const ENVIRONMENT_ICONS: Record<Environment, LucideIcon> = { local: Laptop, demo: Presentation, production: Globe };

// Each status's own mark, coloured by where it stands (waiting, being worked on, fixed, done).
export const STATUS_ICONS: Record<Status, LucideIcon> = {
  open: Circle,
  reopened: RotateCcw,
  in_progress: LoaderCircle,
  fixed: CircleCheck,
  live: Rocket,
  answered: MessageCircleReply,
  accepted: CircleCheckBig,
  wont_do: Ban,
};

// Shared with the widget's pins (D-157).
export { STANDING_OF };

// What the person named with a comment is to it: working on it now, the one it was reopened for
// (whoever worked on it last, D-166), or whoever worked on it before it ended.
export function holderWords(status: Status): string {
  return status === "in_progress" ? "Being worked on by" : status === "reopened" ? "Reopened for" : "Worked on by";
}

// The signed-in person's name has "Me" before it; everyone else's name is just their name (D-172).
export function Named({ name, me }: { name: string; me: string }) {
  if (name !== me) return <>{name}</>;
  return (
    <>
      <span className="me-tag">Me</span>
      {name}
    </>
  );
}

// A person's round mark: their initials, or "Me" in solid blue for the signed-in person, in
// place of their initials (their name still follows it).
export function Face({ name, me, className }: { name: string; me: string; className: string }) {
  if (name === me) return <span className={`avatar avatar-me ${className}`}>Me</span>;
  return (
    <span className={`avatar ${className}`} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export const statusWords = (status: Status): string => STATUS_WORDS[status].charAt(0).toUpperCase() + STATUS_WORDS[status].slice(1);

export function KindMark({ kind, size = "normal" }: { kind: Kind; size?: "normal" | "small" }) {
  const { icon: Icon, words } = KINDS[kind];
  return (
    <span className={`kind-mark kind-${kind} kind-mark-${size}`} role="img" aria-label={words}>
      <Icon size={size === "small" ? 12 : 14} aria-hidden="true" />
    </span>
  );
}

export function StatusMark({ status }: { status: Status }) {
  const Icon = STATUS_ICONS[status];
  return <Icon className={`status-mark standing-ink-${STANDING_OF[status]}`} size={16} aria-hidden="true" />;
}

export function StatusTag({ status }: { status: Status }) {
  return <span className={`status-tag status-${STANDING_OF[status]}`}>{statusWords(status)}</span>;
}

// The first line of a comment's text, for a list line with no title.
export const firstLine = (text: string): string => text.split(/\r?\n/).find((line) => line.trim() !== "")?.trim() ?? text;

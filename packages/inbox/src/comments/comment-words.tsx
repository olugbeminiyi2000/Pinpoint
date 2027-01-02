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

export const ENVIRONMENT_ICONS: Record<Environment, LucideIcon> = { local: Laptop, demo: Presentation, production: Globe };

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

export { STANDING_OF };

export function holderWords(status: Status): string {
  return status === "in_progress" ? "Being worked on by" : status === "reopened" ? "Reopened for" : "Worked on by";
}

export function Named({ name, me }: { name: string; me: string }) {
  if (name !== me) return <>{name}</>;
  return (
    <>
      <span className="me-tag">Me</span>
      {name}
    </>
  );
}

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

export const firstLine = (text: string): string => text.split(/\r?\n/).find((line) => line.trim() !== "")?.trim() ?? text;

// A project's limits (design.md 9.5, D-037, D-119), changed by those with `settings`: comments a
// person may send in a day, the longest comment, the space its pictures may take, and how long
// whole-screen pictures of fixed comments are kept, and how many times one comment may be passed
// on (D-155), and how many links and images one comment may carry (D-156). Each box is checked as it is typed; an empty box
// means no limit (comments a day) or kept as long as the comment (pictures).
import { EXTRAS_CEILING, SPACE_WARNING_SHARE, dayRestartsAt } from "@pinpointjs/shared/limits";
import { projectSettingsOutSchema, type ProjectLimits, type ProjectSettingsOut } from "@pinpointjs/shared/account";
import { Save } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { messageOf, request } from "../lib/api";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { TextField } from "../ui/text-field";

const MB = 1024 * 1024;

type Box = { label: string; least: number; most: number; empty: string | null };
const BOXES = {
  perDay: { label: "Comments a day, per person", least: 1, most: 10_000, empty: "no limit" },
  length: { label: "Longest comment, in characters", least: 100, most: 20_000, empty: null },
  space: { label: "Space for pictures, in MB", least: 50, most: 1024 * 1024, empty: null },
  days: { label: "Days pictures are kept after a fix", least: 1, most: 3650, empty: "kept as long as the comment" },
  passes: { label: "Times one comment may be passed on", least: 1, most: 100, empty: "no limit" },
  extras: { label: "Links and images on one comment", least: 0, most: EXTRAS_CEILING, empty: null },
} satisfies Record<string, Box>;
type Name = keyof typeof BOXES;

// What is wrong with a box's text, or null.
function wrongIn(box: Box, text: string): string | null {
  const t = text.trim();
  if (t === "") return box.empty === null ? "Enter a number." : null;
  if (!/^\d+$/.test(t)) return "Whole numbers only.";
  const n = Number(t);
  if (n < box.least || n > box.most) return `From ${box.least.toLocaleString("en-GB")} to ${box.most.toLocaleString("en-GB")}.`;
  return null;
}

const textOf = (limits: ProjectLimits): Record<Name, string> => ({
  perDay: limits.comments_per_day === null ? "" : String(limits.comments_per_day),
  length: String(limits.comment_max_chars),
  space: String(Math.round(limits.space_limit_bytes / MB)),
  days: limits.fixed_pictures_keep_days === null ? "" : String(limits.fixed_pictures_keep_days),
  passes: limits.passes_most === null ? "" : String(limits.passes_most),
  extras: String(limits.extras_most),
});

// "12.3 MB", "1,024 MB"
export function megabytes(bytes: number): string {
  const mb = bytes / MB;
  return `${mb < 10 ? mb.toLocaleString("en-GB", { maximumFractionDigits: 1 }) : Math.round(mb).toLocaleString("en-GB")} MB`;
}

// `saved` is kept by the page: saving makes this card afresh from what was saved.
export function LimitsPanel({ settings, path, saved, onEditing, onSaved }: { settings: ProjectSettingsOut; path: string; saved: boolean; onEditing: (editing: boolean) => void; onSaved: (out: ProjectSettingsOut) => void }) {
  const first = textOf(settings.limits);
  const [text, setText] = useState(first);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const wrong = Object.fromEntries((Object.keys(BOXES) as Name[]).map((name) => [name, wrongIn(BOXES[name], text[name])])) as Record<Name, string | null>;
  const changed = (Object.keys(BOXES) as Name[]).some((name) => text[name].trim() !== first[name]);
  useEffect(() => {
    onEditing(changed);
  }, [changed, onEditing]);
  const used = settings.space_used_bytes;
  const share = used / settings.limits.space_limit_bytes;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (Object.values(wrong).some((w) => w !== null)) return;
    const n = (name: Name) => (text[name].trim() === "" ? null : Number(text[name].trim()));
    const limits: ProjectLimits = {
      comments_per_day: n("perDay"),
      comment_max_chars: n("length")!,
      space_limit_bytes: n("space")! * MB,
      fixed_pictures_keep_days: n("days"),
      passes_most: n("passes"),
      extras_most: n("extras")!,
    };
    setBusy(true);
    setProblem(null);
    try {
      const out = await request("PUT", path, projectSettingsOutSchema, "Saving the limits", { name: settings.name, allowed_origins: settings.allowed_origins, shared_folders: settings.shared_folders, limits });
      onSaved(out);
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const field = (name: Name, hint: string) => (
    <TextField
      label={BOXES[name].label}
      inputMode="numeric"
      value={text[name]}
      onChange={(event) => setText({ ...text, [name]: event.target.value })}
      error={wrong[name]}
      hint={hint}
    />
  );

  return (
    <form className="panel form-panel" onSubmit={submit} noValidate aria-labelledby="limits-title">
      <h2 id="limits-title" className="panel-title">
        Limits
      </h2>
      {problem ? <Alert>{problem}</Alert> : null}
      {saved ? <Alert tone="info">Saved. New comments follow the new limits.</Alert> : null}
      {share >= 1 ? (
        <Alert tone="warn" title="The space is used up">
          New comments are still taken, with their close-up but without the whole-screen picture. Give the project more space, or keep pictures of fixed comments fewer days.
        </Alert>
      ) : share >= SPACE_WARNING_SHARE ? (
        <Alert tone="warn" title="The space is running out">
          Pictures take {Math.floor(share * 100)}% of it. Once it is used up, new comments come without their whole-screen picture.
        </Alert>
      ) : null}
      <p className="soft">
        Pictures take {megabytes(used)} of {megabytes(settings.limits.space_limit_bytes)}.
      </p>
      <div className="form-pair even">
        {field("perDay", `Empty for no limit. Each day's count starts at ${dayRestartsAt(new Date())} your time.`)}
        {field("length", "The comment box counts down to it.")}
      </div>
      <div className="form-pair even">
        {field("space", "1024 MB is 1 GB. When it is used up, new comments come without their whole-screen picture.")}
        {field("days", "Only the whole-screen picture is removed; the text and close-up stay. Empty: kept as long as the comment.")}
      </div>
      <div className="form-pair even">
        {field("passes", "Stops a comment going round from person to person. Empty for no limit.")}
        {field("extras", `0 turns them off; at most ${EXTRAS_CEILING}. Images count toward the space.`)}
      </div>
      <div className="form-foot">
        <Button type="submit" look="primary" icon={<Save size={16} aria-hidden="true" />} busy={busy} busyText="Saving…" disabled={!changed}>
          Save the limits
        </Button>
      </div>
    </form>
  );
}

import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { messageOf, requestText } from "../lib/api";
import { Button } from "../ui/button";
import { CopyBox } from "../ui/copy-box";
import { EmptyState } from "../ui/empty-state";
import { Skeleton } from "../ui/skeleton";
import { ServerCrash } from "lucide-react";

export function CommentBrief({ number, updatedAt }: { number: string; updatedAt: string }) {
  const [brief, setBrief] = useState<{ state: "loading" } | { state: "ready"; text: string } | { state: "failed"; message: string }>({ state: "loading" });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let current = true;
    requestText(`/api/comments/${encodeURIComponent(number)}/brief`, "Reading the brief")
      .then((text) => current && setBrief({ state: "ready", text }))
      .catch((error: unknown) => current && setBrief({ state: "failed", message: messageOf(error) }));
    return () => {
      current = false;
    };
  }, [number, updatedAt, again]);
  if (brief.state === "loading") {
    return (
      <div className="brief" aria-busy="true" aria-label="Loading the brief">
        {[90, 70, 80, 60, 75].map((w, n) => (
          <Skeleton key={n} width={`${w}%`} />
        ))}
      </div>
    );
  }
  if (brief.state === "failed") {
    return (
      <EmptyState tone="danger" icon={<ServerCrash size={20} />} title="The brief could not be read" action={<Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => setAgain((n) => n + 1)}>Try again</Button>}>
        {brief.message}
      </EmptyState>
    );
  }
  return (
    <div className="brief">
      <p className="brief-intro">Everything a coding agent needs to act on this comment. Copy it into the agent's chat, or let the agent read it through Pinpoint's tools.</p>
      <CopyBox label="Brief" text={brief.text} fold={{ more: "Read the whole brief", less: "Show less of the brief" }} />
    </div>
  );
}

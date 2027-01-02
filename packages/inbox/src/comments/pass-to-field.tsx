import { passTargetsSchema, type PassTarget } from "@pinpointjs/shared/inbox";
import { Users } from "lucide-react";
import { useEffect, useState } from "react";
import { messageOf, request } from "../lib/api";
import { Alert } from "../ui/alert";
import { EmptyState } from "../ui/empty-state";
import { SelectField } from "../ui/select-field";
import { Skeleton } from "../ui/skeleton";

export type PassTargets = { state: "loading" } | { state: "failed"; why: string } | { state: "ready"; items: PassTarget[] };

export const projectOf = (number: string) => number.slice(0, number.lastIndexOf("-")).toLowerCase();

export function usePassTargets(number: string): PassTargets {
  const [targets, setTargets] = useState<PassTargets>({ state: "loading" });
  useEffect(() => {
    if (!number) return;
    let live = true;
    setTargets({ state: "loading" });
    request("GET", `/api/projects/${encodeURIComponent(projectOf(number))}/pass-to`, passTargetsSchema, "Reading who it can go to")
      .then((read) => live && setTargets({ state: "ready", items: read.items }))
      .catch((error: unknown) => live && setTargets({ state: "failed", why: messageOf(error) }));
    return () => {
      live = false;
    };
  }, [number]);
  return targets;
}

export function PassToField({ targets, value, onChange, error }: { targets: PassTargets; value: string; onChange: (id: string) => void; error: string | null }) {
  if (targets.state === "loading") {
    return (
      <div className="field" aria-busy="true">
        <span className="field-label">Pass it to</span>
        <Skeleton height={36} width="100%" />
        <span className="visually-hidden">Reading who it can go to</span>
      </div>
    );
  }
  if (targets.state === "failed") return <Alert title="Who it can go to could not be read">{targets.why}</Alert>;
  if (targets.items.length === 0) {
    return (
      <EmptyState icon={<Users size={20} />} title="No one else can see this project">
        A comment goes to someone who can see its project. An admin adds people on the project&apos;s People page.
      </EmptyState>
    );
  }
  return (
    <div className={error ? "field-wrong" : undefined}>
      <SelectField
        label="Pass it to"
        autoFocus
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(event) => onChange(event.target.value)}
        choices={[{ value: "", label: "Choose someone", disabled: true }, ...targets.items.map((t) => ({ value: t.id, label: t.name }))]}
      />
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

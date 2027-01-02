import { appAddressSchema, reviewLaunchSchema, type ProjectCard } from "@pinpointjs/shared/account";
import { useState } from "react";
import { messageOf, request } from "../lib/api";
import { Dialog } from "../ui/dialog";
import { AppWindow, MapPinned } from "lucide-react";
import { Button, ButtonLink } from "../ui/button";
import { Hint } from "../ui/hint";

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;

export function openInApp(pageUrl: string, appAddresses: readonly string[], number: string): string | null {
  try {
    const page = new URL(pageUrl);
    const usable = appAddresses.filter((address) => appAddressSchema.safeParse(address).success);
    const base = usable.find((address) => address === page.origin) ?? usable[0];
    if (!base) return null;
    const url = new URL(base);
    url.pathname = page.pathname;
    url.search = page.search;
    url.hash = page.hash;
    url.searchParams.set("pp", "1");
    url.searchParams.set("pp_open", number);
    return url.toString();
  } catch {
    return null;
  }
}

export function OpenInAppButton({ pageUrl, appAddresses, number }: { pageUrl: string; appAddresses: readonly string[]; number: string }) {
  const link = openInApp(pageUrl, appAddresses, number);
  if (!link) return null;
  return (
    <Hint text="Opens the app on this page, goes to the part the comment is on and shows the comment there">
      <ButtonLink href={link} {...NEW_TAB} look="ghost" className="open-in-app" icon={<MapPinned size={16} aria-hidden="true" />} aria-label={`Open ${number} in the app`}>
        Open in app
      </ButtonLink>
    </Hint>
  );
}

type ReviewProject = Pick<ProjectCard, "key" | "name" | "app_address">;

export function StartReview({ project, compact = false }: { project: ReviewProject; compact?: boolean }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const address = project.app_address;
  if (!appAddressSchema.safeParse(address).success) return null;

  const start = async () => {
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      setProblem("Allow Pinpoint to open a new tab, then press Start Review again.");
      return;
    }
    tab.opener = null;
    tab.document.title = "Starting review…";
    setBusy(true);
    try {
      const launch = await request("POST", "/api/projects/" + encodeURIComponent(project.key) + "/reviews", reviewLaunchSchema, "Starting the review", address);
      if (launch.origin !== address) {
        tab.close();
        setProblem("The app address has changed. Refresh the project and try again.");
        return;
      }
      const url = new URL(address);
      url.searchParams.set("pp", "review");
      url.hash = "pp_review=" + (launch.code ?? "local");
      if (!tab.closed) tab.location.replace(url.href);
    } catch (error) {
      tab.close();
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const label = "Start Review for " + project.name;
  const icon = <AppWindow size={16} aria-hidden="true" />;
  return (
    <>
      <Hint text={compact ? label : "Review " + address + " in a new tab"}>
        {compact ? (
          <button type="button" className="manage-link" aria-label={label} disabled={busy} onClick={start}>{icon}</button>
        ) : (
          <Button icon={icon} aria-label={label} busy={busy} busyText="Starting…" onClick={start}>Start Review</Button>
        )}
      </Hint>
      <Dialog open={problem !== null} onClose={() => setProblem(null)} title="Couldn’t start the review" intro={problem}>
        <Button onClick={() => setProblem(null)}>Got it</Button>
      </Dialog>
    </>
  );
}

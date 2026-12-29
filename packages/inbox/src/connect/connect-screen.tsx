// The widget's sign-in window (design.md 11.2, M3 step 5, D-109). The widget on an app's page opens
// this page in a small window, with its project and the page's address. Signed in here (or once
// signed in, coming back here), the person presses Sign in; the server makes a token for that project
// and address, and this window hands it to the page that opened it, sent to that address only
// (postMessage with that address as the target), then closes.
import { WIDGET_TOKEN_MESSAGE, widgetTokenSchema, type SignedInPerson, type WidgetToken } from "@pinpointjs/shared/account";
import { CircleCheck, LogIn, Unplug } from "lucide-react";
import { useState } from "react";
import { messageOf, request } from "../lib/api";
import { useSearch } from "../lib/router";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { AccountLayout } from "../account/account-layout";
import "./connect-screen.css";

// The page that opened this window, if it is still there.
type Opener = { postMessage(message: unknown, targetOrigin: string): void } | null;
export const openerOf = { get: (): Opener => window.opener as Opener, close: () => window.close() };

// What a sign-in window may be asked for: a project key and an address with nothing after its port.
export function connectAsk(search: URLSearchParams): { project: string; origin: string } | null {
  const project = search.get("project") ?? "";
  const origin = search.get("origin") ?? "";
  if (!project) return null;
  try {
    return new URL(origin).origin === origin ? { project, origin } : null;
  } catch {
    return null;
  }
}

export function ConnectScreen({ person }: { person: SignedInPerson }) {
  const ask = connectAsk(useSearch());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<WidgetToken | null>(null);
  const opener = openerOf.get();

  if (!ask || !opener) {
    return (
      <AccountLayout title="Sign in on an app">
        <EmptyState icon={<Unplug size={20} />} title="Open this from your app">
          {ask ? "This window was opened on its own, so there is no app page to sign in on." : "This address is missing the project or the app's address."} On your app's page, press Comment on Pinpoint's bar, and Pinpoint opens it again.
        </EmptyState>
      </AccountLayout>
    );
  }

  if (done) {
    return (
      <AccountLayout title="Signed in">
        <EmptyState icon={<CircleCheck size={20} />} title={`Pinpoint is signed in on ${ask.origin}`}>
          You can close this window and leave comments on {done.project.name}.
        </EmptyState>
      </AccountLayout>
    );
  }

  const signIn = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const made = await request("POST", "/api/widget-token", widgetTokenSchema, "Signing in on the app", ask);
      // To the app's address only: if the page that opened this window is now another site, the
      // browser does not hand the token over.
      opener.postMessage({ type: WIDGET_TOKEN_MESSAGE, ...made }, ask.origin);
      setDone(made);
      openerOf.close();
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };

  return (
    <AccountLayout title="Sign in on an app" intro={`Leave comments on ${ask.origin} as you.`}>
      <div className="account-form">
        {problem ? <Alert>{problem}</Alert> : null}
        <dl className="connect-facts">
          <dt>You</dt>
          <dd>
            {person.name} <span className="soft">({person.email})</span>
          </dd>
          <dt>Project</dt>
          <dd>{ask.project}</dd>
          <dt>App page</dt>
          <dd>{ask.origin}</dd>
        </dl>
        <p className="small soft">Pinpoint stays signed in on that app in this browser for 30 days, or until you sign out there.</p>
        <Button look="primary" wide icon={<LogIn size={16} aria-hidden="true" />} busy={busy} busyText="Signing in…" onClick={() => void signIn()}>
          Sign in
        </Button>
        <Button look="ghost" wide onClick={() => openerOf.close()}>
          Cancel
        </Button>
      </div>
    </AccountLayout>
  );
}

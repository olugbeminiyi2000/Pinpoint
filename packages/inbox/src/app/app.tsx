import { authStateSchema, type AuthState, type SignedInPerson } from "@pinpointjs/shared/account";
import { RefreshCw, ServerCrash } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { InviteScreen } from "../account/invite-screen";
import { ResetScreen } from "../account/reset-screen";
import { SetupScreen } from "../account/setup-screen";
import { SignInScreen } from "../account/sign-in-screen";
import { ConnectScreen } from "../connect/connect-screen";
import { AppShell } from "../home/app-shell";
import { HomeScreen } from "../home/home-screen";
import { messageOf, request, send } from "../lib/api";
import { takeAppearance } from "../lib/appearance";
import { pageOf, type Page } from "../lib/pages";
import { goTo, navigate, safeNext, usePath, useSearch } from "../lib/router";
import { NewProjectScreen } from "../projects/new-project-screen";
import { ProjectScreen } from "../projects/project-screen";
import { CommentsScreen } from "../comments/comments-screen";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Brand } from "../ui/mark";
import { Spinner } from "../ui/spinner";
import "./app.css";

type Loaded = { state: "loading" } | { state: "ready"; auth: AuthState } | { state: "failed"; message: string };

export function App() {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const path = usePath();
  const next = safeNext(useSearch().get("next"));

  const load = useCallback(() => {
    setLoaded({ state: "loading" });
    request("GET", "/api/auth/state", authStateSchema, "Opening Pinpoint")
      .then((auth) => {
        takeAppearance(auth.appearance);
        setLoaded({ state: "ready", auth });
      })
      .catch((error: unknown) => setLoaded({ state: "failed", message: messageOf(error) }));
  }, []);

  useEffect(load, [load]);

  const theirs = () =>
    request("GET", "/api/auth/state", authStateSchema, "Opening Pinpoint")
      .then((auth) => takeAppearance(auth.appearance))
      .catch(() => undefined);

  const signedIn = (person: SignedInPerson) => {
    void theirs();
    setLoaded((l) => (l.state === "ready" ? { state: "ready", auth: { ...l.auth, person, needs_setup: false } } : l));
    goTo(next ?? "/");
  };

  const joined = (person: SignedInPerson) => {
    void theirs();
    setLoaded((l) => (l.state === "ready" ? { state: "ready", auth: { ...l.auth, person } } : l));
    navigate("/", { replace: true });
  };

  const signedOutHere = () => setLoaded((l) => (l.state === "ready" ? { state: "ready", auth: { ...l.auth, person: null } } : l));

  const signOut = async () => {
    try {
      await send("POST", "/api/auth/sign-out", "Signing out");
    } finally {
      setLoaded((l) => (l.state === "ready" ? { state: "ready", auth: { ...l.auth, person: null } } : l));
      navigate("/sign-in", { replace: true });
    }
  };

  const page = pageOf(path);
  const auth = loaded.state === "ready" ? loaded.auth : null;
  const wanted = auth ? wantedPath(auth, page) : null;
  useLayoutEffect(() => {
    if (!wanted) return;
    const keep = wanted === "/sign-in" && path !== "/" && path !== "/setup" ? `?next=${encodeURIComponent(`/inbox${path}${window.location.search}`)}` : window.location.search;
    navigate(`${wanted}${wanted === "/" ? "" : keep}`, { replace: true });
  }, [wanted, path]);

  if (loaded.state === "loading") {
    return (
      <div className="starting" role="status" aria-label="Opening Pinpoint">
        <Brand size="large" />
        <Spinner />
      </div>
    );
  }

  if (loaded.state === "failed") {
    return (
      <div className="starting">
        <EmptyState tone="danger" icon={<ServerCrash size={20} />} title="Pinpoint could not open" action={<Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={load}>Try again</Button>}>
          {loaded.message}
        </EmptyState>
      </div>
    );
  }

  const state = loaded.auth;
  const local = state.mode === "local";
  if (page.name === "reset" && !local) return <ResetScreen token={page.token} onSignedIn={signedIn} />;
  if (!local && state.needs_setup) return <SetupScreen onSignedIn={signedIn} />;
  if (page.name === "invite" && !local) return <InviteScreen code={page.code} person={state.person} onJoined={joined} onSignedOut={signedOutHere} />;
  if (!state.person) return <SignInScreen onSignedIn={signedIn} />;
  const person = state.person;
  if (page.name === "connect") return <ConnectScreen person={person} />;
  return (
    <AppShell person={person} local={local} wide={page.name === "comments"} onSignOut={() => void signOut()}>
      {page.name === "comments" ? (
        <CommentsScreen key={page.key} projectKey={page.key} me={person.name} />
      ) : page.name === "new-project" ? (
        <NewProjectScreen owner={person.owner} local={local} />
      ) : page.name === "project" ? (
        <ProjectScreen key={page.key} projectKey={page.key} tab={page.tab} local={local} owner={person.owner} />
      ) : (
        <HomeScreen local={local} owner={person.owner} />
      )}
    </AppShell>
  );
}

export function wantedPath(auth: AuthState, page: Page): string | null {
  const inside = page.name === "home" || page.name === "new-project" || page.name === "project" || page.name === "comments";
  if (page.name === "reset") return null;
  if (auth.mode === "local") return inside ? null : "/";
  if (auth.needs_setup) return page.name === "setup" ? null : "/setup";
  if (page.name === "invite") return null;
  if (!auth.person) return page.name === "sign-in" ? null : "/sign-in";
  if (page.name === "connect") return null;
  return inside ? null : "/";
}

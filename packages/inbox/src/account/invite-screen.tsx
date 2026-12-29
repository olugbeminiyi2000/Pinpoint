// Opening an invite link (11.3, D-103). The link is read first, so a used or expired one says so at
// once. Someone signed in joins with one press; someone new picks a name, email and password, joins
// and is signed in. Someone with an account here who is signed out signs in first, and comes back.
import { PASSWORD_MIN, inviteSchema, joinSchema, joinedSchema, type Invite, type SignedInPerson } from "@pinpointjs/shared/account";
import { House, Link2Off, LogIn, LogOut, UserPlus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { exactTime } from "../home/project-facts";
import { ApiFailure, messageOf, request, send } from "../lib/api";
import { useFailure } from "../lib/use-failure";
import { useForm } from "../lib/use-form";
import { Alert } from "../ui/alert";
import { Button, ButtonLink } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { PasswordField } from "../ui/password-field";
import { Skeleton } from "../ui/skeleton";
import { TextField } from "../ui/text-field";
import { AccountLayout } from "./account-layout";
import { FailureAlert } from "./failure-alert";

type Link = { state: "loading" } | { state: "ready"; invite: Invite } | { state: "unusable"; message: string };

export function InviteScreen({ code, person, onJoined, onSignedOut }: { code: string; person: SignedInPerson | null; onJoined: (person: SignedInPerson) => void; onSignedOut: () => void }) {
  const [link, setLink] = useState<Link>({ state: "loading" });
  const address = `/api/invites/${encodeURIComponent(code)}`;

  useEffect(() => {
    let current = true;
    request("GET", address, inviteSchema, "Opening the invite")
      .then((invite) => current && setLink({ state: "ready", invite }))
      .catch((error: unknown) => current && setLink({ state: "unusable", message: messageOf(error) }));
    return () => {
      current = false;
    };
  }, [address]);

  if (link.state === "unusable") {
    return (
      <AccountLayout title="Join a project">
        <EmptyState
          icon={<Link2Off size={20} />}
          title="This invite cannot be used"
          action={
            person ? (
              <ButtonLink href="/inbox" icon={<House size={16} aria-hidden="true" />}>
                Go to your projects
              </ButtonLink>
            ) : (
              <ButtonLink href="/inbox/sign-in" icon={<LogIn size={16} aria-hidden="true" />}>
                Go to sign-in
              </ButtonLink>
            )
          }
        >
          {link.message}
        </EmptyState>
      </AccountLayout>
    );
  }

  const invite = link.state === "ready" ? link.invite : null;
  const title = invite ? `Join ${invite.project.name}` : "Join a project";
  const intro = invite ? (
    <>
      {invite.invited_by ? `${invite.invited_by.name} invited you` : "You are invited"} to review <strong>{invite.project.name}</strong> with Pinpoint, as <strong>{invite.role}</strong>. The link works until {exactTime(invite.expires_at)}.
    </>
  ) : (
    <Skeleton width="85%" />
  );

  return person ? (
    <AccountLayout title={title} intro={intro}>
      <JoinAsMe address={address} person={person} ready={invite !== null} onJoined={onJoined} onSignedOut={onSignedOut} />
    </AccountLayout>
  ) : (
    <AccountLayout
      title={title}
      intro={intro}
      foot={
        <>
          Already have an account on this server? <a href={`/inbox/sign-in?next=${encodeURIComponent(`/inbox/invite/${code}`)}`}>Sign in first</a>, then you come back here.
        </>
      }
    >
      <JoinAsNew address={address} ready={invite !== null} onJoined={onJoined} />
    </AccountLayout>
  );
}

function JoinAsMe({ address, person, ready, onJoined, onSignedOut }: { address: string; person: SignedInPerson; ready: boolean; onJoined: (person: SignedInPerson) => void; onSignedOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ message: string; member: boolean } | null>(null);

  const join = async () => {
    setBusy(true);
    setProblem(null);
    try {
      onJoined((await request("POST", `${address}/accept`, joinedSchema, "Joining")).person);
    } catch (error) {
      setProblem({ message: messageOf(error), member: error instanceof ApiFailure && error.code === "already_member" });
      setBusy(false);
    }
  };

  const signOut = async () => {
    try {
      await send("POST", "/api/auth/sign-out", "Signing out");
    } finally {
      onSignedOut();
    }
  };

  return (
    <div className="account-form">
      {problem ? (
        <Alert tone={problem.member ? "info" : "danger"}>
          {problem.message}
          {problem.member ? (
            <>
              {" "}
              <a href="/inbox">Go to your projects</a>.
            </>
          ) : null}
        </Alert>
      ) : null}
      <div className="invite-me">
        <span className="small soft">Joining as</span>
        <b>{person.name}</b>
        <span className="small soft">{person.email}</span>
      </div>
      <Button look="primary" wide icon={<UserPlus size={16} aria-hidden="true" />} busy={busy} busyText="Joining…" disabled={!ready} onClick={() => void join()}>
        Join the project
      </Button>
      <Button look="ghost" wide icon={<LogOut size={16} aria-hidden="true" />} onClick={() => void signOut()}>
        Not you? Sign out
      </Button>
    </div>
  );
}

function JoinAsNew({ address, ready, onJoined }: { address: string; ready: boolean; onJoined: (person: SignedInPerson) => void }) {
  const form = useForm(joinSchema, { name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const failure = useFailure();
  const boxes = useRef<Record<string, HTMLInputElement | null>>({});
  const box = (name: string) => (el: HTMLInputElement | null) => void (boxes.current[name] = el);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const data = form.submit();
    if (!data) {
      const wrong = form.firstWrong();
      if (wrong) boxes.current[wrong]?.focus();
      return;
    }
    setBusy(true);
    failure.clear();
    try {
      onJoined((await request("POST", `${address}/accept`, joinedSchema, "Joining", data)).person);
    } catch (error) {
      failure.show(error);
      setBusy(false);
    }
  };

  return (
    <form className="account-form" onSubmit={submit} noValidate aria-busy={!ready || undefined}>
      <FailureAlert failure={failure} />
      <div className="account-pair">
        <TextField {...form.field("name")} ref={box("name")} label="Your name" hint="Shown to your team beside what you do." autoComplete="name" autoFocus disabled={!ready} />
        <TextField {...form.field("email")} ref={box("email")} label="Email" type="email" autoComplete="username" inputMode="email" disabled={!ready} />
      </div>
      <PasswordField {...form.field("password")} ref={box("password")} label="Password" hint={`At least ${PASSWORD_MIN} characters. A few words together work well.`} autoComplete="new-password" disabled={!ready} />
      <Button type="submit" look="primary" wide busy={busy} busyText="Joining…" disabled={!ready || failure.waiting}>
        Join and sign in
      </Button>
    </form>
  );
}

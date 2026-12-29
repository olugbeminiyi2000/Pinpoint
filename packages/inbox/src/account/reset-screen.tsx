// Choosing a new password from a one-time link (design.md 11.6), made by whoever runs the server
// with `pinpoint-server reset-password`. The link is read first, so a used one says so at once.
import { newPasswordSchema, resetLinkSchema, signedInPersonSchema, PASSWORD_MIN, type ResetLink, type SignedInPerson } from "@pinpointjs/shared/account";
import { Link2Off, LogIn } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { messageOf, request } from "../lib/api";
import { useForm } from "../lib/use-form";
import { Alert } from "../ui/alert";
import { Button, ButtonLink } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { PasswordField } from "../ui/password-field";
import { Skeleton } from "../ui/skeleton";
import { AccountLayout } from "./account-layout";

type Link = { state: "loading" } | { state: "ready"; link: ResetLink } | { state: "unusable"; message: string };

export function ResetScreen({ token, onSignedIn }: { token: string; onSignedIn: (person: SignedInPerson) => void }) {
  const [link, setLink] = useState<Link>({ state: "loading" });
  const form = useForm(newPasswordSchema, { password: "" });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const box = useRef<HTMLInputElement | null>(null);
  const address = `/api/auth/reset/${encodeURIComponent(token)}`;

  useEffect(() => {
    let current = true;
    request("GET", address, resetLinkSchema, "Opening the link")
      .then((found) => current && setLink({ state: "ready", link: found }))
      .catch((error: unknown) => current && setLink({ state: "unusable", message: messageOf(error) }));
    return () => {
      current = false;
    };
  }, [address]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const data = form.submit();
    if (!data) {
      box.current?.focus();
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      onSignedIn(await request("POST", address, signedInPersonSchema, "Changing the password", data));
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  };

  if (link.state === "unusable") {
    return (
      <AccountLayout title="Choose a new password">
        <EmptyState icon={<Link2Off size={20} />} title="This link cannot be used" action={<ButtonLink href="/inbox/sign-in" icon={<LogIn size={16} aria-hidden="true" />}>Go to sign-in</ButtonLink>}>
          {link.message}
        </EmptyState>
      </AccountLayout>
    );
  }

  return (
    <AccountLayout
      title="Choose a new password"
      intro={
        link.state === "ready" ? (
          <>
            For <strong className="reset-who">{link.link.name}</strong> ({link.link.email}). You will be signed out everywhere else.
          </>
        ) : (
          <Skeleton width="80%" />
        )
      }
    >
      <form className="account-form" onSubmit={submit} noValidate aria-busy={link.state === "loading" || undefined}>
        {failure ? <Alert>{failure}</Alert> : null}
        <PasswordField {...form.field("password")} ref={box} label="New password" hint={`At least ${PASSWORD_MIN} characters. A few words together work well.`} autoComplete="new-password" autoFocus disabled={link.state === "loading"} />
        <Button type="submit" look="primary" wide busy={busy} busyText="Saving…" disabled={link.state === "loading"}>
          Save and sign in
        </Button>
      </form>
    </AccountLayout>
  );
}

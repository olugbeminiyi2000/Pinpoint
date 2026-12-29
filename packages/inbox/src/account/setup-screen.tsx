// Setting up a new server (design.md 11.6): the first person becomes its Owner. The setup code
// proves they run the server: it is printed in the server's log at start.
import { setupSchema, signedInPersonSchema, PASSWORD_MIN, type SignedInPerson } from "@pinpointjs/shared/account";
import { useRef, useState, type FormEvent } from "react";
import { request } from "../lib/api";
import { useFailure } from "../lib/use-failure";
import { useForm } from "../lib/use-form";
import { Button } from "../ui/button";
import { PasswordField } from "../ui/password-field";
import { TextField } from "../ui/text-field";
import { AccountLayout } from "./account-layout";
import { FailureAlert } from "./failure-alert";

export function SetupScreen({ onSignedIn }: { onSignedIn: (person: SignedInPerson) => void }) {
  const form = useForm(setupSchema, { code: "", name: "", email: "", password: "" });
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
      onSignedIn(await request("POST", "/api/auth/setup", signedInPersonSchema, "Setting up", data));
    } catch (error) {
      failure.show(error);
      setBusy(false);
    }
  };

  return (
    <AccountLayout
      title="Set up Pinpoint"
      intro="Nobody has set this server up yet. You will be its Owner: you can do everything on every project, and invite your team."
    >
      <form className="account-form" onSubmit={submit} noValidate>
        <FailureAlert failure={failure} />
        <TextField
          {...form.field("code")}
          ref={box("code")}
          label="Setup code"
          hint={
            <>
              Printed in the server's log when it started, like <code className="nowrap">ABCD-EFGH-JKMN</code>.
            </>
          }
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          className="setup-code"
          autoFocus
        />
        <div className="account-pair">
          <TextField {...form.field("name")} ref={box("name")} label="Your name" hint="Shown to your team beside what you do." autoComplete="name" />
          <TextField {...form.field("email")} ref={box("email")} label="Email" type="email" autoComplete="username" inputMode="email" />
        </div>
        <PasswordField {...form.field("password")} ref={box("password")} label="Password" hint={`At least ${PASSWORD_MIN} characters. A few words together work well.`} autoComplete="new-password" />
        <Button type="submit" look="primary" wide busy={busy} disabled={failure.waiting} busyText="Setting up…">
          Set up and sign in
        </Button>
      </form>
    </AccountLayout>
  );
}

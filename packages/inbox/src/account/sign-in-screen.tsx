// Signing in (design.md 11, M3 step 1): email and password. A wrong one gets the same words
// whichever was wrong; too many wrong tries are told how long to wait.
import { signedInPersonSchema, signInSchema, type SignedInPerson } from "@pinpointjs/shared/account";
import { useRef, useState, type FormEvent } from "react";
import { request } from "../lib/api";
import { useFailure } from "../lib/use-failure";
import { useForm } from "../lib/use-form";
import { Button } from "../ui/button";
import { PasswordField } from "../ui/password-field";
import { TextField } from "../ui/text-field";
import { AccountLayout } from "./account-layout";
import { FailureAlert } from "./failure-alert";

export function SignInScreen({ onSignedIn }: { onSignedIn: (person: SignedInPerson) => void }) {
  const form = useForm(signInSchema, { email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const failure = useFailure();
  const boxes = useRef<Record<string, HTMLInputElement | null>>({});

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
      onSignedIn(await request("POST", "/api/auth/sign-in", signedInPersonSchema, "Signing in", data));
    } catch (error) {
      failure.show(error);
      setBusy(false);
    }
  };

  return (
    <AccountLayout
      title="Sign in to Pinpoint"
      intro="See and answer the comments left on your apps."
      foot="Forgot your password? Ask whoever runs this Pinpoint server for a link to choose a new one."
    >
      <form className="account-form" onSubmit={submit} noValidate>
        <FailureAlert failure={failure} />
        <TextField {...form.field("email")} ref={(el) => void (boxes.current.email = el)} label="Email" type="email" autoComplete="username" inputMode="email" autoFocus />
        <PasswordField {...form.field("password")} ref={(el) => void (boxes.current.password = el)} label="Password" autoComplete="current-password" />
        <Button type="submit" look="primary" wide busy={busy} disabled={failure.waiting} busyText="Signing in…">
          Sign in
        </Button>
      </form>
    </AccountLayout>
  );
}

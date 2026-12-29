// The alert above a sign-in form. A wait for too many wrong tries counts down on screen; a screen
// reader hears the wait once, not a new number every second.
import type { useFailure } from "../lib/use-failure";
import { Alert } from "../ui/alert";

export function FailureAlert({ failure }: { failure: ReturnType<typeof useFailure> }) {
  if (!failure.message) return null;
  if (!failure.counting) return <Alert>{failure.message}</Alert>;
  return (
    <Alert>
      Too many wrong tries. Wait <span className="failure-wait" aria-hidden="true">{failure.counting.shown}</span>
      <span className="visually-hidden">{failure.counting.heard}</span>, then try again.
    </Alert>
  );
}

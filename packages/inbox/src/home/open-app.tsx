// "Open the app" (D-111): the app's page in a new tab with Pinpoint on, the easy way to turn Pinpoint
// on again after turning it off on the app. It goes only to the project's own first address, which
// an Admin set; `?pp=1` there is what the loader wakes on (design.md 5.2). Waking only shows the
// bar: sending still needs a sign-in, checked by the server.
import { AppWindow, MapPinned } from "lucide-react";
import { ButtonLink } from "../ui/button";
import { Hint } from "../ui/hint";

// The address with Pinpoint on, or null when it is not an app address (http or https, origin only).
export function withPinpoint(address: string): string | null {
  try {
    const url = new URL(address);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.origin !== address) return null;
    url.searchParams.set("pp", "1");
    return url.toString();
  } catch {
    return null;
  }
}

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;

// Open in app (13.3, D-158): the page a comment was made on, with Pinpoint on (`pp=1`) and told to
// go to the comment (`pp_open`). Its own address when that is one of the app's addresses an Admin
// set; otherwise the same path on the first of them. Null when the project has no address.
export function openInApp(pageUrl: string, appAddresses: readonly string[], number: string): string | null {
  try {
    const page = new URL(pageUrl);
    const usable = appAddresses.filter((address) => withPinpoint(address) !== null);
    const base = usable.find((address) => address === page.origin) ?? usable[0];
    if (!base) return null;
    const url = new URL(page.pathname + page.search + page.hash, base);
    // Set, not added: a `pp` or `pp_open` already on the saved address is replaced.
    url.searchParams.set("pp", "1");
    url.searchParams.set("pp_open", number);
    return url.toString();
  } catch {
    return null;
  }
}

// The button on a comment, beside the page it was made on.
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

// The button, beside Open comments.
export function OpenAppButton({ address, name }: { address: string; name: string }) {
  const link = withPinpoint(address);
  if (!link) return null;
  return (
    <Hint text={`Opens ${address} in a new tab, with Pinpoint on`}>
      <ButtonLink href={link} {...NEW_TAB} icon={<AppWindow size={16} aria-hidden="true" />} aria-label={`Open ${name} with Pinpoint on`}>
        Open the app
      </ButtonLink>
    </Hint>
  );
}

// The small icon, where a card has no room for words.
export function OpenAppIcon({ address, name }: { address: string; name: string }) {
  const link = withPinpoint(address);
  if (!link) return null;
  return (
    <Hint text={`Open ${name} with Pinpoint on`}>
      <a className="manage-link" href={link} {...NEW_TAB} aria-label={`Open ${name} with Pinpoint on`}>
        <AppWindow size={16} aria-hidden="true" />
      </a>
    </Hint>
  );
}

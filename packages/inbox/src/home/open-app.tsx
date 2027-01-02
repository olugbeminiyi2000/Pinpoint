import { AppWindow, MapPinned } from "lucide-react";
import { ButtonLink } from "../ui/button";
import { Hint } from "../ui/hint";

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

export function openInApp(pageUrl: string, appAddresses: readonly string[], number: string): string | null {
  try {
    const page = new URL(pageUrl);
    const usable = appAddresses.filter((address) => withPinpoint(address) !== null);
    const base = usable.find((address) => address === page.origin) ?? usable[0];
    if (!base) return null;
    const url = new URL(page.pathname + page.search + page.hash, base);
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

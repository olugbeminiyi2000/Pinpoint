// Buttons, coloured by what they do (D-093): the one main action of a screen in blue, the others
// outlined, quiet ones plain, one that removes or deletes red (D-103). A button waiting on the
// server shows a turning ring and its own words for the wait, and cannot be pressed twice.
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { Spinner } from "./spinner";
import "./button.css";

type Look = "primary" | "secondary" | "ghost" | "danger";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  look?: Look;
  icon?: ReactNode;
  busy?: boolean;
  busyText?: string; // "Signing in…": said while busy
  wide?: boolean;
  iconAfter?: ReactNode; // a mark after the words, such as the arrow of a button that opens a menu
};

export function Button({ look = "secondary", icon, iconAfter, busy = false, busyText, wide = false, children, className, disabled, type = "button", ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={["button", `button-${look}`, wide ? "button-wide" : "", className ?? ""].filter(Boolean).join(" ")}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      {busy ? <Spinner /> : icon}
      <span>{busy && busyText ? busyText : children}</span>
      {busy ? null : iconAfter}
    </button>
  );
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { look?: Look; icon?: ReactNode; iconAfter?: ReactNode; wide?: boolean };

// A link that looks like a button: it goes to another page.
export function ButtonLink({ look = "secondary", icon, iconAfter, wide = false, children, className, ...rest }: LinkProps) {
  return (
    <a {...rest} className={["button", `button-${look}`, wide ? "button-wide" : "", className ?? ""].filter(Boolean).join(" ")}>
      {icon}
      <span>{children}</span>
      {iconAfter}
    </a>
  );
}

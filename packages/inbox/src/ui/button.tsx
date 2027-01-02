import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { Spinner } from "./spinner";
import "./button.css";

type Look = "primary" | "secondary" | "ghost" | "danger";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  look?: Look;
  icon?: ReactNode;
  busy?: boolean;
  busyText?: string;
  wide?: boolean;
  iconAfter?: ReactNode;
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

export function ButtonLink({ look = "secondary", icon, iconAfter, wide = false, children, className, ...rest }: LinkProps) {
  return (
    <a {...rest} className={["button", `button-${look}`, wide ? "button-wide" : "", className ?? ""].filter(Boolean).join(" ")}>
      {icon}
      <span>{children}</span>
      {iconAfter}
    </a>
  );
}

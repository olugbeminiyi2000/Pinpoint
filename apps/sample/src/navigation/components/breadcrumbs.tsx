import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { BackButton } from "./back-button";

export interface Crumb {
  label: string;
  href?: string;
}

// Breadcrumbs go up the structure; the Back button first goes back to where the person came from.
// Steps that open a page are links in the brand colour; the page you are on is dark (D-039).
export function Breadcrumbs({ trail }: { trail: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-faint">
      <BackButton />
      {trail.map((crumb, i) => (
        <Fragment key={crumb.label}>
          {i > 0 ? <ChevronRight aria-hidden className="size-3.5" /> : null}
          {i === trail.length - 1 ? (
            <span aria-current="page" className="font-medium text-ink">{crumb.label}</span>
          ) : crumb.href ? (
            <Link href={crumb.href} className="text-brand hover:underline">{crumb.label}</Link>
          ) : (
            <span>{crumb.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}

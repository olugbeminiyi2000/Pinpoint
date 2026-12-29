// The head of a page opened from another (D-103): a Back button and blue breadcrumbs saying where
// it sits, then its title with its tags and its actions on the right.
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { appLink } from "../lib/router";
import { Hint } from "./hint";
import "./page-head.css";

type Crumb = { to: string; label: string };

export function PageHead({ trail, here, title, tags, intro, actions }: { trail: Crumb[]; here: string; title: ReactNode; tags?: ReactNode; intro?: ReactNode; actions?: ReactNode }) {
  const back = trail[trail.length - 1]!;
  return (
    <header className="page-head">
      <nav className="crumbs" aria-label="Where you are">
        <Hint text={`Back to ${back.label}`}>
          <a className="back-button" {...appLink(back.to)} aria-label={`Back to ${back.label}`}>
            <ArrowLeft size={16} aria-hidden="true" />
          </a>
        </Hint>
        <ol className="crumb-list">
          {trail.map((crumb) => (
            <li key={crumb.to}>
              <a {...appLink(crumb.to)}>{crumb.label}</a>
            </li>
          ))}
          <li aria-current="page">{here}</li>
        </ol>
      </nav>
      <div className="page-title-row">
        <div className="page-title">
          <h1>{title}</h1>
          {tags}
        </div>
        {actions ? <div className="page-actions">{actions}</div> : null}
      </div>
      {intro ? <p className="soft page-intro">{intro}</p> : null}
    </header>
  );
}

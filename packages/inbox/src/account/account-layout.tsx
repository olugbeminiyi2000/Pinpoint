// The frame of the screens before someone is signed in. Two halves on a wide screen: Pinpoint's
// mark and what it does on the left, the form on the right, sized so the longest form (setting up)
// fits a laptop screen without scrolling. On a narrow screen the left half becomes a band on top.
// The blue half moves gently (light drifting behind, the scene playing) and the page eases in.
import { Bot, FileCode2, MousePointerClick } from "lucide-react";
import type { ReactNode } from "react";
import { PinpointMark } from "../ui/mark";
import "./account-layout.css";
import { PinpointScene } from "./pinpoint-scene";

const POINTS = [
  { icon: MousePointerClick, words: "Reviewers point at the exact part of the page they mean." },
  { icon: FileCode2, words: "Each comment knows the file and line it came from." },
  { icon: Bot, words: "Your coding agent can pick it up and fix it." },
];

export function AccountLayout({ title, intro, children, foot }: { title: string; intro?: ReactNode; children: ReactNode; foot?: ReactNode }) {
  return (
    <div className="account">
      <aside className="account-side" aria-label="About Pinpoint">
        <div className="account-brand">
          <span className="account-tile">
            <PinpointMark size={36} />
          </span>
          <span className="account-name">Pinpoint</span>
        </div>
        <PinpointScene />
        <div className="account-about">
          <p className="account-tagline">Feedback pinned to the exact spot in your app.</p>
          <ul className="account-points">
            {POINTS.map(({ icon: Icon, words }) => (
              <li key={words}>
                <Icon size={18} aria-hidden="true" />
                <span>{words}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
      <main className="account-main">
        <section className="account-panel" aria-labelledby="account-title">
          <header className="account-head">
            <h1 id="account-title">{title}</h1>
            {intro ? <p className="soft">{intro}</p> : null}
          </header>
          {children}
          {foot ? <p className="account-foot small soft">{foot}</p> : null}
        </section>
      </main>
    </div>
  );
}

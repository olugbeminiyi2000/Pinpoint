import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { useHint } from "./hint";
import { Icon, Key, type IconName } from "./icons";
import { THEME_CHOICES, type ThemeChoice } from "./theme";

export type Tip = { press: (IconName | `key:${string}`)[]; does: string };

const USE_THE_PAGE: Tip = { press: ["key:Alt", "key:C"], does: "Use the page as normal" };
export const TIPS_FOLLOWING: Tip[] = [
  { press: ["click"], does: "Click to choose" },
  { press: ["area"], does: "Drag to mark an area" },
  { press: ["key:↑", "key:↓"], does: "More, less" },
  { press: ["key:←", "key:→"], does: "Next to it" },
  { press: ["key:F"], does: "Freeze the page" },
  USE_THE_PAGE,
];
export const TIPS_SELECTED: Tip[] = [
  { press: ["rightClick"], does: "Comment" },
  { press: ["key:Enter"], does: "Quick comment" },
  { press: ["key:↑", "key:↓", "key:←", "key:→"], does: "Adjust the box" },
  { press: ["key:Esc"], does: "Undo choice" },
  USE_THE_PAGE,
];

function Press({ press }: { press: Tip["press"] }) {
  return (
    <span class="press">
      {press.map((p) => (p.startsWith("key:") ? <Key key={p}>{p.slice(4)}</Key> : <Icon key={p} name={p as IconName} size={14} />))}
    </span>
  );
}

export function Tips({ tips }: { tips: Tip[] }) {
  return (
    <span class="tips">
      {tips.map((tip) => (
        <span class="tip" key={tip.does}>
          <Press press={tip.press} />
          {tip.does}
        </span>
      ))}
    </span>
  );
}

const TIPS_KEY = "pp:tips";
export function readShowTips(win: Window): boolean {
  try {
    return win.localStorage.getItem(TIPS_KEY) !== "off";
  } catch {
    return true;
  }
}
export function saveShowTips(win: Window, show: boolean): void {
  try {
    if (show) win.localStorage.removeItem(TIPS_KEY);
    else win.localStorage.setItem(TIPS_KEY, "off");
  } catch {
  }
}

type Row = { press: Tip["press"]; does: ComponentChildren };
const HELP: { title: string; rows: Row[] }[] = [
  {
    title: "Turning it on and off",
    rows: [
      { press: ["key:Alt", "key:C"], does: "Open Pinpoint, or turn comment mode on and off" },
      { press: ["pick"], does: "Comment button: turn comment mode on and off" },
      { press: ["key:Alt", "key:C"], does: "Use the page as normal, for example to open a menu or a tab. Press once to pause comment mode, and again to come back. Open menus stay open." },
      { press: ["power"], does: "End Review closes Pinpoint and reloads the page" },
    ],
  },
  {
    title: "Choosing what to comment on",
    rows: [
      { press: ["click"], does: "Click a part of the page to choose it. The blue box stays on it." },
      { press: ["area"], does: "Drag to mark an area" },
      { press: ["words"], does: "Outside comment mode, highlight some text to comment on it" },
      { press: ["key:Esc"], does: "Undo your choice. Press again to leave comment mode." },
      { press: ["key:F"], does: "Freeze the page, so a tooltip or a message that goes by itself stays while you comment on it. Press F again, or the pause button, to unfreeze it." },
    ],
  },
  {
    title: "Getting the box just right",
    rows: [
      { press: ["key:↑"], does: "Include more: the box grows to take in what's around it" },
      { press: ["key:↓"], does: "Include less: the box shrinks back to something smaller" },
      { press: ["key:←", "key:→"], does: "Move to the next thing beside it" },
    ],
  },
  {
    title: "Commenting",
    rows: [
      { press: ["rightClick"], does: "Choose Change, Bug, Question or Note" },
      { press: ["key:Enter"], does: "Comment straight away, as a change" },
      { press: ["key:Ctrl", "key:Enter"], does: "Send your comment" },
    ],
  },
];

type HelpProps = {
  showTips: boolean;
  bottom: number;
  onShowTips: (show: boolean) => void;
  onClose: () => void;
  account?: { name: string; onSignOut: () => void } | null;
  theme?: { choice: ThemeChoice; onChoose: (choice: ThemeChoice) => void } | null;
};

export function HelpPanel({ showTips, bottom, onShowTips, onClose, account = null, theme = null }: HelpProps) {
  const panel = useRef<HTMLDivElement>(null);
  const closeHint = useHint({ text: "Close", keys: "Esc" });
  useEffect(() => panel.current?.focus({ preventScroll: true }), []);
  return (
    <div
      ref={panel}
      class="help"
      style={{ bottom: `${bottom}px` }}
      role="dialog"
      aria-label="How to use Pinpoint"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <div class="help-head">
        <h2>How to use Pinpoint</h2>
        <button type="button" class="icon-button" aria-label="Close" {...closeHint.props} onClick={onClose}>
          <Icon name="close" />
        </button>
        {closeHint.card}
      </div>
      {account && (
        <div class="row help-account">
          <span class="count">Signed in as {account.name}</span>
          <button type="button" class="notice-link notice-action" onClick={account.onSignOut}>
            Sign out
          </button>
        </div>
      )}
      {HELP.map((group) => (
        <section key={group.title}>
          <h3>{group.title}</h3>
          <dl>
            {group.rows.map((row, i) => (
              <div class="help-row" key={i}>
                <dt>
                  <Press press={row.press} />
                </dt>
                <dd>{row.does}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <label class="check help-switch">
        <input type="checkbox" checked={showTips} onChange={(event) => onShowTips((event.currentTarget as HTMLInputElement).checked)} />
        Show tips in comment mode
      </label>
      {theme && (
        <section class="help-theme">
          <h3 id="pp-theme-label">Colours</h3>
          <div class="kinds" role="group" aria-labelledby="pp-theme-label">
            {THEME_CHOICES.map(({ choice, words }) => (
              <button key={choice} type="button" aria-pressed={theme.choice === choice} onClick={() => theme.onChoose(choice)}>
                {words}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

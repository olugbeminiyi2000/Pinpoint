// Your colours (D-180), from the account menu: light, dark or like this computer, and your own main
// colour, for the inbox and the widget alike. Whatever colour is picked, Pinpoint works out a light
// and a dark version that stay readable (WCAG, 4.5:1 or more), and the preview shows both as they
// will look, saying when a version was moved and how far it reads. Reset to default goes back to
// Pinpoint's blue and the computer's choice. "Colour the page too" (D-183) tints every background,
// border and word with the colour's hue, never less readable than Pinpoint's own. Nothing changes
// until Save.
import { DEFAULT_ACCENT, HEX_COLOUR, READABLE, readableAccent, tintColours, type ThemeAccent } from "@pinpointjs/shared/appearance";
import type { Appearance } from "@pinpointjs/shared/account";
import { Check, ExternalLink, RotateCcw } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { messageOf } from "../lib/api";
import { saveAppearance, useAppearance } from "../lib/appearance";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Dialog, DialogFoot } from "../ui/dialog";
import { Hint } from "../ui/hint";
import { TextField } from "../ui/text-field";
import "./colours-dialog.css";

// A few to start from; any other is typed or picked.
const PRESETS: [colour: string, name: string][] = [
  [DEFAULT_ACCENT, "Pinpoint blue"],
  ["#0f766e", "Teal"],
  ["#15803d", "Green"],
  ["#7c3aed", "Purple"],
  ["#c2410c", "Orange"],
  ["#be123c", "Red"],
  ["#db2777", "Pink"],
  ["#475569", "Slate"],
];

const THEMES: [Appearance["theme"], string][] = [
  ["computer", "Like this computer"],
  ["light", "Light"],
  ["dark", "Dark"],
];

// Pinpoint's own two versions of its blue, as tokens.css holds them: what Reset to default shows.
const OWN: { light: ThemeAccent; dark: ThemeAccent } = {
  light: { ...readableAccent(DEFAULT_ACCENT).light },
  dark: { accent: "#7c9cff", strong: "#a9bdff", ink: "#0b1220", ratio: readableAccent("#7c9cff").dark.ratio, changed: false },
};

const HEX_WRONG = "Write # and six hexadecimal digits, as #2f5bd3.";

export function ColoursDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const saved = useAppearance();
  const [theme, setTheme] = useState(saved.theme);
  const [accent, setAccent] = useState<string | null>(saved.accent);
  const [tint, setTint] = useState(saved.tint === true);
  const [typed, setTyped] = useState(saved.accent ?? DEFAULT_ACCENT);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // Opened again: from what is saved.
  useEffect(() => {
    if (!open) return;
    setTheme(saved.theme);
    setAccent(saved.accent);
    setTint(saved.tint === true);
    setTyped(saved.accent ?? DEFAULT_ACCENT);
    setFailed(null);
  }, [open]);

  const typedRight = HEX_COLOUR.test(typed.trim().toLowerCase());
  const choose = (colour: string | null) => {
    setAccent(colour === DEFAULT_ACCENT ? null : colour);
    setTyped(colour ?? DEFAULT_ACCENT);
  };
  const versions = accent === null ? OWN : readableAccent(accent);
  const unchanged = theme === saved.theme && accent === saved.accent && tint === (saved.tint === true);
  const isDefault = theme === "computer" && accent === null && !tint;
  const page = tint ? tintColours(accent ?? DEFAULT_ACCENT) : null;

  const save = async () => {
    setBusy(true);
    setFailed(null);
    try {
      await saveAppearance({ theme, accent, tint });
      onClose();
    } catch (error) {
      setFailed(`They show in this browser, but were not saved with you, so the widget and your other browsers keep the old ones. ${messageOf(error)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Your colours" intro="For you alone, in the inbox and in the widget on your apps' pages." wide>
      <div className="colours">
        <fieldset className="colours-part">
          <legend className="colours-legend">Light or dark</legend>
          <div className="colours-themes" role="radiogroup" aria-label="Light or dark">
            {THEMES.map(([value, words]) => (
              <button key={value} type="button" role="radio" aria-checked={theme === value} className="colours-theme" onClick={() => setTheme(value)}>
                {words}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="colours-part">
          <legend className="colours-legend">Main colour</legend>
          <p className="small soft colours-why">Buttons, links and what is chosen. The colours that say where a comment stands stay the same for everyone.</p>
          <div className="colours-swatches" role="radiogroup" aria-label="Main colour">
            {PRESETS.map(([colour, name]) => {
              const on = (accent ?? DEFAULT_ACCENT) === colour;
              return (
                <Hint key={colour} text={name}>
                  <button type="button" role="radio" aria-checked={on} aria-label={name} className="colours-swatch" style={{ "--swatch": colour } as CSSProperties} onClick={() => choose(colour)}>
                    {on ? <Check size={16} aria-hidden="true" /> : null}
                  </button>
                </Hint>
              );
            })}
          </div>
          <div className="colours-own">
            <label className="colours-picker">
              <span className="visually-hidden">Pick any colour</span>
              <input type="color" value={accent ?? DEFAULT_ACCENT} onChange={(event) => choose(event.target.value.toLowerCase())} />
            </label>
            <TextField
              label="Or write it"
              value={typed}
              spellCheck={false}
              autoComplete="off"
              maxLength={7}
              error={typedRight ? null : HEX_WRONG}
              onChange={(event) => {
                const value = event.target.value;
                setTyped(value);
                if (HEX_COLOUR.test(value.trim().toLowerCase())) setAccent(value.trim().toLowerCase() === DEFAULT_ACCENT ? null : value.trim().toLowerCase());
              }}
            />
          </div>
          <label className="colours-tint">
            <input type="checkbox" checked={tint} onChange={(event) => setTint(event.target.checked)} />
            <span>
              <span className="colours-tint-name">Colour the page too</span>
              <span className="small soft">A soft tint of your colour on backgrounds, borders and words, never harder to read than Pinpoint's own.</span>
            </span>
          </label>
        </fieldset>

        <div className="colours-part">
          <p className="colours-legend">How it will look</p>
          <div className="colours-previews">
            <Preview side="light" version={versions.light} chosen={accent} page={page?.light ?? null} />
            <Preview side="dark" version={versions.dark} chosen={accent} page={page?.dark ?? null} />
          </div>
        </div>

        {failed ? <Alert title="Your colours were not saved">{failed}</Alert> : null}
      </div>
      <DialogFoot>
        <Button
          look="ghost"
          icon={<RotateCcw size={16} aria-hidden="true" />}
          className="colours-reset"
          disabled={isDefault}
          onClick={() => {
            setTheme("computer");
            setTint(false);
            choose(null);
          }}
        >
          Reset to default
        </Button>
        <Button onClick={onClose}>Cancel</Button>
        <Button look="primary" busy={busy} busyText="Saving…" disabled={unchanged || !typedRight} onClick={() => void save()}>
          Save
        </Button>
      </DialogFoot>
    </Dialog>
  );
}

// One theme's look: the page's own colours for that theme (color-scheme), the main colour's version
// for it, a button, a link and something chosen on a card over the page, and how far it reads. With
// the page coloured too, the page, card, borders and words are the tinted ones.
const PREVIEWED = ["page", "panel", "line", "ink", "soft"];
function Preview({ side, version, chosen, page }: { side: "light" | "dark"; version: ThemeAccent; chosen: string | null; page: Record<string, string> | null }) {
  const tinted = Object.fromEntries(PREVIEWED.filter((name) => page?.[name]).map((name) => [`--${name}`, page![name]]));
  const style = {
    ...tinted, colorScheme: side, "--accent": version.accent, "--accent-strong": version.strong, "--accent-ink": version.ink, "--accent-soft": `color-mix(in srgb, ${version.accent} ${side === "light" ? 10 : 16}%, transparent)` } as CSSProperties;
  return (
    <figure className="colours-preview" style={style} aria-label={`${side === "light" ? "Light" : "Dark"}: how it will look`}>
      <figcaption className="colours-side">{side === "light" ? "Light" : "Dark"}</figcaption>
      <div className="colours-sample">
        <span className="colours-sample-card" aria-hidden="true">
          <b>Total is wrong after a refund</b>
          <span className="small soft">SAMPLE-14, by Ada Lovelace</span>
        </span>
        <span className="button button-primary colours-sample-button" aria-hidden="true">
          Reply
        </span>
        <span className="colours-sample-link" aria-hidden="true">
          <ExternalLink size={14} />
          Open in Pinpoint
        </span>
        <span className="colours-sample-chosen" aria-hidden="true">
          Waiting on you
        </span>
      </div>
      <p className="small colours-ratio">
        <span className="colours-ratio-figure">{version.ratio.toFixed(1)}:1</span> <span className="soft">readable (at least {READABLE}:1 needed)</span>
      </p>
      {chosen && version.changed ? (
        <p className="small soft colours-moved">
          {side === "light" ? "Made darker" : "Made lighter"} here so words on it and around it can be read:{" "}
          <span className="colours-dot" style={{ "--swatch": version.accent } as CSSProperties} aria-hidden="true" />
          <span className="mono">{version.accent}</span>
        </p>
      ) : null}
    </figure>
  );
}

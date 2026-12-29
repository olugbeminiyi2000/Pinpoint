// Text to copy into somewhere else (D-103): an invite link, the lines that put Pinpoint in an app.
// The Copy button says when it worked; where the browser refuses, the text is selected instead so
// it can be copied by hand.
import { Check, ChevronDown, ChevronUp, Copy } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "./button";
import "./copy-box.css";

// FOLDED_LINES: how many lines a long text shows until it is opened (D-167). Copy always takes all of it.
const FOLDED_LINES = 10;

// `fold`: a long text opens folded to its first lines, with a button to read the rest.
export function CopyBox({ label, text, file, fold }: { label: string; text: string; file?: string; fold?: { more: string; less: string } }) {
  const [copied, setCopied] = useState<"no" | "yes" | "by-hand">("no");
  const [open, setOpen] = useState(false);
  const folds = fold !== undefined && text.split("\n").length > FOLDED_LINES;
  const folded = folds && !open;
  const textId = useId();
  const box = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    if (copied !== "yes") return;
    const timer = setTimeout(() => setCopied("no"), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const selectAll = () => {
    const range = document.createRange();
    if (!box.current) return;
    range.selectNodeContents(box.current);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      selectAll();
      setCopied("by-hand");
    }
  };

  return (
    <figure className="copy-box">
      <figcaption className="copy-head">
        <span className="copy-label">
          {label}
          {file ? <code className="copy-file">{file}</code> : null}
        </span>
        <Button look="ghost" className="copy-button" icon={copied === "yes" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} onClick={() => void copy()} aria-label={`Copy ${label.toLowerCase()}`}>
          {copied === "yes" ? "Copied" : "Copy"}
        </Button>
      </figcaption>
      <pre ref={box} id={textId} className={folded ? "copy-text copy-folded" : "copy-text"} tabIndex={0}>
        <code>{text}</code>
      </pre>
      {folds ? (
        <Button look="ghost" className="copy-fold" icon={open ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />} aria-expanded={open} aria-controls={textId} onClick={() => setOpen((o) => !o)}>
          {open ? fold.less : fold.more}
        </Button>
      ) : null}
      <span className="visually-hidden" role="status">
        {copied === "yes" ? "Copied" : copied === "by-hand" ? "Selected: press Control and C to copy it" : ""}
      </span>
      {copied === "by-hand" ? <p className="copy-note small soft">The browser would not copy it, so it is selected: press Ctrl+C (or ⌘C) to copy it.</p> : null}
    </figure>
  );
}

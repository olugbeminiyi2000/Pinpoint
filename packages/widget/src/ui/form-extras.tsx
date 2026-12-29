// Links and images added in the new-comment box (D-169): a Figma frame, a document, a mock-up. They
// are sent just after the comment, as its pictures are, and show in the inbox like those added there
// later. Up to the project's most; an image is shrunk in the browser first, as in the inbox (D-156).
import { useEffect, useRef, useState } from "preact/hooks";
import { addressWrong, linkText, NotAnImage, shrinkImage } from "@pinpointjs/shared/extras";
import { LINK_LABEL_MAX, LINK_MAX_CHARS } from "@pinpointjs/shared/limits";
import type { NewExtra } from "../send/api-client";
import { Icon } from "./icons";

const ACCEPTED = "image/png,image/jpeg,image/webp,image/gif";

export type Added = { key: number; extra: NewExtra };

export function FormExtras({ added, most, onChange }: { added: Added[]; most: number; onChange: (next: Added[]) => void }) {
  const [adding, setAdding] = useState<{ address: string; words: string; tried: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const addressBox = useRef<HTMLInputElement>(null);
  const open = adding !== null;
  // The address takes the keyboard once, as the fields open.
  useEffect(() => {
    if (open) addressBox.current?.focus({ preventScroll: true });
  }, [open]);
  const nextKey = useRef(1);
  const full = added.length >= most;
  const push = (extra: NewExtra) => onChange([...added, { key: nextKey.current++, extra }]);

  const wrong = adding ? addressWrong(adding.address) : null;
  const addLink = () => {
    if (!adding) return;
    if (wrong) return setAdding({ ...adding, tried: true });
    push({ kind: "link", url: adding.address.trim(), label: adding.words.trim() || null });
    setAdding(null);
  };
  const addImage = async (chosen: File | undefined) => {
    if (!chosen) return;
    setBusy(true);
    setProblem(null);
    try {
      const shrunk = await shrinkImage(chosen);
      push({ kind: "image", blob: shrunk.blob, width: shrunk.width, height: shrunk.height, name: chosen.name });
    } catch (error) {
      setProblem(error instanceof NotAnImage ? error.message : "That image could not be added.");
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  };
  // Enter adds the link and Esc puts the fields away, without sending or closing the comment.
  const keys = (event: KeyboardEvent) => {
    if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      addLink();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setAdding(null);
    }
  };

  return (
    <div class="extras" role="group" aria-label="Links and images">
      {added.length > 0 && (
        <ul class="extra-chips">
          {added.map(({ key, extra }) => {
            const words = extra.kind === "link" ? linkText({ url: extra.url, label: extra.label }) : extra.name;
            return (
              <li key={key} class="extra-chip">
                <Icon name={extra.kind === "link" ? "link" : "image"} size={14} />
                <span class="extra-chip-words">{words}</span>
                <button type="button" class="extra-chip-off" aria-label={`Take away ${words}`} onClick={() => onChange(added.filter((a) => a.key !== key))}>
                  <Icon name="close" size={12} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {adding ? (
        <div class="link-add">
          <input
            type="url"
            aria-label="The link's address"
            placeholder="https://"
            maxLength={LINK_MAX_CHARS}
            value={adding.address}
            aria-invalid={adding.tried && wrong !== null}
            ref={addressBox}
            onInput={(event) => setAdding({ ...adding, address: (event.currentTarget as HTMLInputElement).value })}
            onKeyDown={keys}
          />
          <input
            type="text"
            aria-label="Words to show for it (optional)"
            placeholder="Words to show (optional)"
            maxLength={LINK_LABEL_MAX}
            value={adding.words}
            onInput={(event) => setAdding({ ...adding, words: (event.currentTarget as HTMLInputElement).value })}
            onKeyDown={keys}
          />
          {adding.tried && wrong && <p class="problem-text">{wrong}</p>}
          <span class="link-add-buttons">
            <button type="button" class="button quiet small" onClick={() => setAdding(null)}>
              Cancel
            </button>
            <button type="button" class="button main small" onClick={addLink}>
              Add the link
            </button>
          </span>
        </div>
      ) : full ? (
        <p class="extras-full">{most === 1 ? "One link or image is the most" : `${most} links and images are the most`} this project takes on a comment.</p>
      ) : (
        <span class="extras-buttons">
          <button type="button" class="button quiet small" onClick={() => setAdding({ address: "", words: "", tried: false })}>
            <Icon name="link" size={14} />
            Add a link
          </button>
          <button type="button" class="button quiet small" disabled={busy} onClick={() => file.current?.click()}>
            <Icon name="image" size={14} />
            {busy ? "Adding the image…" : "Add an image"}
          </button>
          <input ref={file} type="file" accept={ACCEPTED} hidden aria-label="Choose an image" onChange={(event) => void addImage((event.currentTarget as HTMLInputElement).files?.[0])} />
        </span>
      )}
      {problem && <p class="problem-text">{problem}</p>}
    </div>
  );
}

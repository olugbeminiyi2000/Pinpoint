// Links and small images added to a comment after it was made (D-108, D-156): a Figma frame, a
// document, a ticket, a mock-up. Each says who added it and when. Anyone who may reply adds them,
// up to the project's most; a link is only ever a link (opened in a new tab, never previewed), an
// image is shrunk in the browser first and seen through a short-lived address, as pictures are.
import { chosenCommentSchema, fileTicketSchema, uploadAddressSchema, type ChosenComment, type Extra } from "@pinpointjs/shared/inbox";
import { ExternalLink, ImagePlus, Link2, Maximize2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { exactTime, timeAgo } from "../home/project-facts";
import { messageOf, request, upload } from "../lib/api";
import { NotAnImage, shrinkImage } from "../lib/shrink-image";
import { addressWrong, linkText } from "@pinpointjs/shared/extras";
import { Alert } from "../ui/alert";
import { Button } from "../ui/button";
import { Dialog, DialogFoot } from "../ui/dialog";
import { Hint } from "../ui/hint";
import { Skeleton } from "../ui/skeleton";
import { TextField } from "../ui/text-field";

const ACCEPTED = "image/png,image/jpeg,image/webp,image/gif";

// How a link reads and is checked as typed, shared with the widget (D-169).
export { addressWrong, linkText };

export function CommentExtras({ comment, mayAdd, most, onChanged }: { comment: ChosenComment; mayAdd: boolean; most: number; onChanged: (comment: ChosenComment) => void }) {
  const [adding, setAdding] = useState(false);
  const [sendingImage, setSendingImage] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const count = comment.extras.length;
  const room = mayAdd && count < most;

  // Another comment starts with nothing said.
  useEffect(() => setFailed(null), [comment.number]);

  if (count === 0 && !room) return null;

  const addImage = async (file: File) => {
    setSendingImage(true);
    setFailed(null);
    try {
      const shrunk = await shrinkImage(file);
      const ticket = await request("POST", `/api/comments/${encodeURIComponent(comment.number)}/images`, uploadAddressSchema, "Adding the image", { width: shrunk.width, height: shrunk.height, bytes: shrunk.blob.size, content_type: "image/webp" });
      onChanged(await upload(ticket.upload_url, shrunk.blob, chosenCommentSchema, "Adding the image"));
    } catch (error) {
      setFailed(error instanceof NotAnImage ? error.message : messageOf(error));
    } finally {
      setSendingImage(false);
    }
  };

  // Links as a list of small cards, images as a row of thumbnails (D-178): each kind at a glance.
  const links = comment.extras.filter((x) => x.kind === "link");
  const images = comment.extras.filter((x) => x.kind === "image");
  return (
    <section className="extras" aria-labelledby={`extras-${comment.number}`}>
      <div className="part-head">
        <h3 id={`extras-${comment.number}`} className="part-title">
          Links and images
        </h3>
        {mayAdd ? (
          <Hint text={`The project allows ${most} on one comment.`}>
            <span className="part-count" tabIndex={0}>
              {count} of {most}
            </span>
          </Hint>
        ) : null}
      </div>
      {links.length > 0 ? (
        <ul className="extras-links">
          {links.map((x) => (
            <li key={x.id}>
              <LinkExtra extra={x} />
            </li>
          ))}
        </ul>
      ) : null}
      {images.length > 0 ? (
        <ul className="extras-images">
          {images.map((x) => (
            <li key={x.id}>
              <ImageExtra extra={x} />
            </li>
          ))}
        </ul>
      ) : null}
      {count === 0 ? <p className="extras-note">Nothing added yet. Add a design, a document or a screenshot that helps.</p> : null}
      {failed ? <Alert title="That was not added">{failed}</Alert> : null}
      {room ? (
        <div className="extras-add">
          <Button icon={<Link2 size={16} aria-hidden="true" />} onClick={() => setAdding(true)} disabled={sendingImage}>
            Add a link
          </Button>
          <Button icon={<ImagePlus size={16} aria-hidden="true" />} busy={sendingImage} busyText="Adding the image…" onClick={() => picker.current?.click()}>
            Add an image
          </Button>
          <input
            ref={picker}
            type="file"
            accept={ACCEPTED}
            className="visually-hidden"
            tabIndex={-1}
            aria-label="Image to add"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void addImage(file);
            }}
          />
        </div>
      ) : mayAdd ? (
        <p className="extras-note">This comment has the most links and images the project allows. A reply can still carry an address.</p>
      ) : null}
      {adding ? (
        <LinkBox
          number={comment.number}
          onClose={() => setAdding(false)}
          onDone={(changed) => {
            setAdding(false);
            onChanged(changed);
          }}
        />
      ) : null}
    </section>
  );
}

// Who added it and when, under a link and on an image's hint.
const addedBy = (extra: Extra) => `${extra.by?.name ?? "Someone"}, ${timeAgo(extra.at)}`;

const siteOf = (address: string): string => {
  try {
    return new URL(address).hostname.replace(/^www\./, "");
  } catch {
    return address;
  }
};

function LinkExtra({ extra }: { extra: Extra }) {
  return (
    <a className="extra-link" href={extra.url ?? undefined} target="_blank" rel="noopener noreferrer nofollow" title={exactTime(extra.at)}>
      <span className="extra-link-icon" aria-hidden="true">
        <Link2 size={16} />
      </span>
      <span className="extra-link-words">
        <span className="extra-link-text">{linkText(extra)}</span>
        <span className="extra-link-meta">
          {siteOf(extra.url ?? "")} · {addedBy(extra)}
        </span>
      </span>
      <ExternalLink className="extra-link-out" size={14} aria-hidden="true" />
    </a>
  );
}

function ImageExtra({ extra }: { extra: Extra }) {
  const [url, setUrl] = useState<string | null | "failed">(null);
  const [large, setLarge] = useState(false);
  useEffect(() => {
    let current = true;
    setUrl(null);
    request("GET", `/api/extras/${encodeURIComponent(extra.id)}`, fileTicketSchema, "Opening the image")
      .then((ticket) => current && setUrl(ticket.url))
      .catch(() => current && setUrl("failed"));
    return () => {
      current = false;
    };
  }, [extra.id]);
  const ratio = extra.width && extra.height ? `${extra.width} / ${extra.height}` : "4 / 3";
  // Square in the row of thumbnails, its own shape when large.
  const drawn = (thumb: boolean) => (
    <span className="picture-frame" style={thumb ? undefined : { aspectRatio: ratio }}>
      {url && url !== "failed" ? <img src={url} alt={`An image ${extra.by?.name ?? "someone"} added`} width={extra.width ?? undefined} height={extra.height ?? undefined} /> : <Skeleton width="100%" height="100%" />}
    </span>
  );
  if (url === "failed") return <p className="extras-note">This image could not be opened. Choose the comment again to try once more.</p>;
  return (
    <>
      <Hint text={`Added by ${addedBy(extra)}`}>
        <button type="button" className="picture-open extra-open" aria-label={`Show the image ${extra.by?.name ?? "someone"} added large`} disabled={url === null} onClick={() => setLarge(true)}>
          {drawn(true)}
          <span className="picture-zoom" aria-hidden="true">
            <Maximize2 size={14} />
          </span>
        </button>
      </Hint>
      <Dialog open={large} onClose={() => setLarge(false)} title={`Image added by ${extra.by?.name ?? "someone"}`} wide>
        <div className="picture-large">{drawn(false)}</div>
      </Dialog>
    </>
  );
}

function LinkBox({ number, onClose, onDone }: { number: string; onClose: () => void; onDone: (comment: ChosenComment) => void }) {
  const [address, setAddress] = useState("");
  const [words, setWords] = useState("");
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const wrong = addressWrong(address);
  const wordsWrong = words.trim().length > 120 ? "At most 120 letters." : null;

  const send = async () => {
    setTried(true);
    if (wrong || wordsWrong) return;
    setSending(true);
    setFailed(null);
    try {
      onDone(await request("POST", `/api/comments/${encodeURIComponent(number)}/links`, chosenCommentSchema, "Adding the link", { url: address.trim(), label: words.trim() || null }));
    } catch (error) {
      setFailed(messageOf(error));
      setSending(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={`Add a link: ${number}`} intro="A Figma frame, a document, a ticket: whoever opens the comment sees it, and it opens in a new tab.">
      <form
        className="ask-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {failed ? <Alert title="That did not happen">{failed}</Alert> : null}
        <TextField label="Address" autoFocus type="url" inputMode="url" spellCheck={false} autoComplete="off" placeholder="https://" value={address} onChange={(event) => setAddress(event.target.value)} error={tried || address.trim().length > 8 ? (address.trim() ? wrong : tried ? wrong : null) : null} />
        <TextField label="Words to show (optional)" hint="Shown in place of the address, such as Checkout frame." value={words} onChange={(event) => setWords(event.target.value)} error={wordsWrong} />
        <DialogFoot>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" look="primary" icon={<Link2 size={16} aria-hidden="true" />} busy={sending} busyText="Adding…">
            Add the link
          </Button>
        </DialogFoot>
      </form>
    </Dialog>
  );
}

// A comment's pictures (rule 4: each is read through a short-lived address the server signs): the
// whole screen with the part the comment is about drawn over it, where it was on the screen, and
// the close-up. Pressing a picture shows it large.
import { fileTicketSchema, SCREEN_LEFT_OUT, type ChosenComment } from "@pinpointjs/shared/inbox";
import { ImageOff, Maximize2 } from "lucide-react";
import { useEffect, useState } from "react";
import { request } from "../lib/api";
import { Dialog } from "../ui/dialog";
import { Skeleton } from "../ui/skeleton";

type Shown = ChosenComment["pictures"][number];

// Where the chosen part sat on the screen picture, as shares of its width and height. The saved
// box is measured from the page's top left; the picture shows the part of the page on screen.
export function boxOnScreen(c: Pick<ChosenComment, "anchor" | "page">): { left: number; top: number; width: number; height: number } {
  const seen = c.page.viewport.visible ?? { x: 0, y: 0, width: c.page.viewport.width, height: c.page.viewport.height };
  const x = c.anchor.rect.x - c.anchor.scroll.x - seen.x;
  const y = c.anchor.rect.y - c.anchor.scroll.y - seen.y;
  return { left: x / seen.width, top: y / seen.height, width: c.anchor.rect.w / seen.width, height: c.anchor.rect.h / seen.height };
}

const pct = (share: number) => `${(share * 100).toFixed(3)}%`;

export function CommentPictures({ comment }: { comment: ChosenComment }) {
  const screen = comment.pictures.find((p) => p.kind === "screen");
  const closeUp = comment.pictures.find((p) => p.kind === "close_up");
  if (!screen && !closeUp) {
    return (
      <p className="pictures-none">
        <ImageOff size={16} aria-hidden="true" />
        {comment.screen_left_out ? SCREEN_LEFT_OUT[comment.screen_left_out] : "No pictures came with this comment."}
      </p>
    );
  }
  return (
    <div className="pictures">
      {screen ? <Picture picture={screen} label="The whole screen" comment={comment} drawBox /> : null}
      {closeUp ? <Picture picture={closeUp} label="Close-up" comment={comment} /> : null}
      {!screen && comment.screen_left_out ? <p className="pictures-note">{SCREEN_LEFT_OUT[comment.screen_left_out]}</p> : null}
    </div>
  );
}

function Picture({ picture, label, comment, drawBox = false }: { picture: Shown; label: string; comment: ChosenComment; drawBox?: boolean }) {
  const [url, setUrl] = useState<string | null | "failed">(null);
  const [large, setLarge] = useState(false);
  useEffect(() => {
    let current = true;
    setUrl(null);
    request("GET", `/api/files/${encodeURIComponent(picture.id)}`, fileTicketSchema, "Opening the picture")
      .then((ticket) => current && setUrl(ticket.url))
      .catch(() => current && setUrl("failed"));
    return () => {
      current = false;
    };
  }, [picture.id]);

  const box = drawBox ? boxOnScreen(comment) : null;
  const drawn = (
    <span className="picture-frame" style={{ aspectRatio: `${picture.width} / ${picture.height}` }}>
      {url && url !== "failed" ? <img src={url} alt={`${label} when the comment was made`} width={picture.width} height={picture.height} /> : null}
      {url === null ? <Skeleton width="100%" height="100%" /> : null}
      {box ? <span className="picture-box" aria-hidden="true" style={{ left: pct(box.left), top: pct(box.top), width: pct(box.width), height: pct(box.height) }} /> : null}
    </span>
  );

  return (
    <figure className="picture">
      <figcaption className="picture-head">
        <span>{label}</span>
        <span className="picture-size">
          {picture.width} × {picture.height}
        </span>
      </figcaption>
      {url === "failed" ? (
        <p className="pictures-note">This picture could not be opened. Choose the comment again to try once more.</p>
      ) : (
        <button type="button" className="picture-open" aria-label={`Show ${label.toLowerCase()} large`} onClick={() => setLarge(true)} disabled={url === null}>
          {drawn}
          <span className="picture-zoom" aria-hidden="true">
            <Maximize2 size={14} />
          </span>
        </button>
      )}
      {picture.mixed ? <p className="pictures-note">The page changed while this picture was taken, so parts of it may be from a moment before or after.</p> : null}
      {drawBox ? <p className="pictures-note">The blue box is the part of the page the comment is about.</p> : null}
      <Dialog open={large} onClose={() => setLarge(false)} title={label} wide>
        <div className="picture-large">{drawn}</div>
      </Dialog>
    </figure>
  );
}

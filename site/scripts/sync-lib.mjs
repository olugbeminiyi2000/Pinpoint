// The decisions npm run sync makes, kept apart so they can be tested (sync.test.mjs): which
// part of the learning log is a card, what each layer does, and where every link now lands.
import path from "node:path";

/**
 * The learning cards in learning-log.md: every "## L-NNN: name" with the lines under it, up to
 * the next heading of its level or above. Code fences are skipped, so the template's
 * "## L-000" inside its fence is never a card; L-000 itself is the template's name.
 */
export function readCards(log) {
  const cards = [];
  let current = null;
  let fence = false;
  for (const line of log.split("\n")) {
    if (/^```/.test(line)) fence = !fence;
    const heading = !fence && /^(#{1,2}) (.*)$/.exec(line);
    if (heading) {
      current = null;
      const card = /^L-(\d+): (.+)$/.exec(heading[2]);
      if (heading[1] === "##" && card && card[1] !== "000") {
        current = { number: card[1], name: card[2].trim(), lines: [] };
        cards.push(current);
        continue;
      }
    }
    current?.lines.push(line);
  }
  return cards;
}

/**
 * Each layer's one-line role from README's drawing: "[1] build plugin ........ stamps a short
 * id" and the indented lines under it. A line of the drawing's own arrows ("v", "|") is not
 * part of a role.
 */
export function readRoles(drawing) {
  const roles = new Map();
  let current = null;
  for (const line of drawing.split("\n")) {
    const start = /\[(\d+)\]\s+.+?\s\.{2,}\s+(.+)$/.exec(line);
    if (start) {
      current = Number(start[1]);
      roles.set(current, start[2].trim());
      continue;
    }
    const more = /^\s*\|?\s{4,}([a-z][a-z].*)$/.exec(line);
    if (more && current !== null && !line.includes("[")) roles.set(current, `${roles.get(current)} ${more[1].trim()}`);
    else current = null;
  }
  return roles;
}

/** The rows of README's layer table: number, name, the page's file, status. */
export function readLayerRows(table) {
  return table
    .trim()
    .split("\n")
    .slice(2)
    .map((row) => {
      const [num, name, pageCell, status] = row.split("|").slice(1, -1).map((c) => c.trim());
      return { number: Number(num), name, file: /\]\(([^)#]+)/.exec(pageCell)?.[1] ?? null, status };
    });
}

/** A page's address on the site, with a heading in it if one is named. */
export const href = (page, hash) => `/${page.slug}/${hash ? `#${hash}` : ""}`;

/**
 * Where links now land. bySource maps where a page's words come from ("docs/running.md",
 * "learning-log.md#l-012", "docs/running.md#every-setting") to the page. anchors maps a heading of
 * a file split into several pages ("docs/running.md#with-docker-one-image") to the page that now
 * holds it, and the heading there.
 */
export function makeLinker(bySource, anchors = new Map()) {
  function target(fromFile, url) {
    const [file, hash = ""] = url.split("#");
    const rel = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), file));
    if (rel === "learning-log.md") {
      // A card's heading lands on the card's own page; the whole log on the cards' contents.
      const n = /^l-(\d+)/.exec(hash)?.[1];
      return { page: (n && bySource.get(`learning-log.md#l-${n}`)) || bySource.get("learning-log.md"), hash: "" };
    }
    if (rel === "docs/running.md" && (hash === "every-setting" || hash.startsWith("pinpoint_"))) {
      // The settings left the running guide for a Reference page of their own.
      return { page: bySource.get("docs/running.md#every-setting"), hash: hash === "every-setting" ? "" : hash };
    }
    const moved = hash && anchors.get(`${rel}#${hash}`);
    if (moved) return moved;
    const page = bySource.get(rel);
    return page ? { page, hash } : null;
  }

  /**
   * [text](file.md#hash) points at the page's address. Text that is only a file name becomes the
   * page's title ("running.md" reads "Running your own Pinpoint"). A link to a file not on the
   * site keeps its name, as code without the "../", and loses the link. Web links, links within
   * the page and pictures are left alone.
   */
  return function relink(md, fromFile) {
    return md.replace(/(!?)\[([^\]]+)\]\(([^)\s]+)\)/g, (all, bang, text, url) => {
      if (bang || /^(https?:|mailto:|#|\/)/.test(url)) return all;
      const bare = text.replace(/`/g, "");
      const plain = /^[\w./-]+\.\w+$/.test(bare) ? `\`${bare.replace(/^(\.\.\/)+/, "")}\`` : text;
      if (!/\.md(#|$)/.test(url)) return plain;
      const t = target(fromFile, url);
      if (!t) return plain;
      const words = /^[\w./-]+\.md(#[\w-]+)?$/.test(bare) ? t.page.title : text;
      return `[${words}](${href(t.page, t.hash)})`;
    });
  };
}

/** An empty mark a link can land on, inside a heading, a table row or a list item. */
export const mark = (id) => `<span class="pp-at" id="${id}"></span>`;

/** Each line of md outside code fences, with whether it is a heading, given to fn. */
function eachLine(md, fn) {
  let fence = false;
  return md
    .split("\n")
    .map((line) => {
      if (/^\s*```/.test(line)) {
        fence = !fence;
        return line;
      }
      return fence ? line : fn(line, /^#{1,6} /.test(line));
    })
    .join("\n");
}

/** fn over the words of a line only: never inside code, a link, an HTML tag or a web address. */
export function inProse(line, fn) {
  const skip = /(`+)[^`]*?\1|!?\[[^\]]*\]\([^)]*\)|<[^>]+>|https?:\/\/[^\s)>]+/g;
  let out = "";
  let last = 0;
  for (const m of line.matchAll(skip)) {
    out += fn(line.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  return out + fn(line.slice(last));
}

/**
 * The marks the codes link to, put where each code is written out, and the ids made:
 * design.md's numbered sections (s4, s4-8), the rules of its section 17 (s17-8) and its coded
 * table rows (m1, a9, r2, q8, p4); design-changes.md's decisions (d-115); m5-tuning.md's rows
 * (t-16); words.md's short forms (w-mcp).
 */
export function addMarks(md, source) {
  const ids = new Set();
  const put = (id) => (ids.add(id), mark(id));
  let section = null;
  const out = eachLine(md, (line, heading) => {
    if (source === "design.md") {
      const h = /^(#{2,3}) (\d+)(?:\.(\d+))?[. ]/.exec(line);
      if (h) {
        section = h[3] ? section : h[2];
        return `${h[1]} ${put(h[3] ? `s${h[2]}-${h[3]}` : `s${h[2]}`)}${line.slice(h[1].length + 1)}`;
      }
      if (/^## /.test(line)) section = null;
      const rule = section === "17" && /^(\d+)\. /.exec(line);
      if (rule) return `${rule[1]}. ${put(`s17-${rule[1]}`)}${line.slice(rule[0].length)}`;
      const row = /^\| (M[1-6]|[ARQP]\d{1,2})\b/.exec(line);
      if (row) return `| ${put(row[1].toLowerCase())}${line.slice(2)}`;
    }
    if (source === "design-changes.md" && heading) {
      const d = /^## (D-\d{3})\b/.exec(line);
      if (d && d[1] !== "D-000") return `## ${put(d[1].toLowerCase())}${line.slice(3)}`;
    }
    if (source === "docs/m5-tuning.md") {
      const t = /^\| (T-\d+) \|/.exec(line);
      if (t) return `| ${put(t[1].toLowerCase())}${line.slice(2)}`;
    }
    if (source === "docs/words.md") {
      const w = /^\| ([^|]+?) \|/.exec(line);
      if (w && !/^(Short form|Code|-+)$/.test(w[1])) return `| ${put(wordId(w[1]))}${line.slice(2)}`;
    }
    return line;
  });
  return { md: out, ids };
}

/** A short form's mark on the words page: "VS Code" -> "w-vs-code". */
export const wordId = (word) => `w-${word.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

/**
 * Every code in a page's words, linked to where it is written out:
 * - a file of the site named in the words ("design.md") to its page;
 * - section numbers after design.md ("design.md 4.3, 4.6", "[design.md](...) sections 4.2 to 4.8")
 *   and the design's rules ("rule 17.8") to those sections; on the design's own page, also
 *   "(8.4)" and "section 17";
 * - D-115, M3, L-012, T-16, A9, R2, Q8, P4 and the spikes S1 to S4 to their entries. Cloudflare's
 *   R2 is a product, not risk R2; S3 is a spike only beside the word "spike", else Amazon's S3.
 * Only a code whose mark exists is linked. Headings and code are left alone.
 *
 * at: { self: the page's slug, marks: Map(slug -> Set of ids), cards: Set of card numbers,
 *       file: (name) => the page a file name names, or null }
 */
export function linkCodes(md, at) {
  const go = (slug, id) => (slug === at.self ? `#${id}` : `/${slug}/${id ? `#${id}` : ""}`);
  const has = (slug, id) => at.marks.get(slug)?.has(id);
  const design = "how-it-works/design";
  const section = (num) => {
    const id = `s${num.replace(".", "-")}`;
    return has(design, id) ? `[${num}](${go(design, id)})` : num;
  };
  const numbers = (run) =>
    run.replace(/(\([A-Z][^)]*\))|\b(\d{1,2}(?:\.\d{1,2})?)\b(?![.:]?\d)/g, (all, codes, num) => (codes ? all : section(num)));
  const designRun =
    /(\bdesign\.md|\[[^\]]+\]\(\/how-it-works\/design\/\))((?:\s*(?:,|and\b|to\b|sections?\b|rules?\b|\([A-Z][^)]*\)|\(|\)|\d{1,2}(?:\.\d{1,2})?\b(?![.:]?\d)))+)/g;

  return eachLine(md, (line, heading) => {
    if (heading) return line;
    // 1. Site files named in the words.
    line = inProse(line, (text) =>
      text.replace(/(?<![\w/.-])((?:\.\.\/)*(?:[\w-]+\/)*[\w-]+\.md)\b/g, (name) => {
        const page = at.file(name);
        return page && page.slug !== at.self ? `[${name}](${go(page.slug, "")})` : name;
      }),
    );
    // 2. Section numbers of the design.
    line = line.replace(designRun, (all, file, run) => (/\d/.test(run) ? file + numbers(run) : all));
    line = inProse(line, (text) => {
      text = text.replace(/\brules? (\d{1,2}\.\d{1,2})\b(?![.:]?\d)/g, (all, num) => all.replace(num, section(num)));
      if (at.self === design)
        text = text
          .replace(/\bsections? (\d{1,2}(?:\.\d{1,2})?)\b(?![.:]?\d)/g, (all, num) => all.replace(num, section(num)))
          .replace(/\((\d{1,2}\.\d{1,2}(?:(?:,\s*|\s+(?:and|to)\s+)\d{1,2}(?:\.\d{1,2})?)*)\b(?![.:]?\d)/g, (all, list) => `(${numbers(list)}`);
      return text;
    });
    // 3. The codes.
    return inProse(line, (text) =>
      text.replace(/\b(?:D-(\d{3})|L-(\d{3})|T-(\d+)|M([1-6])|([ARQP])(\d{1,2})|S([1-4]))\b/g, (all, d, l, t, m, letter, n, s, offset) => {
        let slug;
        let id;
        if (d) [slug, id] = ["how-it-works/decisions", `d-${d}`];
        else if (l) return at.cards.has(l) ? `[${all}](${go(`how-it-works/ideas/l-${l}`, "")})` : all;
        else if (t) [slug, id] = ["how-it-works/tuning", `t-${t}`];
        else if (m) [slug, id] = [design, `m${m}`];
        else if (letter) {
          if (letter === "R" && /Cloudflare\s*$/.test(text.slice(0, offset))) return all;
          [slug, id] = [design, `${letter.toLowerCase()}${n}`];
        } else {
          if (s === "3" && !/spike/i.test(text.slice(Math.max(0, offset - 30), offset + 40))) return all;
          const spike = { 1: "stamping", 2: "component-chain", 3: "pictures", 4: "style-isolation" }[s];
          return `[${all}](${go("how-it-works/spikes", spike)})`;
        }
        return has(slug, id) ? `[${all}](${go(slug, id)})` : all;
      }),
    );
  });
}

/**
 * The first use on a page of each short form on the words page, linked to its entry there.
 * words: the short forms; marks: the words page's ids.
 */
export function linkWords(md, words, self) {
  const used = new Set();
  const sorted = [...words].sort((a, b) => b.length - a.length);
  const any = new RegExp(`(?<![\\w-])(${sorted.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(s?)(?![\\w])`, "g");
  if (self === "reference/words") return md;
  return eachLine(md, (line, heading) =>
    heading
      ? line
      : inProse(line, (text) =>
          text.replace(any, (all, word, plural) => {
            if (used.has(word)) return all;
            used.add(word);
            return `[${word}${plural}](/reference/words/#${wordId(word)})`;
          }),
        ),
  );
}

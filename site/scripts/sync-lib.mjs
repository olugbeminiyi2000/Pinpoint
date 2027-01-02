import path from "node:path";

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

export const href = (page, hash) => `/${page.slug}/${hash ? `#${hash}` : ""}`;

export function makeLinker(bySource, anchors = new Map()) {
  function target(fromFile, url) {
    const [file, hash = ""] = url.split("#");
    const rel = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), file));
    if (rel === "learning-log.md") {
      const n = /^l-(\d+)/.exec(hash)?.[1];
      return { page: (n && bySource.get(`learning-log.md#l-${n}`)) || bySource.get("learning-log.md"), hash: "" };
    }
    if (rel === "docs/running.md" && (hash === "every-setting" || hash.startsWith("pinpoint_"))) {
      return { page: bySource.get("docs/running.md#every-setting"), hash: hash === "every-setting" ? "" : hash };
    }
    const moved = hash && anchors.get(`${rel}#${hash}`);
    if (moved) return moved;
    const page = bySource.get(rel);
    return page ? { page, hash } : null;
  }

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

export const mark = (id) => `<span class="pp-at" id="${id}"></span>`;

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

export const wordId = (word) => `w-${word.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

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
    line = inProse(line, (text) =>
      text.replace(/(?<![\w/.-])((?:\.\.\/)*(?:[\w-]+\/)*[\w-]+\.md)\b/g, (name) => {
        const page = at.file(name);
        return page && page.slug !== at.self ? `[${name}](${go(page.slug, "")})` : name;
      }),
    );
    line = line.replace(designRun, (all, file, run) => (/\d/.test(run) ? file + numbers(run) : all));
    line = inProse(line, (text) => {
      text = text.replace(/\brules? (\d{1,2}\.\d{1,2})\b(?![.:]?\d)/g, (all, num) => all.replace(num, section(num)));
      if (at.self === design)
        text = text
          .replace(/\bsections? (\d{1,2}(?:\.\d{1,2})?)\b(?![.:]?\d)/g, (all, num) => all.replace(num, section(num)))
          .replace(/\((\d{1,2}\.\d{1,2}(?:(?:,\s*|\s+(?:and|to)\s+)\d{1,2}(?:\.\d{1,2})?)*)\b(?![.:]?\d)/g, (all, list) => `(${numbers(list)}`);
      return text;
    });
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

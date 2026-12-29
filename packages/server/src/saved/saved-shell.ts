// The frame of every saved-comments page (D-057): its title, a plain style, and the way back to
// the list. Drawn on the server; no script runs on these pages.
import { html, raw, type Safe } from "./html";

const STYLE = `
*{box-sizing:border-box}
body{margin:0;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#101828;background:#f6f7f9}
a{color:#2f5bd3;text-decoration:none}a:hover{text-decoration:underline}
header{position:sticky;top:0;display:flex;align-items:center;gap:12px;padding:12px 24px;background:#fff;border-bottom:1px solid #e4e7ec;z-index:1}
header .crumbs{display:flex;gap:8px;align-items:center;color:#667085}
header strong{color:#101828}
main{max-width:1180px;margin:0 auto;padding:24px}
h1{font-size:24px;line-height:32px;margin:0 0 4px}
h2{font-size:14px;margin:0 0 10px}
.comment-title{font-size:18px;line-height:26px;margin:0 0 8px}
.mixed{margin:0 0 10px;padding:8px 12px;border-radius:8px;background:#fff4e5;color:#7a4a00}
.soft{color:#667085}
.card{background:#fff;border:1px solid #e4e7ec;border-radius:10px;padding:16px;margin-bottom:16px}
.tags{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0}
.tag{display:inline-flex;align-items:center;padding:1px 8px;border-radius:99px;background:#f2f4f7;font-size:12px;color:#344054}
.tag.bug{background:#fef3f2;color:#b42318}.tag.question{background:#eff4ff;color:#2f5bd3}.tag.change{background:#ecfdf3;color:#067647}
.tag.status{font-weight:600;white-space:nowrap}.tag.status.open{background:#f2f4f7;color:#344054}.tag.status.reopened{background:#fef3f2;color:#b42318}.tag.status.working{background:#fffaeb;color:#93370d}.tag.status.done{background:#ecfdf3;color:#067647}.tag.status.closed{background:#eaecf0;color:#475467}
.standing{margin:8px 0 16px;padding:8px 12px;border-radius:8px}.standing.working{background:#fffaeb;color:#7a2e0e}.standing.done{background:#ecfdf3;color:#05603a}
ol.thread{list-style:none;margin:0;padding:0}
.event{position:relative;padding:0 0 12px 18px;border-left:2px solid #e4e7ec;margin-left:5px}.event:last-child{padding-bottom:0}
.event::before{content:"";position:absolute;left:-6px;top:6px;width:10px;height:10px;border-radius:50%;background:#d0d5dd}
.event.claimed::before{background:#f79009}.event.commit_mentioned::before{background:#98a2b3}.event.passed::before{background:#7a5af8}.event.fix_linked::before,.event.fix_live::before{background:#12b76a}.event.reply::before{background:#2f5bd3}
.event-head{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
.said{margin:6px 0 0;padding:8px 12px;background:#f9fafb;border:1px solid #eaecf0;border-radius:8px;font-size:14px}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;padding:7px 10px;border-bottom:1px solid #eaecf0;vertical-align:top}
th{font-weight:600;color:#475467;background:#f9fafb}
tr:last-child td{border-bottom:0}
.list td.text{max-width:420px}
.list td:first-child,.list td:last-child{white-space:nowrap}
.mono,code{font:12px/1.5 ui-monospace,"Cascadia Code",Consolas,monospace}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px}
.text-block{white-space:pre-wrap;font-size:15px}
.words .around{color:#98a2b3}.words mark{background:#fef0c7;padding:0 2px}
.picture{position:relative;display:inline-block;max-width:100%;border:1px solid #e4e7ec;border-radius:8px;overflow:hidden;background:#fff}
.picture img{display:block;max-width:100%;height:auto}
.box{position:absolute;outline:2px solid #2f5bd3;background:rgba(47,91,211,.12)}
.box.area{outline-style:dashed;background:rgba(47,91,211,.2)}
.empty{padding:32px;text-align:center;color:#667085}
details summary{cursor:pointer;font-weight:600}
pre{overflow:auto;background:#f9fafb;border:1px solid #eaecf0;border-radius:8px;padding:12px;margin:10px 0 0}
.pager{display:flex;justify-content:flex-end;gap:12px;margin-top:12px}
.env-tabs{display:flex;gap:6px;margin:0 0 12px}.env-tab{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border:1px solid #d6dbe4;border-radius:99px;color:#1d2433;text-decoration:none;font-size:13px;font-weight:600}.env-tab .count{color:#5b6475;font-weight:500}.env-tab[aria-current=page]{background:#2f5bd3;border-color:#2f5bd3;color:#fff}.env-tab[aria-current=page] .count{color:#dbe4fb}
dl.facts{display:grid;grid-template-columns:150px 1fr;gap:6px 12px;margin:0;font-size:13px}
dl.facts dt{color:#667085}dl.facts dd{margin:0;overflow-wrap:anywhere}
`;

export function savedPage(title: string, crumbs: Safe, body: Safe): string {
  return html`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${title}</title>
<link rel="icon" href="/inbox/icon.svg" type="image/svg+xml">
<style>${raw(STYLE)}</style>
</head>
<body>
<header><span class="crumbs">${crumbs}</span></header>
<main>${body}</main>
</body>
</html>`.text;
}

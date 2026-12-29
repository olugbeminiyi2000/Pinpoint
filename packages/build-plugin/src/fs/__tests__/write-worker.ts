// Run as its own Node process by write-atomic.test.ts, so several processes really write one
// file at the same moment, as Turbopack's workers write one cache entry.
//   <target> same|<writer> <times> keep|replace
import { writeFileAtomic } from "../write-atomic";
import { sameText, writerText } from "./write-text";

const [target, which, times, how] = process.argv.slice(2);
if (!target || !which || !times || !how) throw new Error("usage: <target> same|<writer> <times> keep|replace");

const text = which === "same" ? sameText() : writerText(Number(which));
for (let i = 0; i < Number(times); i++) writeFileAtomic(target, text, { keepExisting: how === "keep" });

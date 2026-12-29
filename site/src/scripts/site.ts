// What every page does (STYLES.md): the search that grows from its icon, the copy tick on
// code, and the quickstart's checklist. Loaded once, by the site's name in the header.
import { lessMotion, odometer, textSwap } from './motion';

/**
 * Icon to search box: on a click, the search window grows out of the search button.
 * Ctrl+K and / open it at once: a key shortcut is used too often to wait for motion.
 * 250 ms, a smooth ease-out.
 */
function searchGrows(): void {
	const open = document.querySelector<HTMLButtonElement>('site-search button[data-open-modal]');
	const frame = document.querySelector<HTMLElement>('site-search .dialog-frame');
	if (!open || !frame) return;
	open.addEventListener('click', () => {
		if (lessMotion()) return;
		requestAnimationFrame(() => {
			const from = open.getBoundingClientRect();
			const to = frame.getBoundingClientRect();
			if (!to.width) return;
			const inset = `inset(${from.top - to.top}px ${to.right - from.right}px ${to.bottom - from.bottom}px ${from.left - to.left}px round ${from.height / 2}px)`;
			frame.animate([{ clipPath: inset }, { clipPath: 'inset(0 round 12px)' }], {
				duration: 250,
				easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
			});
			frame.firstElementChild?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: 250 });
		});
	});
}

const COPY_ICONS =
	'<span class="pp-copy-icons pp-swap" aria-hidden="true">' +
	'<svg data-icon="copy" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>' +
	'<svg data-icon="done" viewBox="0 0 24 24" data-off><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';

/** The code blocks' copy button: our copy icon, swapped for a tick for 1.5 s once copied. */
function copyTicks(): void {
	document.querySelectorAll('.expressive-code .copy button').forEach((b) => b.insertAdjacentHTML('beforeend', COPY_ICONS));
	document.addEventListener('click', (e) => {
		const button = (e.target as Element).closest?.('.expressive-code .copy button');
		const [copy, done] = button?.querySelectorAll('[data-icon]') ?? [];
		if (!copy || !done) return;
		copy.toggleAttribute('data-off', true);
		done.toggleAttribute('data-off', false);
		setTimeout(() => {
			copy.toggleAttribute('data-off', false);
			done.toggleAttribute('data-off', true);
		}, 1500);
	});
}

const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle class="ring" cx="12" cy="12" r="10.25"/><path class="tick" d="M7.5 12.5l3 3 6-6.5"/></svg>';

/** The step-by-step pages, each with its own ticks kept. */
const STEP_PAGES: Record<string, string> = {
	'/start/quickstart': 'pinpoint-docs:quickstart-done',
	'/start/sample': 'pinpoint-docs:sample-done',
	'/local/team': 'pinpoint-docs:team-on-your-computer-done',
};

/**
 * A step-by-step page as a checklist: each numbered step ("**1. Get Pinpoint…**") gets a ring the
 * reader ticks when it is done (ring to tick), kept in the browser. "3 of 12 steps done" above
 * rolls to its new number (odometer), and the bar fills.
 */
function checklist(): void {
	const content = document.querySelector('.sl-markdown-content');
	const here = location.pathname.slice(import.meta.env.BASE_URL.replace(/\/$/, '').length);
	const page = Object.keys(STEP_PAGES).find((p) => here.startsWith(p));
	if (!content || !page) return;
	const steps = [...content.querySelectorAll<HTMLParagraphElement>(':scope > p')].filter((p) =>
		/^\d+\.\s/.test(p.firstElementChild?.tagName === 'STRONG' ? p.firstElementChild.textContent ?? '' : ''),
	);
	if (!steps.length) return;
	const key = STEP_PAGES[page];
	const done = new Set<string>(JSON.parse(localStorage.getItem(key) ?? '[]'));

	const bar = document.createElement('div');
	bar.className = 'pp-progress';
	bar.innerHTML = `<span><b class="count"></b> of ${steps.length} steps done</span><span class="bar"><i></i></span><button type="button" class="reset"><span>Start again</span></button>`;
	steps[0].before(bar);
	const count = bar.querySelector<HTMLElement>('.count')!;
	const fill = bar.querySelector<HTMLElement>('.bar i')!;
	const resetLabel = bar.querySelector<HTMLElement>('.reset span')!;

	const show = () => {
		odometer(count, done.size);
		fill.style.scale = `${done.size / steps.length} 1`;
		textSwap(resetLabel, done.size === steps.length ? 'All done. Start again' : 'Start again');
		localStorage.setItem(key, JSON.stringify([...done]));
	};

	const rings = steps.map((p) => {
		const n = p.firstElementChild!.textContent!.match(/^(\d+)/)![1];
		const ring = document.createElement('button');
		ring.type = 'button';
		ring.className = 'pp-step';
		ring.setAttribute('role', 'checkbox');
		ring.setAttribute('aria-label', `Step ${n} done`);
		ring.innerHTML = TICK;
		const set = (on: boolean) => {
			ring.setAttribute('aria-checked', String(on));
			p.classList.toggle('pp-step-done', on);
			if (on) done.add(n);
			else done.delete(n);
		};
		set(done.has(n));
		ring.addEventListener('click', () => {
			set(ring.getAttribute('aria-checked') !== 'true');
			show();
		});
		p.prepend(ring);
		return set;
	});
	bar.querySelector('.reset')!.addEventListener('click', () => {
		rings.forEach((set) => set(false));
		show();
	});
	show();
}

searchGrows();
copyTicks();
checklist();

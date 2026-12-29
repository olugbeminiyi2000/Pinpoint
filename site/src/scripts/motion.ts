// The effects used in more than one place (STYLES.md has each one's reason and numbers).

/** True when the reader's computer asks for less motion: then states change at once. */
export const lessMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Text morph: the word leaves upwards and the new one arrives from below. 150 ms, 4 px, 2 px blur. */
export function textSwap(el: HTMLElement, text: string): void {
	if (el.textContent === text) return;
	if (lessMotion()) {
		el.textContent = text;
		return;
	}
	el.classList.add('pp-text', 'is-exit');
	setTimeout(() => {
		el.textContent = text;
		el.classList.remove('is-exit');
		el.classList.add('is-enter');
		void el.offsetWidth; // the arriving word starts below before it moves
		el.classList.remove('is-enter');
	}, 150);
}

/**
 * Odometer: a number whose digits roll to their new value, each column a strip of 0 to 9.
 * A column rolls longer the further it goes, and columns start 90 ms apart from the right.
 * An invisible copy of the number gives the line its baseline and width, so the digits sit on
 * the same line as the words around them; the columns are laid exactly over it.
 */
export function odometer(el: HTMLElement, value: number): void {
	const digits = String(value).split('');
	let ghost = el.querySelector<HTMLElement>(':scope > .ghost');
	let reels = el.querySelector<HTMLElement>(':scope > .reels');
	if (!ghost || !reels) {
		el.textContent = ''; // the number written in the page, for readers without scripts
		ghost = document.createElement('span');
		ghost.className = 'ghost';
		reels = document.createElement('span');
		reels.className = 'reels';
		reels.setAttribute('aria-hidden', 'true');
		el.append(ghost, reels);
	}
	el.classList.add('pp-odometer');
	el.setAttribute('aria-label', String(value));
	ghost.textContent = String(value);
	while (reels.children.length < digits.length) {
		const reel = document.createElement('span');
		reel.className = 'reel';
		for (let d = 0; d <= 9; d++) {
			const s = document.createElement('span');
			s.textContent = String(d);
			reel.append(s);
		}
		reels.prepend(reel);
	}
	while (reels.children.length > digits.length) reels.firstElementChild!.remove();
	[...reels.children].forEach((reel, i) => {
		const r = reel as HTMLElement;
		const to = Number(digits[i]);
		const from = Number(r.dataset.at ?? 0);
		const fromRight = digits.length - 1 - i;
		r.style.setProperty('--roll', lessMotion() ? '0ms' : `${300 + Math.abs(to - from) * 60}ms`);
		r.style.transitionDelay = lessMotion() ? '0ms' : `${fromRight * 90}ms`;
		r.style.translate = `0 calc(${-to} * var(--odo-line))`;
		r.dataset.at = String(to);
	});
}

/**
 * Genie: a sheet the size of what was taken pours into the button that took it, its sides
 * narrowing to the button as it goes. 400 ms, accelerating into the button.
 */
export function genie(from: DOMRect, into: HTMLElement): Promise<void> {
	if (lessMotion()) return Promise.resolve();
	const to = into.getBoundingClientRect();
	const top = Math.min(from.top, to.top);
	const bottom = Math.max(from.bottom, to.bottom);
	const left = Math.min(from.left, to.left);
	const right = Math.max(from.right, to.right);
	const w = right - left;
	const h = bottom - top;
	const pct = (x: number, size: number) => `${((x / size) * 100).toFixed(2)}%`;
	// The sheet, and the button, as places inside the box that holds both.
	const sL = pct(from.left - left, w), sR = pct(from.right - left, w);
	const sT = pct(from.top - top, h), sB = pct(from.bottom - top, h);
	const bL = pct(to.left - left, w), bR = pct(to.right - left, w);
	const bT = pct(to.top - top, h), bB = pct(to.bottom - top, h);
	const mid = pct(from.top - top + (from.bottom - from.top) * 0.45, h);

	const ghost = document.createElement('div');
	ghost.className = 'pp-genie';
	Object.assign(ghost.style, { top: `${top}px`, left: `${left}px`, width: `${w}px`, height: `${h}px` });
	document.body.append(ghost);
	const shape = (pts: string[]) => `polygon(${pts.join(', ')})`;
	const anim = ghost.animate(
		[
			{ clipPath: shape([`${sL} ${sT}`, `${sR} ${sT}`, `${sR} ${mid}`, `${sR} ${sB}`, `${sL} ${sB}`, `${sL} ${mid}`]), opacity: 0.9 },
			// The edge nearest the button narrows to it first; the far edge is still wide.
			{ offset: 0.45, clipPath: shape([`${bL} ${bB}`, `${bR} ${bB}`, `${sR} ${mid}`, `${sR} ${sB}`, `${sL} ${sB}`, `${sL} ${mid}`]), opacity: 0.85 },
			// Then the rest is drawn through it.
			{ clipPath: shape([`${bL} ${bT}`, `${bR} ${bT}`, `${bR} ${bB}`, `${bR} ${bB}`, `${bL} ${bB}`, `${bL} ${bB}`]), opacity: 0.2 },
		],
		{ duration: 400, easing: 'cubic-bezier(0.55, 0, 0.75, 0.2)' },
	);
	return anim.finished.then(() => ghost.remove(), () => ghost.remove());
}

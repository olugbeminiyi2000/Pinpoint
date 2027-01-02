export const lessMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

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
		void el.offsetWidth;
		el.classList.remove('is-enter');
	}, 150);
}

export function odometer(el: HTMLElement, value: number): void {
	const digits = String(value).split('');
	let ghost = el.querySelector<HTMLElement>(':scope > .ghost');
	let reels = el.querySelector<HTMLElement>(':scope > .reels');
	if (!ghost || !reels) {
		el.textContent = '';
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
			{ offset: 0.45, clipPath: shape([`${bL} ${bB}`, `${bR} ${bB}`, `${sR} ${mid}`, `${sR} ${sB}`, `${sL} ${sB}`, `${sL} ${mid}`]), opacity: 0.85 },
			{ clipPath: shape([`${bL} ${bT}`, `${bR} ${bT}`, `${bR} ${bB}`, `${bR} ${bB}`, `${bL} ${bB}`, `${bL} ${bB}`]), opacity: 0.2 },
		],
		{ duration: 400, easing: 'cubic-bezier(0.55, 0, 0.75, 0.2)' },
	);
	return anim.finished.then(() => ghost.remove(), () => ghost.remove());
}

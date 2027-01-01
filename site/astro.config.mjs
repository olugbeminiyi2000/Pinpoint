// @ts-check
// Pinpoint's docs site (M6, D-192): Starlight, in a design of Pinpoint's own (docs/m6-docs-design.md).
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLlmsTxt from 'starlight-llms-txt';

// Where the site is served, and the folder under that address: on GitHub Pages the site lives at
// https://<owner>.github.io/Pinpoint/, so the deploy sets PINPOINT_DOCS_BASE=/Pinpoint (D-205).
const base = (process.env.PINPOINT_DOCS_BASE ?? '/').replace(/\/?$/, '/');

export default defineConfig({
	site: process.env.PINPOINT_DOCS_URL ?? 'http://localhost:4321',
	base,
	integrations: [
		starlight({
			title: 'Pinpoint',
			favicon: '/favicon.svg',
			// The same pin as PNG and .ico, for browsers that do not show an SVG icon (Safari), and for phones' home screens.
			head: [
				{ tag: 'link', attrs: { rel: 'icon', type: 'image/png', sizes: '32x32', href: `${base}favicon-32.png` } },
				{ tag: 'link', attrs: { rel: 'alternate icon', href: `${base}favicon.ico` } },
				{ tag: 'link', attrs: { rel: 'apple-touch-icon', href: `${base}apple-touch-icon.png` } },
			],
			social: [{ icon: 'github', label: 'Pinpoint on GitHub', href: 'https://github.com/olugbeminiyi2000/Pinpoint' }],
			description: "Pin a comment to the exact part of a running web app; the developer gets the file and line that drew it, to fix by hand or with a coding agent.",
			customCss: [
				'@fontsource/instrument-serif/400.css',
				'@fontsource/instrument-serif/400-italic.css',
				'@fontsource-variable/inter',
				'@fontsource-variable/jetbrains-mono',
				'./src/styles/pinpoint.css',
				'./src/styles/motion.css',
			],
			components: {
				SiteTitle: './src/components/SiteTitle.astro',
				ThemeSelect: './src/components/ThemeSelect.astro',
				TableOfContents: './src/components/TableOfContents.astro',
				PageTitle: './src/components/PageTitle.astro',
				Footer: './src/components/Footer.astro',
			},
			plugins: [starlightLlmsTxt({ projectName: 'Pinpoint' })],
			expressiveCode: {
				themes: ['github-dark-default', 'github-light-default'],
				styleOverrides: {
					borderRadius: '0.75rem',
					codeFontFamily: 'var(--sl-font-mono)',
					// The panels take the site's own colours, so dark is true black, not the theme's blue-grey.
					codeBackground: 'var(--pp-panel)',
					borderColor: 'var(--sl-color-hairline-light)',
					frames: {
						editorTabBarBackground: 'var(--sl-color-gray-6)',
						editorActiveTabBackground: 'var(--pp-panel)',
						editorTabBarBorderBottomColor: 'var(--sl-color-hairline-light)',
						terminalBackground: 'var(--pp-panel)',
						terminalTitlebarBackground: 'var(--sl-color-gray-6)',
						terminalTitlebarBorderBottomColor: 'var(--sl-color-hairline-light)',
					},
				},
			},
			tableOfContents: { minHeadingLevel: 2, maxHeadingLevel: 3 },
			sidebar: [
				// In the order a reader goes: why and a first try, then on their own computer, then with
				// hosted services, then for a team on the internet (D-195).
				{ label: 'Start here', items: [{ label: 'Home', link: '/' }, { slug: 'start/why' }, { slug: 'start/sample' }, { slug: 'start/quickstart' }] },
				{
					label: 'On your computer',
					items: [{ slug: 'local/choices' }, { slug: 'local/from-npm' }, { slug: 'local/from-source' }, { slug: 'local/docker' }, { slug: 'local/databases' }, { slug: 'local/team' }],
				},
				{
					label: 'Hosted services',
					items: [
						{ slug: 'hosted/services' },
						{ slug: 'hosted/neon', label: 'Comments on Neon' },
						{ slug: 'hosted/tidb', label: 'Comments on TiDB Cloud' },
						{ slug: 'hosted/atlas', label: 'Comments on MongoDB Atlas' },
						{ slug: 'hosted/neon-storage', label: 'Pictures on Neon Object Storage' },
					],
				},
				{ label: 'For a team', items: [{ slug: 'team/overview' }, { slug: 'team/hosting' }] },
				{ label: 'Using it every day', items: [{ slug: 'use/reviewers' }, { slug: 'use/developers' }, { slug: 'use/inbox' }] },
				{
					label: 'Improve Pinpoint',
					items: [{ slug: 'improve/overview' }, { slug: 'improve/releasing' }, { label: 'Testing on real accounts', collapsed: true, items: [{ autogenerate: { directory: 'improve/accounts' } }] }],
				},
				{ label: 'Reference', items: [{ slug: 'reference/commands' }, { slug: 'reference/settings' }, { slug: 'reference/words' }] },
				{
					label: 'How it works',
					items: [
						{ slug: 'how-it-works' },
						{ slug: 'how-it-works/build-plugin' },
						{ slug: 'how-it-works/manifest' },
						{ slug: 'how-it-works/loader' },
						{ slug: 'how-it-works/widget' },
						{ slug: 'how-it-works/server' },
						{ slug: 'how-it-works/storage' },
						{ slug: 'how-it-works/agents' },
						{ slug: 'how-it-works/spikes' },
						{ slug: 'how-it-works/ideas' },
						{ label: 'Every card', collapsed: true, items: [{ autogenerate: { directory: 'how-it-works/ideas' } }] },
						{ slug: 'how-it-works/design' },
						{ slug: 'how-it-works/decisions' },
						{ slug: 'how-it-works/tuning' },
					],
				},
			],
		}),
	],
});

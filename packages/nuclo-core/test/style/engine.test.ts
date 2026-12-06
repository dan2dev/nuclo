/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createCss, getCssText, resetStyles } from '../../src/style';
import { atomBlock, hash } from '../../src/style/engine';

beforeEach(() => {
	resetStyles();
});

describe('hash', () => {
	it('is deterministic and content-based', () => {
		expect(hash('color:red')).toBe(hash('color:red'));
		expect(hash('color:red')).not.toBe(hash('color:blue'));
	});

	it('produces css-class-safe names', () => {
		expect('n' + hash('|x|padding:16px')).toMatch(/^n[a-z0-9]+$/);
	});
});

describe('atomBlock', () => {
	it('dedupes identical declaration blocks to one class and one rule', () => {
		const a = atomBlock(undefined, '', ['padding', '16px']);
		const b = atomBlock(undefined, '', ['padding', '16px']);
		expect(a).toBe(b);
		const occurrences = getCssText().split('padding:16px').length - 1;
		expect(occurrences).toBe(1);
	});

	it('does not collide when query and suffix contain key delimiters', () => {
		const a = atomBlock('a', '|b', ['color', 'red']);
		const b = atomBlock('a|', 'b', ['color', 'red']);
		expect(a).not.toBe(b);
	});

	it('mints distinct classes per variant and per declaration set', () => {
		const base = atomBlock(undefined, '', ['color', 'red']);
		const hovered = atomBlock(undefined, ':hover', ['color', 'red']);
		const scoped = atomBlock('@media (min-width: 768px)', '', ['color', 'red']);
		expect(new Set([base, hovered, scoped]).size).toBe(3);
	});

	it('preserves authored declaration order, so shorthands still reset earlier longhands', () => {
		const cls = atomBlock(undefined, '', ['padding-top', '20px', 'padding', '16px']);
		// Emitting in authored order is load-bearing: sorted alphabetically the
		// shorthand would come first and padding-top:20px would survive.
		expect(getCssText()).toContain(`.${cls}{padding-top:20px;padding:16px}`);
	});

	it('mints distinct classes for the same declarations in a different order', () => {
		const a = atomBlock(undefined, '', ['color', 'red', 'background', 'blue']);
		const b = atomBlock(undefined, '', ['background', 'blue', 'color', 'red']);
		expect(a).not.toBe(b);
	});

	it('injects rules into the document stylesheet', () => {
		const cls = atomBlock(undefined, '', ['margin', '8px']);
		const el = document.getElementById('nuclo-styles') as HTMLStyleElement;
		expect(el).toBeTruthy();
		const rules = Array.from(el.sheet!.cssRules);
		expect(rules.some((r) => r.cssText.includes(cls))).toBe(true);
	});
});

describe('rule ordering', () => {
	it('keeps base rules before media groups regardless of usage order', () => {
		const { css } = createCss({
			screens: { md: '(min-width: 768px)' },
		});
		// Media-scoped declaration first, base second.
		css({ md: { p: 32 } });
		css({ p: 16 });

		const el = document.getElementById('nuclo-styles') as HTMLStyleElement;
		const rules = Array.from(el.sheet!.cssRules);
		const baseIdx = rules.findIndex((r) => r instanceof CSSStyleRule && r.cssText.includes('padding'));
		const mediaIdx = rules.findIndex((r) => r.type === CSSRule.MEDIA_RULE);
		expect(baseIdx).toBeGreaterThanOrEqual(0);
		expect(mediaIdx).toBeGreaterThanOrEqual(0);
		expect(baseIdx).toBeLessThan(mediaIdx);
	});

	it('orders screen groups by theme declaration order, not usage order', () => {
		const { css } = createCss({
			screens: { sm: '(min-width: 640px)', md: '(min-width: 768px)' },
		});
		css({ md: { p: 32 }, sm: { p: 24 } }); // md used first

		const el = document.getElementById('nuclo-styles') as HTMLStyleElement;
		const media = Array.from(el.sheet!.cssRules).filter(
			(r): r is CSSMediaRule => r.type === CSSRule.MEDIA_RULE,
		);
		const smIdx = media.findIndex((r) => r.media.mediaText.includes('640px'));
		const mdIdx = media.findIndex((r) => r.media.mediaText.includes('768px'));
		expect(smIdx).toBeGreaterThanOrEqual(0);
		expect(smIdx).toBeLessThan(mdIdx);
	});

	it('keeps CSSOM screen groups in theme order when the sheet was bound before createCss()', () => {
		createCss().css({ color: 'black' }); // binds the sheet first
		const { css } = createCss({
			screens: { md: '(min-width: 768px)', lg: '(min-width: 1024px)' },
		});
		css({ lg: { color: 'red' } }); // lg used first
		css({ md: { color: 'blue' } });

		const el = document.getElementById('nuclo-styles') as HTMLStyleElement;
		const media = Array.from(el.sheet!.cssRules)
			.filter((r): r is CSSMediaRule => r.type === CSSRule.MEDIA_RULE)
			.map((r) => r.media.mediaText);
		expect(media).toEqual(['(min-width: 768px)', '(min-width: 1024px)']);
	});

	it('serializes getCssText with base first then screens in theme order', () => {
		const { css } = createCss({
			screens: { sm: '(min-width: 640px)', md: '(min-width: 768px)' },
		});
		css({ md: { p: 32 }, sm: { p: 24 }, p: 16 });

		const text = getCssText();
		const baseIdx = text.indexOf('padding:16px');
		const smIdx = text.indexOf('padding:24px');
		const mdIdx = text.indexOf('padding:32px');
		expect(baseIdx).toBeGreaterThanOrEqual(0);
		expect(baseIdx).toBeLessThan(smIdx);
		expect(smIdx).toBeLessThan(mdIdx);
		expect(text).toContain('@media (min-width: 640px){');
		expect(text).toContain('@media (min-width: 768px){');
	});
});

describe('document swap (test isolation)', () => {
	it('replays all known rules into a fresh stylesheet after the old one is removed', () => {
		const { css } = createCss({ screens: { md: '(min-width: 768px)' } });
		css({ p: 16, md: { p: 32 } });

		// Simulate a test runner wiping the document head.
		document.head.innerHTML = '';
		expect(document.getElementById('nuclo-styles')).toBeNull();

		// Any css() call rebinds and replays the registry.
		css({ m: 4 });

		const el = document.getElementById('nuclo-styles') as HTMLStyleElement;
		const all = Array.from(el.sheet!.cssRules).map((r) => r.cssText).join('');
		expect(all).toContain('padding: 16px');
		expect(all).toContain('margin: 4px');
		expect(all).toContain('padding: 32px');
	});

	it('replaces a non-style element occupying the reserved stylesheet id', () => {
		const blocker = document.createElement('div');
		blocker.id = 'nuclo-styles';
		document.head.appendChild(blocker);

		const { css } = createCss({});
		const result = css({ color: 'red' });
		const el = document.getElementById('nuclo-styles');

		expect(el).toBeInstanceOf(HTMLStyleElement);
		expect((el as HTMLStyleElement).sheet!.cssRules[0].cssText).toContain(result.className);
	});
});

describe('resetStyles', () => {
	it('clears the registry and removes the style element', () => {
		const { css } = createCss({});
		css({ p: 16 });
		expect(getCssText()).toContain('padding:16px');

		resetStyles();
		expect(getCssText()).toBe('');
		expect(document.getElementById('nuclo-styles')).toBeNull();
	});
});

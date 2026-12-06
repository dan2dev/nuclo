/**
 * @vitest-environment jsdom
 *
 * The SSR recipe inlines getCssText() in <style id="nuclo-styles">. A value
 * holding "</style" (say, a raw value built from user data) must not close
 * that element early and inject the rest as HTML.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createCss, getCssText, resetStyles } from '../../src/style';

beforeEach(() => {
	resetStyles();
	document.head.innerHTML = '';
});

describe('getCssText() inlined in a <style> element', () => {
	it('escapes "</style" in any case so the element cannot close early', () => {
		const { css } = createCss({});
		css({ content: '"</style><b>x</b>"' });
		css({ raw: { '--tag': '"</STYLE >"' } });
		const text = getCssText();
		expect(text).not.toMatch(/<\/style/i);
		expect(text).toContain('content:"<\\/style><b>x</b>"');
		expect(text).toContain('--tag:"<\\/STYLE >"');

		const doc = new DOMParser().parseFromString(`<!doctype html><head><style>${text}</style></head>`, 'text/html');
		expect(doc.querySelector('b')).toBeNull();
		expect(doc.querySelector('style')!.textContent).toBe(text);
	});

	it('leaves every other "<" alone, as in range media queries', () => {
		const { css } = createCss({ screens: { wide: '(400px <= width)' } });
		css({ wide: { p: 1 } });
		expect(getCssText()).toContain('@media (400px <= width){');
	});

	it('still dedupes the escaped rule on hydration, since CSS reads "\\/" as "/"', () => {
		const render = () => createCss({}).css({ content: '"</style>"' });
		render();
		const ssrText = getCssText();
		resetStyles();
		document.head.innerHTML = `<style id="nuclo-styles">${ssrText}</style>`;

		render();
		const sheet = (document.getElementById('nuclo-styles') as HTMLStyleElement).sheet!;
		expect(Array.from(sheet.cssRules).map((rule) => rule.cssText)).toEqual([expect.stringContaining('content: "</style>"')]);
	});
});

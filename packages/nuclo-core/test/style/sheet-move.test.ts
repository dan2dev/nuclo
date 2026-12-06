/**
 * @vitest-environment jsdom
 *
 * Moving the <style> element (head re-ordering, DOM morphing) gives it a new
 * sheet parsed from its text, which drops every rule inserted through CSSOM.
 * ensureSheet()'s cached-sheet check must notice, not keep the dead sheet.
 */
import { beforeEach, expect, it } from 'vitest';
import { createCss, resetStyles } from '../../src/style';

beforeEach(() => {
	resetStyles();
	document.head.innerHTML = '';
});

it('keeps inserting into the live sheet after the style element is moved', () => {
	const { css } = createCss();
	const red = css({ color: 'red' }).className;
	const el = document.getElementById('nuclo-styles') as HTMLStyleElement;
	el.remove();
	document.head.appendChild(el);

	const blue = css({ color: 'blue' }).className;
	const live = (document.getElementById('nuclo-styles') as HTMLStyleElement).sheet!;
	const text = Array.from(live.cssRules).map((rule) => rule.cssText).join('\n');
	expect(text).toContain('.' + red);
	expect(text).toContain('.' + blue);
});

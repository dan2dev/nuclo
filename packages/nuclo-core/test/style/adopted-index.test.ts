/**
 * @vitest-environment jsdom
 *
 * The index of adopted (server-rendered) rules that ensureSheet() builds, and
 * what inserting rules costs when nothing was adopted.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCss, resetStyles } from '../../src/style';

beforeEach(() => {
	resetStyles();
	document.head.innerHTML = '';
});

function liveSheet() {
	return (document.getElementById('nuclo-styles') as HTMLStyleElement).sheet!;
}

function texts(rules: CSSRuleList) {
	return Array.from(rules).map((rule) => rule.cssText);
}

describe('adopted stylesheet index', () => {
	// In Blink, reading a rule back (cssRules[i]) creates a CSSOM wrapper that
	// the sheet keeps for good, so a client-rendered app must never do it.
	it('never reads an inserted rule back when nothing was adopted', () => {
		const { css } = createCss({ screens: { md: '(min-width: 768px)' } });
		css({ p: 1, md: { p: 1 } });
		const sheet = liveSheet();
		const group = Array.from(sheet.cssRules).find((rule) => rule.type === CSSRule.MEDIA_RULE) as CSSMediaRule;
		const sheetReads = vi.spyOn(sheet, 'cssRules', 'get');
		const groupReads = vi.spyOn(group, 'cssRules', 'get');
		for (let i = 2; i <= 20; i++) css({ p: i, md: { p: i } });
		expect(sheetReads).not.toHaveBeenCalled();
		// Only the length each grouped insert needs for its index.
		expect(groupReads.mock.calls.length).toBeLessThanOrEqual(19);
		expect(group.cssRules.length).toBe(20);
		sheetReads.mockRestore();
		groupReads.mockRestore();
	});

	it('claims an adopted rule only in its own scope', () => {
		const theme = { screens: { md: '(min-width: 768px)' } } as const;
		const grouped = createCss(theme).css({ md: { color: 'red' } }).className;
		resetStyles();
		document.head.innerHTML = '';

		// Server text with the same two rules in the opposite scopes.
		const el = document.createElement('style');
		el.id = 'nuclo-styles';
		el.textContent = `.${grouped} { color: red; } @media (min-width: 768px) { .card { color: red; } }`;
		document.head.appendChild(el);

		const { css } = createCss(theme);
		css({ md: { color: 'red' } });
		css('card', { color: 'red' });

		const sheet = liveSheet();
		const group = Array.from(sheet.cssRules).find((rule) => rule.type === CSSRule.MEDIA_RULE) as CSSMediaRule;
		expect(texts(sheet.cssRules)).toContain(`.${grouped} { color: red; }`);
		expect(texts(sheet.cssRules)).toContain('.card { color: red; }');
		expect(texts(group.cssRules)).toEqual(['.card { color: red; }', `.${grouped} { color: red; }`]);
	});
});

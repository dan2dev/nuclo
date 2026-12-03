/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCss, cx, getCssText, resetStyles } from '../../src/style';

beforeEach(() => resetStyles());

describe('style cache correctness and CSSOM work', () => {
	it('merges conflicting generated tokens in a single string or class object', () => {
		const { css } = createCss();
		const a = css({ p: 8, color: 'red' });
		const b = css({ color: 'blue' });
		const expected = cx(a, b).className;
		expect(cx(`${a} ${b}`).className).toBe(expected);
		expect(cx({ className: `${a} ${b}` }).className).toBe(expected);
	});

	it('observes updated class names on reused input objects', () => {
		const a = { className: 'one' };
		const b = { className: 'two' };
		expect(cx(a, b).className).toBe('one two');
		b.className = 'three';
		expect(cx(a, b).className).toBe('one three');
	});

	it('recompiles an existing recipe after resetStyles', () => {
		const recipe = createCss().variants({ base: { p: 8 }, variants: { tone: { blue: { color: 'blue' } } } });
		const first = recipe({ tone: 'blue' });
		const text = getCssText();
		resetStyles();
		expect(recipe({ tone: 'blue' }).className).toBe(first.className);
		expect(getCssText()).toBe(text);
	});

	it.each(['css', 'cx', 'variants'] as const)('restores a removed sheet on a cached %s call', (kind) => {
		const instance = createCss();
		const input = { color: 'red' } as const;
		const a = instance.css(input);
		const b = instance.css({ p: 8 });
		const recipe = instance.variants({ base: { color: 'blue' } });
		const run = kind === 'css' ? () => instance.css(input) : kind === 'cx' ? () => cx(a, b) : () => recipe();
		const first = run();
		document.getElementById('nuclo-styles')!.remove();
		expect(run()).toBe(first);
		const sheet = (document.getElementById('nuclo-styles') as HTMLStyleElement).sheet!;
		expect(Array.from(sheet.cssRules).some(rule => rule.cssText.includes(`.${first.className}`))).toBe(true);
	});

	it.each([false, true])('does not serialize a growing media group on insertion (hydration: %s)', (hydrate) => {
		if (hydrate) {
			const style = document.createElement('style');
			style.id = 'nuclo-styles';
			// Keep an unmatched SSR rule in the external index throughout the test.
			style.textContent = '@media (min-width: 768px) { .external { color: red; } }';
			document.head.appendChild(style);
		}
		const { css } = createCss({ screens: { md: '(min-width: 768px)' } });
		css({ md: { p: 1 } });
		const sheet = (document.getElementById('nuclo-styles') as HTMLStyleElement).sheet!;
		const group = sheet.cssRules[0] as CSSMediaRule;
		const serialize = vi.spyOn(group, 'cssText', 'get');
		for (let i = 2; i <= 200; i++) css({ md: { p: i } });
		expect(serialize).not.toHaveBeenCalled();
		expect(group.cssRules.length).toBe(hydrate ? 201 : 200);
		serialize.mockRestore();
	});

	it('memoizes cx() with a falsy second argument and re-emits its rules after resetStyles', () => {
		const { css } = createCss();
		const style = { p: 8, hover: { color: 'red' } } as const;
		const base = css(style);
		const off = cx(base, false);
		expect(off.className).toBe(base.className);
		expect(cx(base, null)).toBe(off);
		expect(cx(undefined, base)).toBe(off);
		const mutable = { className: 'one two' };
		expect(cx(mutable, false).className).toBe('one two');
		mutable.className = 'three';
		expect(cx(mutable, false).className).toBe('three');
		resetStyles();
		expect(cx(css(style), false).className).toBe(base.className);
		expect(getCssText()).toContain('padding:8px');
	});

	it('re-emits a cached three-way merge after resetStyles', () => {
		const { css } = createCss();
		const compose = () => cx(css({ p: 8, color: 'red' }), css({ color: 'blue' }), css({ m: 2 })).className;
		const first = compose();
		expect(compose()).toBe(first);
		const text = getCssText();
		resetStyles();
		expect(compose()).toBe(first);
		expect(getCssText()).toBe(text);
		expect(text).toContain(`.${first}{padding:8px;color:blue;margin:2px}`);
	});

	it('serializes the same rule text it inserts, including values with colons and digits', () => {
		const { css } = createCss({ screens: { md: '(min-width: 768px)' } });
		const cls = css({ raw: { '--u': 'url(data:a;b,12:3)', '--n': '10:20' }, md: { content: '"7:x"' } }).className.split(' ');
		const sheet = (document.getElementById('nuclo-styles') as HTMLStyleElement).sheet as CSSStyleSheet;
		expect(sheet.cssRules.length).toBe(2);
		expect(getCssText()).toBe(
			`.${cls[0]}{--u:url(data:a;b,12:3);--n:10:20}@media (min-width: 768px){.${cls[1]}{content:"7:x"}}`,
		);
	});

	it('mints no class for a block with no declarations', () => {
		const { css } = createCss();
		expect(css({ raw: {} }).className).toBe('');
		expect(css({ hover: { raw: {} } }).className).toBe('');
		expect(getCssText()).toBe('');
	});

	it('does not reuse a cached merge after a named class is redefined', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { css } = createCss();
		const other = css({ color: 'green' });
		const first = cx(css('dup', { p: 1 }), other).className;
		const second = cx(css('dup', { m: 2 }), other).className;
		expect(second).not.toBe(first);
		expect(getCssText()).toContain(`.${second}{margin:2px;color:green}`);
		warn.mockRestore();
	});

	it('serializes rules added between getCssText() calls in cascade order', () => {
		const { css, globalStyle } = createCss({ screens: { md: '(min-width: 768px)' } });
		const a = css({ p: 1, md: { p: 2 } }).className.split(' ');
		expect(getCssText()).toBe(`.${a[0]}{padding:1px}@media (min-width: 768px){.${a[1]}{padding:2px}}`);
		globalStyle('body', { m: 0 });
		const b = css({ m: 3, md: { m: 4 } }).className.split(' ');
		expect(getCssText()).toBe(
			`.${a[0]}{padding:1px}body{margin:0}.${b[0]}{margin:3px}` +
				`@media (min-width: 768px){.${a[1]}{padding:2px}.${b[1]}{margin:4px}}`,
		);
		resetStyles();
		expect(getCssText()).toBe('');
	});
});

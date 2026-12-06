/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it } from 'vitest';
import { createCss, cx, resetStyles } from '../../src/style';

beforeEach(() => resetStyles());

describe('cx() of results', () => {
	it('returns a lone result itself, whatever falsy inputs surround it', () => {
		const { css } = createCss({ screens: { md: '(min-width: 768px)' } });
		const style = css({ p: 8, hover: { color: 'red' }, md: { p: 16 } });
		expect(cx(style)).toBe(style);
		expect(cx(false, style, null, undefined)).toBe(style);
	});

	// The shortcut above is only valid because every result is already composed.
	it('would compose a lone result to the classes it already has', () => {
		const { css } = createCss({ screens: { md: '(min-width: 768px)' } });
		const a = css('card', { p: 8, color: 'red', hover: { color: 'blue' }, md: { m: 1 } });
		const b = css({ color: 'green', hover: { p: 2 } });
		for (const result of [a, b, cx(a, b), cx(a, 'extra other', b), cx(b, a)]) {
			expect(cx(result)).toBe(result);
			expect(cx([result]).className).toBe(result.className); // arrays take the full compose path
		}
	});

	it('mints results whose only own property is className', () => {
		const { css } = createCss({});
		const merged = cx(css({ p: 8, color: 'red' }), css({ color: 'blue' }));
		expect(Object.getOwnPropertyNames(merged)).toEqual(['className']);
		expect(Object.keys(merged)).toEqual(['className']);
		expect(`${merged}`).toBe(merged.className);
	});
});

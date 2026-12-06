/**
 * @vitest-environment jsdom
 *
 * variants() caches one result per selection. The cache is private, but a hit
 * is observable: it returns the same result object again.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { createCss, getCssText, resetStyles } from '../../src/style';

beforeEach(() => resetStyles());

describe('variants() selection cache', () => {
	it('caches a recipe without groups, and drops it on resetStyles()', () => {
		const box = createCss({}).variants({ base: { p: 4 } });
		const first = box();
		expect(box()).toBe(first);
		resetStyles();
		const second = box();
		expect(second).not.toBe(first);
		expect(second.className).toBe(first.className);
		expect(getCssText()).toContain('padding:4px');
		expect(box()).toBe(second);
	});

	it('keeps an unset group apart from the value "undefined"', () => {
		const { css, variants } = createCss({});
		const recipe = variants({ variants: { tone: { undefined: { color: 'red' }, blue: { color: 'blue' } } } });
		const unset = recipe();
		const named = recipe({ tone: 'undefined' });
		expect(unset.className).toBe('');
		expect(named.className).toBe(css({ color: 'red' }).className);
		expect(recipe()).toBe(unset);
		expect(recipe({ tone: 'undefined' })).toBe(named);
	});

	it('shares an entry between true and "true", and tells apart the last group', () => {
		const { variants } = createCss({});
		const recipe = variants({
			variants: {
				on: { true: { color: 'red' } },
				size: { sm: { p: 1 }, lg: { p: 2 } },
				tone: { a: { m: 1 }, b: { m: 2 } },
			},
		});
		const lgB = recipe({ on: true, size: 'lg', tone: 'b' });
		expect(recipe({ on: 'true' as unknown as true, size: 'lg', tone: 'b' })).toBe(lgB);
		const lgA = recipe({ on: true, size: 'lg', tone: 'a' });
		expect(lgA).not.toBe(lgB);
		expect(recipe({ on: true, size: 'lg', tone: 'a' })).toBe(lgA);
		expect(recipe({ on: true, size: 'lg', tone: 'b' })).toBe(lgB);
	});
});

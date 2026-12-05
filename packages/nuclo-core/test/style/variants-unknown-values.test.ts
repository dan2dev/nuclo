/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { createCss, resetStyles } from '../../src/style';
import '../../src/bootstrap';

beforeEach(() => {
	resetStyles();
});

/**
 * The recipe cache is keyed by the selection. A value its group does not
 * declare styles nothing, so caching it would add one entry — kept for the
 * life of the recipe — per distinct value an app ever passes.
 */
describe('variants() — values a group does not declare are not cached', () => {
	// The cache is private, but observable: css() builds a new result object
	// per call, so only a cache hit returns the same one twice.
	function recipe() {
		const { css, variants } = createCss({});
		const button = variants({
			base: { p: 4 },
			variants: {
				size: { sm: { m: 1 }, lg: { m: 2 } },
				active: { true: { color: 'red' }, false: { color: 'blue' } },
			},
			defaultVariants: { size: 'sm' },
			compoundVariants: [{ size: 'lg', active: true, css: { rounded: 8 } }],
		});
		return { css, button, loose: button as (props?: Record<string, unknown>) => { className: string } };
	}

	it('declared selections are cached: the same result object on repeat', () => {
		const { button } = recipe();
		const first = button({ size: 'lg', active: true });
		expect(button({ size: 'lg', active: true })).toBe(first);
		expect(button()).toBe(button({ size: 'sm' }));
		expect(button({ active: false })).toBe(button({ active: false }));
	});

	it('an undeclared value renders as if its group were unset, and is not cached', () => {
		const { css, button, loose } = recipe();
		expect(css({ p: 4 })).not.toBe(css({ p: 4 })); // the premise above
		for (let i = 0; i < 50; i++) {
			const first = loose({ size: `user-${i}` });
			expect(first.className).toBe(css({ p: 4 }).className);
			expect(loose({ size: `user-${i}` })).not.toBe(first);
		}
		// Nothing declared was disturbed.
		expect(button({ size: 'lg' })).toBe(button({ size: 'lg' }));
		expect(button()).toBe(button());
	});

	it('one undeclared group is enough to skip the cache; declared groups still style', () => {
		const { css, loose } = recipe();
		const a = loose({ size: 'lg', active: 'maybe' });
		const b = loose({ size: 'lg', active: 'maybe' });
		expect(a.className).toBe(css({ p: 4, m: 2 }).className);
		expect(b.className).toBe(a.className);
		expect(b).not.toBe(a);
	});

	it('a name inherited from Object.prototype is not a declared value', () => {
		const { css, loose } = recipe();
		for (const name of ['toString', 'constructor', 'hasOwnProperty']) {
			const first = loose({ size: name });
			expect(first.className).toBe(css({ p: 4 }).className);
			expect(loose({ size: name })).not.toBe(first);
		}
	});

	it('boolean and numeric props still hit their declared keys', () => {
		const { variants } = createCss({});
		const cell = variants({ variants: { on: { true: { color: 'red' } }, cols: { 2: { m: 2 } } } });
		expect(cell({ on: true, cols: 2 })).toBe(cell({ on: true, cols: 2 }));
		// `false` is not declared for `on`.
		const off = { on: false as unknown as true, cols: 2 as const };
		expect(cell(off)).not.toBe(cell(off));
		expect(cell(off).className).toBe(cell({ cols: 2 }).className);
	});

	it('an unset group (no prop, no default) is a declared selection', () => {
		const { button } = recipe();
		expect(button({ size: undefined })).toBe(button());
		expect(button({ active: undefined, size: 'lg' })).toBe(button({ size: 'lg' }));
	});
});

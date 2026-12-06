/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCss, css as defaultCss, getCssText, resetStyles } from '../../src/style';
import { camelToKebab } from '../../src/shared/strings';

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	resetStyles();
	warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

const PRINTABLE_ASCII = /^[\x20-\x7e]*$/;

describe('css() property names', () => {
	it.each(['WebkitLineClamp', 'MozAppearance', 'msGridRow', 'borderTopLeftRadius', 'fooBAR', 'opacity'])(
		'converts %s like the SSR camelToKebab()',
		(prop) => {
			const result = createCss({}).css({ [prop]: 'v' } as never);
			expect(getCssText()).toBe(`.${result.className}{${camelToKebab(prop)}:v}`);
		},
	);
});

describe('css() name validation', () => {
	it.each(['a', 'Btn2', '_x', '-x', '--9', 'a-9', 'a_b-c'])('uses the valid name %j verbatim', (name) => {
		expect(createCss({}).css(name, { p: 1 }).className).toBe(name);
		expect(warn).not.toHaveBeenCalled();
	});

	it.each(['', '-', '9a', '-9a', 'a b', 'a.b', 'a\n', 'caf\u00e9', 'a:b'])(
		'falls back for the invalid name %j, warning once per call',
		(name) => {
			const result = createCss({}).css(name, { p: 1, hover: { color: 'red' } });
			expect(result.className.split(' ')).toHaveLength(2);
			expect(result.className.split(' ')).not.toContain(name);
			expect(warn).toHaveBeenCalledOnce();
			expect(String(warn.mock.calls[0][0])).toContain('not a valid CSS class name');
		},
	);
});

describe('warning text', () => {
	it('is plain ASCII for an invalid name', () => {
		createCss({}).css('has space', { p: 1 });
		expect(String(warn.mock.calls[0][0])).toMatch(PRINTABLE_ASCII);
	});

	it('is plain ASCII for a name reused by another style', () => {
		const { css } = createCss({});
		css('dupe', { p: 1 });
		css('dupe', { p: 2 });
		expect(String(warn.mock.calls[0][0])).toContain('already used by a different style');
		expect(String(warn.mock.calls[0][0])).toMatch(PRINTABLE_ASCII);
	});

	it('is plain ASCII for nested media queries that cannot combine', () => {
		createCss({ screens: { print: 'print', tv: 'screen' } }).css({ print: { tv: { color: 'red' } } });
		expect(String(warn.mock.calls[0][0])).toContain('cannot combine nested media queries');
		expect(String(warn.mock.calls[0][0])).toMatch(PRINTABLE_ASCII);
	});
});

describe('themeless css()', () => {
	it('accepts the named and the unnamed form', () => {
		expect(defaultCss('global-named', { p: 1 }).className).toBe('global-named');
		const anonymous = defaultCss({ p: 2 });
		expect(getCssText()).toContain(`.${anonymous.className}{padding:2px}`);
		expect(getCssText()).toContain('.global-named{padding:1px}');
	});
});

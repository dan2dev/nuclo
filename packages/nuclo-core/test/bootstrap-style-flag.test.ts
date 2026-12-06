/**
 * src/bootstrap.ts registers the styling globals unless the app's bundler
 * defines __NUCLO_STYLE__ as false. A define replaces the identifier at build
 * time; these tests set a global of the same name instead, which the
 * bootstrap's `typeof` check reads the same way at run time.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const CORE = ['list', 'update', 'when', 'region', 'into', 'on', 'scope', 'render', 'hydrate', 'forceUpdate'];
const STYLE = ['createCss', 'css', 'cx', 'variants', 'keyframes', 'globalStyle'];
const g = globalThis as Record<string, unknown>;

async function bootstrap(flag?: boolean) {
	for (const name of [...CORE, ...STYLE]) delete g[name];
	if (flag === undefined) delete g.__NUCLO_STYLE__;
	else g.__NUCLO_STYLE__ = flag;
	vi.resetModules();
	await import('../src/bootstrap');
}

afterEach(() => bootstrap());

describe('bootstrap __NUCLO_STYLE__ flag', () => {
	it('registers every runtime and styling global when the flag is unset', async () => {
		await bootstrap();
		for (const name of [...CORE, ...STYLE]) expect(typeof g[name], name).toBe('function');
	});

	it('registers the styling globals when the flag is true', async () => {
		await bootstrap(true);
		for (const name of STYLE) expect(typeof g[name], name).toBe('function');
	});

	it('skips only the styling globals when the flag is false', async () => {
		await bootstrap(false);
		for (const name of CORE) expect(typeof g[name], name).toBe('function');
		for (const name of STYLE) expect(name in g, name).toBe(false);
	});
});

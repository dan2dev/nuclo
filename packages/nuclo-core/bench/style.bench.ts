/** Styling hot-path benchmarks — run with: bun bench/style.bench.ts */
import { gc } from 'bun';
import { createCss, cx, getCssText, resetStyles } from '../src/style';

function bench(name: string, fn: () => void, iterations: number): void {
	for (let i = 0; i < Math.min(iterations, 2_000); i++) fn();
	const start = performance.now();
	for (let i = 0; i < iterations; i++) fn();
	const elapsed = performance.now() - start;
	console.log(`${name}: ${((elapsed * 1e6) / iterations).toFixed(0)} ns/op`);
}

resetStyles();
const instance = createCss({ screens: { md: '(min-width: 768px)' }, colors: { primary: '#123' } });
const stableInput = { p: 8, color: 'red', hover: { color: 'blue' }, md: { p: 12 } } as const;
const base = instance.css({ p: 8, color: 'red', display: 'flex' });
const active = instance.css({ color: 'blue', opacity: 0.8 });
const baseWithHover = instance.css({ p: 8, color: 'red', display: 'flex', hover: { color: 'blue' } });
const third = instance.css({ m: 2 });
/** Three selector contexts, eight declarations — the shape of a typical component style. */
const realistic = (p: number) => ({ p, color: 'primary', row: true, items: 'center', rounded: 4, hover: { color: 'blue', opacity: 0.8 }, md: { p: p + 1 } }) as const;
let flip = false;
const recipe = instance.variants({
	base: { rounded: 4 },
	variants: {
		tone: { primary: { color: 'blue' }, danger: { color: 'red' } },
		size: { sm: { p: 4 }, lg: { p: 12 } },
	},
});

bench('css (same object)', () => { instance.css(stableInput); }, 500_000);
bench('css (equal temporary object)', () => { instance.css({ p: 8, color: 'red' }); }, 200_000);
bench('cx (two generated blocks)', () => { cx(base, active); }, 500_000);
bench('css (equal temporary object, realistic shape)', () => { instance.css(realistic(8)); }, 200_000);
bench('cx (single input)', () => { cx(base); }, 500_000);
bench('cx (base, cond && active, alternating)', () => { flip = !flip; cx(baseWithHover, flip && active); }, 500_000);
bench('cx (three generated blocks)', () => { cx(baseWithHover, active, third); }, 300_000);
bench('cx (external class + two generated blocks)', () => { cx('ext', baseWithHover, active); }, 300_000);
bench('variants (cached selection)', () => { recipe({ tone: 'danger', size: 'lg' }); }, 500_000);

resetStyles();
let unique = 0;
bench('css (unique block)', () => {
	instance.css({ raw: { '--bench-index': String(unique++) } });
}, 20_000);
console.log(`unique stylesheet: ${getCssText().length} bytes`);

// Cold compile and retained registry memory for unique realistic styles.
resetStyles();
gc(true);
const styles = 20_000;
const heapBefore = process.memoryUsage().heapUsed;
const start = performance.now();
for (let i = 0; i < styles; i++) instance.css(realistic(i));
const elapsed = performance.now() - start;
gc(true);
console.log(`css (unique realistic style): ${((elapsed * 1e6) / styles).toFixed(0)} ns/op`);
console.log(`retained heap per unique realistic style (3 classes): ${((process.memoryUsage().heapUsed - heapBefore) / styles).toFixed(0)} B`);

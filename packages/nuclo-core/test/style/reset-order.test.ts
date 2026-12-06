/** @vitest-environment jsdom */
import { expect, it } from 'vitest';
import { createCss, getCssText, resetStyles } from '../../src/style';

it('an instance created before resetStyles() keeps its screen cascade order', () => {
	const { css } = createCss({ screens: { sm: '(min-width: 640px)', md: '(min-width: 768px)' } });
	css({ p: 1 });
	resetStyles();
	css({ md: { p: 2 }, sm: { p: 1 } }); // md used first

	const text = getCssText();
	expect(text.indexOf('640px')).toBeLessThan(text.indexOf('768px'));
	const sheet = (document.getElementById('nuclo-styles') as HTMLStyleElement).sheet!;
	const media = Array.from(sheet.cssRules).filter((rule): rule is CSSMediaRule => rule.type === CSSRule.MEDIA_RULE);
	expect(media.map((rule) => rule.media.mediaText)).toEqual(['(min-width: 640px)', '(min-width: 768px)']);
});

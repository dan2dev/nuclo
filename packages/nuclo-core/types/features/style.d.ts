// Styling global type definitions.
//
// nuclo styling is block-based, theme-aware, typed CSS-in-TS:
//
//   const { css, cx } = createCss({
//     colors: { primary: "#6366f1" },
//     screens: { md: "(min-width: 768px)" },
//   });
//   const button = css({ px: 24, bg: "primary", hover: { bg: "#4f46e5" }, md: { px: 32 } });
//   div(button, "Save");
//
// The themeless defaults (css, cx, variants, keyframes, globalStyle) and createCss
// are registered as globals by the runtime bootstrap, unless the app's bundler
// defines __NUCLO_STYLE__ as false; themed instances come from createCss().
//
// The type definitions live in types/style.d.ts (NOT src/) so they resolve in
// the published package, which ships only dist/ and types/.

import type {
	ClassInput as NucloClassInput,
	CssInstance as NucloCssInstance,
	CSSProperties as NucloCSSProperties,
	FlatStyle as NucloFlatStyle,
	KeyframeFrames as NucloKeyframeFrames,
	KeyframeStop as NucloKeyframeStop,
	Size as NucloSize,
	Style as NucloStyle,
	StyleResult as NucloStyleResult,
	ThemeConfig as NucloThemeConfig,
	VariantDefinitions as NucloVariantDefinitions,
	VariantProps as NucloVariantProps,
	VariantsConfig as NucloVariantsConfig,
	VariantsFn as NucloVariantsFn,
} from "../style";

declare global {
	export type Size = NucloSize;
	export type CSSProperties = NucloCSSProperties;
	export type ThemeConfig = NucloThemeConfig;
	export type FlatStyle<T extends ThemeConfig = ThemeConfig> = NucloFlatStyle<T>;
	export type Style<T extends ThemeConfig = ThemeConfig> = NucloStyle<T>;
	export type StyleResult = NucloStyleResult;
	export type ClassInput = NucloClassInput;
	export type KeyframeStop = NucloKeyframeStop;
	export type KeyframeFrames<T extends ThemeConfig = ThemeConfig> = NucloKeyframeFrames<T>;
	export type VariantDefinitions<T extends ThemeConfig = ThemeConfig> = NucloVariantDefinitions<T>;
	export type VariantProps<V extends VariantDefinitions> = NucloVariantProps<V>;
	export type VariantsConfig<T extends ThemeConfig, V extends VariantDefinitions<T>> = NucloVariantsConfig<T, V>;
	export type VariantsFn<V extends VariantDefinitions> = NucloVariantsFn<V>;

	/**
	 * A themed styling instance: css/cx/variants/keyframes/globalStyle bound to
	 * a theme. Returned by createCss().
	 */
	export type CssInstance<T extends ThemeConfig = ThemeConfig> = NucloCssInstance<T>;

	/**
	 * Create a themed styling instance. Theme tokens (colors, fonts, shadows,
	 * radii) become autocompleted values; `screens` become responsive variant
	 * keys usable inside style objects.
	 */
	function createCss<const T extends ThemeConfig>(theme?: T): CssInstance<T>;

	/** Themeless css() under a readable, stable class name: `css("app-root", { … })` → `.app-root`. */
	function css(name: string, style: Style<object>): StyleResult;
	/**
	 * Themeless css() — full property/variant typing, no tokens or screens.
	 * Declared last so `Parameters<typeof css>[0]` is the style object:
	 * `Parameters` resolves against the final overload.
	 */
	function css(style: Style<object>): StyleResult;
	/** Compose class lists with last-wins conflict resolution. */
	function cx(...inputs: ClassInput[]): StyleResult;
	/** Themeless variants() recipe helper. */
	function variants<const V extends VariantDefinitions<object>>(
		config: VariantsConfig<object, V>,
	): VariantsFn<V>;
	/** Themeless keyframes() helper. */
	function keyframes(frames: KeyframeFrames<object>): string;
	/** Themeless globalStyle() helper. */
	function globalStyle(selector: string, style: FlatStyle<object>): void;
}

export {};

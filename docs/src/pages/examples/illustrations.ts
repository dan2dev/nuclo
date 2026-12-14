import { colors as c } from "../../styles.ts";

// A single path keeps the decorative contour lines out of the DOM tree.
const ribbon = Array.from({ length: 42 }, (_, i) => {
  const t = i / 41;
  const blend = (a: number, b: number) => Math.round(a + (b - a) * t);
  return `M0 ${blend(155, 55)} C${blend(98, 200)} ${blend(210, 25)} ${blend(134, 196)} ${blend(-60, 268)} ${blend(310, 410)} ${blend(85, 150)} S${blend(482, 546)} ${blend(205, -70)} 710 ${blend(48, 130)}`;
}).join("");

export function Wave() {
  return svgSvg(
    { viewBox: "0 0 710 210", preserveAspectRatio: "none", fill: "none", stroke: "currentColor" },
    pathSvg({ d: ribbon, "stroke-width": 1.1, opacity: 0.88 }),
  );
}

// Small static diagrams. Running demos only mount when the reader opens one.
const accent = c.primary;
const edge = c.borderLight;
const ink = c.text;
const dim = c.textMuted;
const face = `color-mix(in srgb, ${c.bgLight}, ${c.bg} 24%)`;
const box = (x: number, y: number, width: number, height: number, rx = 7, fill = face, stroke = edge) =>
  rectSvg({ x, y, width, height, rx, fill, stroke });
const line = (d: string, stroke = ink, width = 2) => pathSvg({ d, stroke, "stroke-width": width });
const dot = (cx: number, cy: number, r: number, fill = accent) => circleSvg({ cx, cy, r, fill });
const bar = (x: number, y: number, w: number, fill = dim) => box(x, y, w, 5, 2.5, fill, "none");
const label = (x: number, y: number, text: string, size = 16, fill = ink) =>
  textSvg({ x, y, "font-size": size, "font-family": "ui-monospace, monospace", "font-weight": 600, "text-anchor": "middle", fill }, text);
const tick = (x: number, y: number) => line(`M${x} ${y}l3 3 6-7`, "#fff", 1.8);

const snippets: Record<string, string> = {
  "tag-builders": 'div("Hello")', components: "Counter()", attributes: "disabled: busy",
  events: "onClick: add", lifecycle: 'on("mount", fn)', "explicit-updates": "count++",
  "dynamic-functions": "() => name", "api-update": "update()", "api-scope": 'scope("cart")',
  "api-when": "when(ready, …)", "api-region": "into(id, …)", "api-force-update": "forceUpdate()",
  css: "css({ … })", cx: "cx(a, b)", "create-css": "createCss(…)",
  "router-app": "/home", "router-loader": "await load()", "router-layers": "router.push()",
  "router-multi": "router.pending", "router-match": "/users/:id", i18n: "en → pt-BR",
};

function drawing(id: string) {
  switch (id) {
    case "counter":
      return [
        box(24, 36, 40, 40, 10), line("M37 56h14"),
        label(110, 69, "42", 36),
        box(156, 36, 40, 40, 10, accent, "#ff814d"), line("M169 56h14M176 49v14", "#fff"),
        pathSvg({ d: "M184 66l5 24 5-8 7 9 4-3-7-9 9-2Z", fill: ink, stroke: c.bg, "stroke-width": 1.5 }),
      ];
    case "todo":
      return [
        box(36, 10, 148, 94, 11),
        ...[25, 49, 73].flatMap((y, i) => [
          box(52, y, 16, 16, 4, i ? c.bgCard : accent, i ? dim : accent),
          i ? null : tick(55, y + 8),
          bar(79, y + 6, [70, 86, 53][i], i ? c.textDim : dim),
        ]),
      ];
    case "search":
      return [
        box(17, 16, 186, 38, 10, c.bgCard, accent),
        circleSvg({ cx: 37, cy: 34, r: 6, stroke: c.textDim, "stroke-width": 2 }),
        line("M42 39l5 5", c.textDim), label(80, 40, "nuclo", 14), line("M104 26v18", accent, 1.5),
        bar(33, 68, 40), bar(79, 68, 33, accent), bar(118, 68, 55),
        bar(33, 86, 24), bar(63, 86, 32, accent), bar(101, 86, 38),
      ];
    case "styling": case "theme-editor":
      return ["#a42b12", "#ff4a17", "#ff914c", "#ffd1a3"].map((color, i) =>
        gSvg({ transform: `rotate(${i * 23 - 36} 96 87)` },
          box(75, 7, 42, 99, 7, c.bgCard, edge),
          box(79, 11, 34, 61, 4, color, "none"), dot(96, 87, 4, dim),
        ));
    case "component-props":
      return [box(18, 19, 80, 32), label(58, 40, "123", 15), box(18, 63, 80, 32), label(58, 84, "() =>", 15, c.primaryInk),
        line("M98 35h12q8 0 8 8v28q0 8-8 8H98M118 57h19m-6-6 6 6-6 6", dim),
        box(148, 30, 54, 54, 10, c.primaryAlpha13, accent), label(175, 62, "</>", 18, c.primaryInk)];
    case "component-children":
      return [box(39, 11, 142, 92, 10), dot(54, 26, 3), bar(64, 24, 47),
        box(52, 40, 116, 22, 5, c.bgCard), bar(62, 49, 64),
        box(52, 69, 116, 22, 5, c.primaryAlpha13, accent), bar(62, 78, 42, accent)];
    case "component-list": case "form-rows": case "api-list":
      return [...[16, 45, 74].flatMap((y, i) => [
        box(i === 1 ? 50 : 32, y, 120, 23, 6, i === 1 ? accent : face),
        label(i === 1 ? 64 : 46, y + 16, "⠿", 13, i === 1 ? "#fff" : dim),
        bar(i === 1 ? 78 : 60, y + 9, [56, 70, 40][i], i === 1 ? "#fff" : c.textDim),
      ]), line("M168 27q42 30 0 60m0-11v11h11", c.primaryInk)];
    case "component-tree": case "router-nested": case "node-graph":
      return [line("M110 34v17M48 66V51h124v15M110 51v15", dim), box(84, 6, 52, 29, 7, accent), label(110, 25, "{ }", 14, "#fff"),
        ...[48, 110, 172].flatMap(x => [box(x - 23, 66, 46, 34), bar(x - 11, 81, 22, c.textDim)])];
    case "form-validation": case "form-wizard":
      return [box(30, 11, 160, 92, 10),
        ...[27, 57].flatMap(y => [box(44, y, 132, 22, 4, c.bgCard), bar(54, y + 9, y === 27 ? 63 : 46), dot(163, y + 11, 8), tick(159, y + 11)]),
        ...(id === "form-wizard" ? [dot(96, 91, 3), dot(110, 91, 3, dim), dot(124, 91, 3, dim)] : [])];
    case "bar-chart": case "sorting": case "live-histogram":
      return (id === "live-histogram" ? [8, 19, 36, 67, 82, 63, 43, 18, 9] : [31, 48, 24, 58, 82, 51, 68, 34, 54])
        .map((h, i) => box(31 + 18 * i, 98 - h, 13, h, 3, i === 4 || id === "bar-chart" ? accent : dim, "none"));
    case "candlestick-chart":
      return [74, 62, 68, 51, 62, 53, 33, 47, 29].flatMap((y, i) => {
        const color = i % 2 ? dim : accent;
        const x = 34 + i * 19;
        return [line(`M${x} ${y - 19}v39`, color), box(x - 5, y - 10, 10, 21, 2, color, "none")];
      });
    case "bar-chart-race":
      return [154, 128, 110, 79, 57].map((w, i) => box(32, 14 + i * 18, w, 12, 3, ["#ff4818", "#ff7037", "#ff965a", dim, dim][i], "none"));
    case "line-chart": case "live-stream": case "brush-zoom": case "stacked-area-chart": case "hover-tooltip":
      return [
        line("M21 33H199M21 59H199M21 85H199", edge, 1),
        pathSvg({ d: "M21 84 52 58 77 68 113 32 146 59 174 35 199 22V95H21Z", fill: c.primaryAlpha13 }),
        line("M21 84 52 58 77 68 113 32 146 59 174 35 199 22", accent, 3),
        ...(id === "hover-tooltip" ? [dot(113, 32, 5), box(127, 6, 45, 26), label(149, 24, "86", 14)] :
          id === "brush-zoom" ? [box(80, 15, 75, 82, 4, c.primaryAlpha08, accent)] :
          id === "line-chart" ? [dot(52, 58, 4), dot(113, 32, 4), dot(146, 59, 4)] :
          [line("M21 68 52 77 77 48 113 71 146 81 174 63 199 56", dim, 3)]),
      ];
    case "color-wheel":
      return Array.from({ length: 24 }, (_, i) => pathSvg({ d: "M110 57V9A48 48 0 0 1 123 11Z", transform: `rotate(${i * 15} 110 57)`, fill: `hsl(${i * 15} 84% 57%)` }));
    case "donut-chart": case "rotary-knob":
      return [circleSvg({ cx: 110, cy: 57, r: 37, stroke: edge, "stroke-width": 14 }),
        line("M110 20A37 37 0 1 1 74 66", accent, 14),
        id === "rotary-knob" ? line("M110 57l19-13", ink, 4) : line("M74 48Q80 29 95 24", "#ffab60", 14)];
    case "circular-text":
      return [..."NUCLO • NUCLO • ".split("").map((ch, i) => gSvg({ transform: `rotate(${i * 22.5} 110 57)` }, label(110, 21, ch, 14, i < 8 ? c.primaryInk : ink)))];
    case "svg-animation": case "spirograph":
      return [dot(110, 57, 12), ...Array.from({ length: id === "spirograph" ? 12 : 3 }, (_, i) =>
        ellipseSvg({ cx: 110, cy: 57, rx: 51, ry: 23, stroke: i % 2 ? dim : accent, "stroke-width": 1.5, transform: `rotate(${i * (id === "spirograph" ? 15 : 60)} 110 57)` })),
        dot(161, 57, 5, ink)];
    case "clock": case "gauge":
      return [id === "clock" ? circleSvg({ cx: 110, cy: 57, r: 43, stroke: dim, "stroke-width": 3, fill: face }) :
        line("M55 70a55 55 0 0 1 110 0", edge, 10),
        id === "clock" ? line("M110 30v27l21 12", ink, 4) : line("M55 70a55 55 0 0 1 76-51", accent, 10),
        line("M110 57l25-21", accent, 3), dot(110, 57, 5)];
    case "radar-chart":
      return [line("M110 7 160 42 141 101H79L60 42Z M110 7V57L79 101M60 42 110 57 160 42M110 57 141 101", dim, 1),
        pathSvg({ d: "M110 17 141 48 139 98 93 81 68 44Z", fill: c.primaryAlpha19, stroke: accent, "stroke-width": 3 })];
    case "treemap": case "page-builder": case "desktop": case "dashboard":
      return [box(31, 10, 158, 94, 9), bar(43, 21, 55), dot(175, 23, 3),
        box(43, 35, 69, 57, 4, c.primaryAlpha19, accent), box(121, 35, 56, 24, 4, c.bgCard), box(121, 67, 56, 25, 4, c.bgCard),
        id === "dashboard" ? line("M51 77 69 56 84 69 103 45", accent, 3) : null,
        id === "desktop" ? box(80, 48, 73, 52, 6, face, dim) : null];
    case "pixel-editor":
      return [pathSvg({ d: "M70 31h10V21h20v10h20V21h20v10h10v20h-10v10h-10v10h-10v10h-10v10H100V81H90V71H80V61H70Z", fill: accent }),
        box(80, 31, 10, 10, 0, "#fff", "none")];
    case "heatmap": case "sequencer":
      return Array.from({ length: 32 }, (_, i) => box(27 + i % 8 * 21, 16 + Math.floor(i / 8) * 21, 18, 18, 3,
        [edge, c.primaryAlpha19, "#c04920", accent, "#ff9555"][id === "sequencer" ? (i % 7 === 0 || i % 11 === 1 ? 3 : 0) : Math.floor(Math.abs(Math.sin(i * 3.71)) * 5)], "none"));
    case "curve-editor": case "drawing-pad":
      return [line("M31 84C83-60 133 180 189 31", accent, 3),
        ...(id === "curve-editor" ? [line("M31 84 53 23M189 31 165 94", dim, 1.5), dot(53, 23, 5, ink), dot(165, 94, 5, ink)] : []),
        dot(31, 84, 5), dot(189, 31, 5)];
    case "icon-toggles":
      return [line("M44 41h45M44 57h45M44 73h45", ink, 5),
        pathSvg({ d: "M151 82C86 38 138 15 151 43C164 15 216 38 151 82Z", fill: accent })];
    case "chat":
      return [box(38, 20, 117, 34, 12), bar(54, 35, 84), box(83, 60, 99, 34, 12, accent), bar(98, 75, 69, "#fff")];
    case "bouncing-balls": case "gooey-blobs": case "force-graph":
      return [id === "force-graph" ? line("M42 72 108 60 81 25 42 72M108 60 160 28 177 79Z", dim) : null,
        dot(42, 72, 12, dim), dot(81, 25, 9), dot(108, 60, id === "gooey-blobs" ? 35 : 20), dot(160, 28, 15, c.textDim), dot(177, 79, 10)];
    case "tic-tac-toe":
      return [line("M94 9v96M126 9v96M62 41h96M62 73h96", dim),
        line("M71 18l14 14m0-14L71 32M103 50l14 14m0-14-14 14M135 82l14 14m0-14-14 14", accent, 4),
        ...[78, 142].map(cx => circleSvg({ cx, cy: 57, r: 9, stroke: ink, "stroke-width": 3 }))];
    case "infinite-scroll":
      return [line("M187 31v52m-8-8 8 8 8-8", accent, 3),
        ...[6, 43, 80].flatMap(y => [box(38, y, 129, 29), dot(54, y + 14, 7, y === 43 ? accent : dim), bar(71, y + 12, 76)])];
    case "kanban": case "data-grid":
      return [box(25, 10, 170, 94, 9), ...[37, 89, 141].flatMap((x, i) => [
        bar(x, 23, 34, i === 0 ? accent : dim),
        ...[37, 57, 77].slice(0, id === "kanban" ? 3 - i : 3).map(y => box(x, y, 42, 15, 3, c.bgCard)),
      ])];
    case "three":
      return [pathSvg({ d: "M110 7 156 32V82L110 107 64 82V32Z", fill: c.primaryAlpha13, stroke: accent, "stroke-width": 2 }),
        line("M64 32 110 57 156 32M110 57v50", accent), line("M64 82 110 57V7M110 57 156 82", c.borderPrimary)];
    case "snake":
      return [line("M38 77h45V37h46v40h30", accent, 16), dot(161, 74, 2.5, "#fff"), dot(184, 35, 7, c.accentSecondary)];
    default:
      return [box(15, 21, 190, 72, 10, c.bgCode), dot(30, 35, 3), dot(41, 35, 3, dim), dot(52, 35, 3, dim),
        label(33, 70, "›", 21, c.primaryInk), label(116, 69, snippets[id] ?? "</>", 15)];
  }
}

export function Thumbnail(id: string) {
  return svgSvg(
    { viewBox: "0 0 220 114", fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" },
    ...drawing(id),
  );
}

import { css, colors } from "../../styles.ts";

// Sweep a family of Nuclo's three-lobed curves. Each strand has a slightly
// different radius and rotation. The two half-lobes are repeated in depth
// order so the ribbon passes alternately over and under itself.
const trace = (u: number, side: number) => {
  const gap = 35 + 59 * u;
  const tip = 174 + 108 * u;
  const twist = (u - 0.5) * 0.52;
  const point = (x: number, y: number) => {
    const a = Math.cos(twist), b = Math.sin(twist);
    return [a * x - b * y, b * x + a * y].map(n => +n.toFixed(1)).join(" ");
  };
  // At the inner ends the tangent is 30° so the next rotated lobe joins smoothly.
  const rise = side * gap * Math.sqrt(3) / 2;
  const start = point(-gap / 2, rise);
  const bend = point(tip * 0.55, rise + side * (tip * 0.55 + gap / 2) / Math.sqrt(3));
  const edge = point(tip, side * tip * 0.38);
  const end = point(tip, 0);
  return { start, bend, edge, end, d: `M${start}C${bend} ${edge} ${end}` };
};

function ribbon(name: string, side: number, shades: string[]) {
  const inner = trace(0, side), outer = trace(1, side);
  // The twisted tips meet along an arc. A straight seam would clip the filaments.
  const steps = Array.from({ length: 13 }, (_, i) => trace(i / 12, side));
  const rim = steps.map(p => p.end).reverse().join("L");
  const root = steps.map(p => p.start).join("L");
  const surface = `${outer.d}L${rim}C${inner.edge} ${inner.bend} ${inner.start}L${root}Z`;
  const strands = Array.from({ length: 37 }, (_, i) => {
    const u = i / 36;
    const alpha = (0.46 + 0.44 * Math.cos(3 * Math.PI * u)).toFixed(2);
    return `<path d="${trace(u, side).d}" stroke-opacity="${i === 0 || i === 36 ? 1 : alpha}"/>`;
  }).join("");
  return `<linearGradient id="${name}-ink" gradientUnits="userSpaceOnUse" x1="-42" y1="0" x2="278" y2="0">
      ${shades.map((c, i) => `<stop offset="${i / (shades.length - 1)}" stop-color="${c}"/>`).join("")}
    </linearGradient>
    <g id="${name}">
      <path d="${surface}" fill="url(#${name}-ink)"/>
      <g stroke="url(#mark-light)" stroke-width="1.2">${strands}</g>
    </g>`;
}

const ticks = Array.from({ length: 120 }, (_, i) => {
  const t = i * Math.PI / 60;
  const at = (r: number) => `${(Math.cos(t) * r).toFixed(1)} ${(Math.sin(t) * r).toFixed(1)}`;
  return `M${at(i % 5 ? 298 : 292)}L${at(302)}`;
}).join("");

const repeat = (id: string) => [0, 120, 240].map(turn =>
  `<use href="#${id}" transform="rotate(${turn})"/>`).join("");

// Constant, locale-independent SVG. Keep the many individual strokes out of
// the update cycle, and share their geometry between the three arms via <use>.
const drawing = `<svg viewBox="-365 -325 730 650" xmlns="http://www.w3.org/2000/svg" fill="none">
  <defs>
    <linearGradient id="mark-light" gradientUnits="userSpaceOnUse" x1="-40" y1="30" x2="280" y2="-25">
      <stop stop-color="#ff5014"/><stop offset=".24" stop-color="#fff0bd"/>
      <stop offset=".53" stop-color="#ff7028"/><stop offset=".82" stop-color="#ffb55d"/><stop offset="1" stop-color="#fff4ba"/>
    </linearGradient>
    ${ribbon("mark-back", 1, ["#ff5b0b", "#ff6716", "#af2600", "#511300", "#290d05", "#7e1d00", "#ff4e0d", "#ff681c", "#ff882f"])}
    ${ribbon("mark-front", -1, ["#ff5b0b", "#ff6716", "#ff8328", "#ff5612", "#f42c00", "#ff3c00", "#ff4e0d", "#ff681c", "#ff882f"])}
    <g id="mark-node">
      <circle r="9" fill="#ff5512" fill-opacity=".13"/>
      <circle r="4" fill="#ff5b16"/><circle r="1.7" fill="#ffedbd"/>
    </g>
  </defs>
  <g stroke="currentColor">
    <circle r="290" opacity=".14"/>
    <circle r="205" opacity=".23" stroke-dasharray="2 6"/>
    <circle r="118" opacity=".14"/>
    <path d="${ticks}" opacity=".26"/>
    <path d="M-362 0H362 M0 -320V320 M-268 -268L268 268 M-268 268L268 -268" opacity=".12" stroke-dasharray="3 6"/>
    <path d="M-8 0H8 M0 -8V8 M-296 0h12 M-290 -6v12 M284 0h12 M290 -6v12 M-6 290h12 M0 284v12 M-6 -290h12 M0 -296v12" opacity=".65"/>
  </g>
  <g data-orbit>
    <use href="#mark-node" x="205" y="-205"/>
    <use href="#mark-node" x="-205" y="205"/>
    <use href="#mark-node" x="145" y="145"/>
  </g>
  <g data-ribbon>${repeat("mark-back")}${repeat("mark-front")}</g>
</svg>`;

const plot = css("nuclo-plot", {
  position: "relative", color: colors.textDim, width: "100%",
  "& > svg": { width: "100%", height: "auto", overflow: "visible" },
  "& [data-ribbon]": { transform: "rotate(-9deg)", transition: "transform .65s cubic-bezier(.22,1,.36,1)" },
  "& [data-orbit]": { transition: "transform .95s cubic-bezier(.22,1,.36,1)" },
  "@media (prefers-reduced-motion: no-preference)": {
    "& [data-ribbon]": { transform: "rotate(var(--turn, -9deg))" },
    "& [data-orbit]": { transform: "rotate(var(--orbit, 0deg))" },
  },
});

export function Mark() {
  return div(plot, {
    "aria-hidden": "true", innerHTML: drawing,
    onPointerMove: (event) => {
      if (event.pointerType !== "mouse") return;
      const el = event.currentTarget;
      const rect = el.getBoundingClientRect();
      const distance = (event.clientX - rect.left) / rect.width - 0.5;
      el.style.setProperty("--turn", `${distance * 34 - 9}deg`);
      el.style.setProperty("--orbit", `${-distance * 90}deg`);
    },
    onPointerLeave: (event) => {
      event.currentTarget.style.removeProperty("--turn");
      event.currentTarget.style.removeProperty("--orbit");
    },
  });
}

// A suggested CSS fix for one finding, read from the problem and the computed styles the detector recorded
// (runner/detect.ts). Suggestions, not certainties: each says why, so a person or an agent can judge it.
// Returns { css, why }: `css` is a rule for the finding's selector.

const px = (v) => (typeof v === "string" && v.endsWith("px") ? parseFloat(v) : NaN);

/** @param {{ issue: string, selector: string, styles?: Record<string, string>, viewport?: number, element?: string }} f */
export function suggestFix(f) {
  const s = f.styles ?? {};
  const sel = f.selector || f.element || "the element";
  const rule = (decls) => `${sel} { ${decls.join(" ")} }`;
  const vw = f.viewport ?? 0;
  const width = px(s.width), minWidth = px(s["min-width"]);
  const parentFlex = (s["parent display"] ?? "").includes("flex");
  const parentGrid = (s["parent display"] ?? "").includes("grid");
  const tag = (f.element ?? "").split(/[.#[]/)[0];

  switch (f.issue) {
    case "sideways-scroll":
      return { css: "html, body { overflow-x: clip; }", why: "Find what sticks out first (its own finding) and fix that; clipping only hides the scroll, as a last resort." };
    case "off-screen":
    case "cut-off": {
      if (["img", "video", "canvas", "svg", "iframe"].includes(tag)) return { css: rule(["max-width: 100%;", "height: auto;"]), why: "Media keeps its natural width unless capped by its container." };
      if (!Number.isNaN(minWidth) && minWidth > vw * 0.6) return { css: rule([`min-width: min(${minWidth}px, 100%);`]), why: `A min-width of ${minWidth}px can't shrink to a ${vw}px screen.` };
      if (!Number.isNaN(width) && vw && width > vw && !s["max-width"]) return { css: rule([`width: min(${width}px, 100%);`]), why: `A fixed width of ${width}px is wider than the ${vw}px screen.` };
      if (s["white-space"] === "nowrap" || s["white-space"] === "pre") return { css: rule(["white-space: normal;", "overflow-wrap: anywhere;"]), why: "Text that may not wrap pushes its box past the edge." };
      if (s["parent flex-wrap"] === undefined && parentFlex && (s["parent flex-direction"] ?? "row").startsWith("row")) return { css: `${parentOf(sel)} { flex-wrap: wrap; }`, why: "A row that may not wrap forces its items past the edge on narrow screens." };
      if (parentGrid && /\d+px/.test(s["parent grid-template-columns"] ?? "")) return { css: `${parentOf(sel)} { grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr)); }`, why: `Fixed grid columns (${s["parent grid-template-columns"]}) don't fit a ${vw}px screen.` };
      if (parentFlex || parentGrid) return { css: rule(["min-width: 0;"]), why: "Flex and grid items won't shrink below their content's width unless min-width is 0." };
      if (s.position === "absolute" || s.position === "fixed") return { css: rule(["max-width: calc(100vw - 2rem);", "inset-inline: 1rem auto;"]), why: "A positioned box is placed from an edge and ignores the screen's width." };
      return { css: rule(["max-width: 100%;", "overflow-wrap: anywhere;"]), why: "Cap the box at its container's width and let long words break." };
    }
    case "spills":
      return { css: rule(["min-width: 0;", "overflow-wrap: anywhere;"]), why: "Long words or a box that won't shrink let the content run out of it." };
    case "overlap":
      if (s.position === "absolute" || s.position === "fixed") return { css: rule(["position: static;"]), why: "A positioned control doesn't move aside for its neighbours; keep it in the flow on small screens (inside a media query if it must float on large ones)." };
      if (s.transform || s.left || s.right || s.top) return { css: rule(["transform: none;", "inset: auto;"]), why: "An offset or transform moves it onto its neighbour without the layout knowing." };
      return { css: `${parentOf(sel)} { flex-wrap: wrap; gap: 0.5rem; }`, why: "Neighbours that can't wrap end up on top of each other when the row gets too narrow." };
    case "wraps":
      return { css: rule(["white-space: nowrap;"]), why: "Short action labels read best on one line; if it then doesn't fit, let the button row wrap or shorten the label." };
    case "narrow-input":
      return { css: rule(["min-width: 8rem;", "flex: 1 1 8rem;"]), why: "A field under about 64px is too narrow to type in; give it a floor and let it take free space." };
    case "small-target":
      return { css: rule(["min-width: 24px;", "min-height: 24px;"]), why: "WCAG 2.2 (2.5.8) asks for touch targets of at least 24 × 24; padding grows the target without growing the icon." };
    case "sticky-cover":
      return { css: `@media (max-height: 500px) { ${rule(["position: static;"])} }`, why: "On short screens a bar that stays put covers too much; let it scroll away there." };
    case "first-screen":
      return { css: rule(["/* reduce the space above: hero min-height 100vh → 100svh, smaller margins */"]), why: "Something above takes too much height on this screen; 100vh counts the browser's bars on phones, 100svh doesn't." };
    default:
      return { css: "", why: "" };
  }
}

/** The parent's selector, when the finding's selector is a child chain. */
function parentOf(sel) {
  const i = sel.lastIndexOf(" > ");
  return i > 0 ? sel.slice(0, i) : `${sel} (its parent)`;
}

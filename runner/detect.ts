// What `aspect audit` looks for on each screen, and how it marks what it finds. These functions run inside
// the page (page.evaluate serialises them), so each one is self-contained: no imports, no outside helpers.

export type Severity = "high" | "medium" | "low";
export type Issue =
  | "sideways-scroll" // the page itself is wider than the screen
  | "off-screen" // an element sticks out past the left or right edge
  | "cut-off" // an element, or its text, is clipped by a box too small for it
  | "overlap" // two controls sit on top of each other
  | "spills" // content is wider than its own box and runs out of it
  | "wraps" // a button's label breaks onto several lines
  | "narrow-input" // a field too narrow to type in
  | "small-target" // a touch target under 24 × 24
  | "sticky-cover" // a fixed or sticky bar takes a large share of a short screen
  | "first-screen"; // a --visible element isn't fully on the first screen
export type Box = { x: number; y: number; w: number; h: number };
/** The computed styles that usually explain a layout problem, on the element and its parent (non-default values only). */
export type Styles = Record<string, string>;
export type Finding = { issue: Issue; severity: Severity; component: string; element: string; label: string; box: Box; detail: string; selector: string; styles: Styles; viewport: number };

/** Find layout problems on the page as it is now (scrolled to the top). */
export function detectInPage(opts: { visible: string[]; touch: boolean }): Finding[] {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const out: Finding[] = [];
  const owners: Element[] = [];
  const INTERACTIVE = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="link"], [role="menuitem"], [role="checkbox"], [role="switch"]';
  const BLOCKS = "h1, h2, h3, h4, h5, h6, p, li, label, th, td, img, svg, video, canvas, pre, table, iframe";
  const LANDMARKS = ["form", "nav", "header", "footer", "section", "table", "dialog", "aside", "fieldset", "figure", "main", "article"];
  const ROLES = ["region", "navigation", "tablist", "toolbar", "group", "search", "dialog", "banner", "contentinfo", "tree", "grid", "menu"];

  const keepClass = (c: string) => c.length < 32 && !/^(svelte|css|sc|jsx|emotion|chakra|ng|_)[-_]/.test(c) && !/[a-z]+_[A-Za-z0-9]{5,}$/.test(c) && !/\d{4,}/.test(c);
  const repeated = (el: Element) => {
    const p = el.parentElement;
    if (!p) return false;
    let n = 0;
    for (const s of p.children) if (s.tagName === el.tagName && s.className === el.className) n++;
    return n > 1;
  };
  const describe = (el: Element) => {
    let s = el.tagName.toLowerCase();
    // Numbered ids (group-0, row-12) belong to one of several alike: leave them out so they group as one component.
    if (el.id && !repeated(el) && !/\d/.test(el.id)) s += `#${el.id}`;
    const cls = [...el.classList].filter(keepClass).slice(0, 2);
    if (cls.length) s += `.${cls.join(".")}`;
    const role = el.getAttribute("role");
    if (role && !cls.length && !el.id) s += `[role=${role}]`;
    return s;
  };
  const anchorOf = (el: Element) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const role = p.getAttribute("role") ?? "";
      const named = (p.id && !repeated(p) && !/\d/.test(p.id)) || p.hasAttribute("data-testid") || p.hasAttribute("data-component");
      if (named || LANDMARKS.includes(p.tagName.toLowerCase()) || ROLES.includes(role)) return p;
    }
    return document.body;
  };
  const component = (el: Element) => {
    const a = anchorOf(el);
    return a === document.body ? describe(el) : `${describe(a)} › ${describe(el)}`;
  };
  const label = (el: Element) => {
    const h = el as HTMLElement & { placeholder?: string; alt?: string };
    const t = el.getAttribute("aria-label") || el.getAttribute("title") || h.alt || (h.innerText ?? "").trim() || h.placeholder || "";
    return t.replace(/\s+/g, " ").slice(0, 48);
  };
  const box = (r: DOMRect): Box => ({ x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) });
  /** Inside a box hidden for everyone but screen readers: 1px and clipped (the usual .sr-only pattern). */
  const srOnly = (el: Element) => {
    for (let p: Element | null = el; p && p !== document.body; p = p.parentElement) {
      const q = p.getBoundingClientRect();
      if (q.width > 2 && q.height > 2) continue;
      const cs = getComputedStyle(p);
      if (cs.overflow !== "visible" || cs.clipPath !== "none" || cs.clip !== "auto") return true;
    }
    return false;
  };
  const shown = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || Number(cs.opacity) === 0 || el.closest('[hidden], [aria-hidden="true"]') || srOnly(el)) return null;
    // Parked above or left of the page until focused (skip links): not on screen.
    if ((r.bottom + scrollY <= 0 || r.right + scrollX <= 0) && ["absolute", "fixed"].includes(cs.position)) return null;
    return r;
  };
  const scroller = (el: Element) => {
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if ((o === "auto" || o === "scroll") && p.scrollWidth > p.clientWidth + 1) return p;
    }
    return null;
  };
  const positioned = (el: Element) => {
    for (let p: Element | null = el; p && p !== document.body; p = p.parentElement) {
      const pos = getComputedStyle(p).position;
      if (pos === "absolute" || pos === "fixed") return true;
    }
    return false;
  };
  /** A selector that finds exactly this element: an id where one is unique, else tags and :nth-of-type up to one. */
  const selectorOf = (el: Element) => {
    if (el === document.documentElement) return "html";
    const parts: string[] = [];
    for (let e: Element | null = el; e && e !== document.documentElement; e = e.parentElement) {
      if (e.id && /^[A-Za-z][\w-]*$/.test(e.id) && document.querySelectorAll(`#${e.id}`).length === 1) { parts.unshift(`#${e.id}`); break; }
      let part = e.tagName.toLowerCase();
      const same = e.parentElement ? [...e.parentElement.children].filter((c) => c.tagName === e!.tagName) : [];
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(e) + 1})`;
      parts.unshift(part);
      if (e === document.body) break;
    }
    return parts.join(" > ");
  };
  const STYLE_PROPS = ["display", "position", "width", "min-width", "max-width", "height", "flex-grow", "flex-shrink", "flex-basis", "white-space", "overflow-x", "overflow-wrap", "text-overflow", "font-size", "box-sizing", "padding-left", "padding-right", "margin-left", "margin-right", "grid-template-columns", "left", "right", "top", "transform"];
  const PARENT_PROPS = ["display", "position", "flex-wrap", "flex-direction", "gap", "grid-template-columns", "overflow-x", "width", "max-width"];
  const DEFAULTS: Record<string, string[]> = { position: ["static"], "min-width": ["auto", "0px"], "max-width": ["none"], "flex-grow": ["0"], "flex-shrink": ["1"], "flex-basis": ["auto"], "white-space": ["normal"], "overflow-x": ["visible"], "overflow-wrap": ["normal"], "text-overflow": ["clip"], "box-sizing": ["content-box"], "grid-template-columns": ["none"], "flex-wrap": ["nowrap"], "flex-direction": ["row"], gap: ["normal", "0px", "normal normal"], left: ["auto"], right: ["auto"], top: ["auto"], transform: ["none"], "padding-left": ["0px"], "padding-right": ["0px"], "margin-left": ["0px"], "margin-right": ["0px"] };
  const stylesOf = (el: Element): Styles => {
    const pick = (e: Element, props: string[], prefix: string, o: Styles) => {
      const cs = getComputedStyle(e);
      for (const k of props) {
        const v = cs.getPropertyValue(k);
        if (v && !(DEFAULTS[k] ?? []).includes(v)) o[prefix + k] = v.length > 80 ? `${v.slice(0, 80)}…` : v;
      }
      return o;
    };
    const o = pick(el, STYLE_PROPS, "", {});
    return el.parentElement && el !== document.documentElement ? pick(el.parentElement, PARENT_PROPS, "parent ", o) : o;
  };
  const add = (el: Element, f: Omit<Finding, "component" | "element" | "label" | "selector" | "styles" | "viewport">) => {
    out.push({ ...f, component: component(el), element: describe(el), label: label(el), selector: selectorOf(el), styles: stylesOf(el), viewport: vw });
    owners.push(el);
  };
  const interactive = new Set(document.querySelectorAll(INTERACTIVE));

  // 1. The page scrolls sideways.
  const sw = document.documentElement.scrollWidth;
  if (sw > vw + 1) {
    out.push({ issue: "sideways-scroll", severity: "high", component: "page", element: "html", label: "", box: { x: 0, y: 0, w: sw, h: vh }, detail: `The page is ${sw}px wide on a ${vw}px screen, so it scrolls sideways.`, selector: "html", styles: {}, viewport: vw });
    owners.push(document.documentElement);
  }

  // 2. Elements past the screen's edge, or clipped by a box that's too small for them. Everything past the
  // edge is put down to the outermost box that is past it too (a column grown too wide pushes all it holds
  // out), so one too-wide container is one finding, not one per paragraph.
  const past = (q: DOMRect) => q.left < -1 || q.right > vw + 1;
  const culprits = new Map<Element, Element[]>();
  for (const el of document.querySelectorAll(`${INTERACTIVE}, ${BLOCKS}`)) {
    const r = shown(el);
    if (!r) continue;
    const isControl = interactive.has(el);
    const sc = scroller(el);
    const fullyOff = r.right <= 0 || r.left >= vw;
    if (!sc && past(r) && !(fullyOff && positioned(el))) {
      let top: Element = el;
      for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        if (!past(p.getBoundingClientRect())) break;
        top = p;
      }
      culprits.set(top, [...(culprits.get(top) ?? []), el]);
      continue;
    }
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX === "visible") continue;
      if (cs.overflowX === "auto" || cs.overflowX === "scroll") break; // a deliberate scroller
      const pr = p.getBoundingClientRect();
      if (pr.width <= 2 || pr.height <= 2) break; // a visually hidden wrapper
      const hidden = Math.max(0, pr.left - r.left) + Math.max(0, r.right - pr.right);
      if (hidden > 2) add(el, { issue: "cut-off", severity: isControl ? "high" : "medium", box: box(r), detail: `${Math.round(hidden)}px of it is cut off by ${describe(p)}.` });
      break;
    }
  }

  for (const [top, els] of culprits) {
    const r = top.getBoundingClientRect();
    const controls = els.filter((e) => interactive.has(e));
    const severity = controls.length ? "high" : "medium";
    const where = `Spans ${Math.round(r.left)}–${Math.round(r.right)}px on a ${vw}px screen`;
    if (els.length === 1 && els[0] === top) { add(top, { issue: "off-screen", severity, box: box(r), detail: `${where}.` }); continue; }
    const named = [...new Set((controls.length ? controls : els).map(label).filter(Boolean))].slice(0, 4);
    add(top, {
      issue: "off-screen", severity, box: box(r),
      detail: `${where}, taking ${els.length} thing${els.length === 1 ? "" : "s"} inside past the edge${controls.length ? ` (${controls.length} of them controls)` : ""}${named.length ? `: ${named.map((n) => `“${n}”`).join(", ")}` : ""}.`,
    });
    if (named.length) out[out.length - 1].label = named.join(", ");
  }

  // 3. Text wider than its own box: spilling out, or clipped without an ellipsis.
  for (const el of document.querySelectorAll('button, a.btn, a.button, [role="button"], [role="tab"], label, th, td, h1, h2, h3, h4, h5, h6')) {
    const r = shown(el);
    if (!r) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "inline" || cs.textOverflow === "ellipsis") continue;
    const h = el as HTMLElement;
    const extra = h.scrollWidth - h.clientWidth;
    if (h.clientWidth === 0 || extra <= 1) continue;
    if (cs.overflowX === "visible") add(el, { issue: "spills", severity: "medium", box: box(r), detail: `Its content is ${h.scrollWidth}px wide in a ${h.clientWidth}px box, so it runs out.` });
    else if (cs.overflowX !== "auto" && cs.overflowX !== "scroll") add(el, { issue: "cut-off", severity: "medium", box: box(r), detail: `${extra}px of its text is cut off (no ellipsis).` });
  }

  // 4. Controls on top of each other.
  const controls = [...interactive].map((el) => ({ el, r: shown(el) })).filter((x): x is { el: Element; r: DOMRect } => !!x.r && x.r.right > 0 && x.r.left < vw).slice(0, 600);
  for (let i = 0; i < controls.length; i++) {
    for (let j = i + 1; j < controls.length; j++) {
      const a = controls[i], b = controls[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const hgt = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (w <= 0 || hgt <= 0) continue;
      const area = w * hgt;
      if (area > 24 && area > 0.25 * Math.min(a.r.width * a.r.height, b.r.width * b.r.height)) {
        add(a.el, { issue: "overlap", severity: "high", box: box(a.r), detail: `Overlaps ${describe(b.el)}${label(b.el) ? ` “${label(b.el)}”` : ""}.` });
      }
    }
  }

  /** How many lines an element's visible text takes. Only text counts (not icons), text hidden for screen
   * readers (a 1px clipped box) is skipped, and a new line is text that starts below the last line's
   * bottom, so a smaller badge or an icon beside the label on the same line isn't a wrap. */
  const textLines = (el: Element) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const rects: DOMRect[] = [];
    const range = document.createRange();
    while (walk.nextNode()) {
      const t = walk.currentNode as Text;
      if (!t.data.trim()) continue;
      const host = t.parentElement!;
      const hr = host.getBoundingClientRect();
      if (hr.width <= 2 || hr.height <= 2) continue;
      range.selectNodeContents(t);
      for (const q of range.getClientRects()) if (q.width > 1 && q.height > 4) rects.push(q);
    }
    rects.sort((a, b) => a.top - b.top);
    let lines = 0, bottom = -Infinity;
    for (const q of rects) {
      if (q.top >= bottom - 2) { lines++; bottom = q.bottom; } else bottom = Math.max(bottom, q.bottom);
    }
    return lines;
  };

  // 5. Button labels that break onto several lines, and fields too narrow to use.
  for (const el of interactive) {
    const r = shown(el);
    if (!r) continue;
    const tag = el.tagName.toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") {
      const type = (el as HTMLInputElement).type;
      if (!["checkbox", "radio", "range", "color", "file", "submit", "button", "image", "reset"].includes(type) && r.width < 64)
        add(el, { issue: "narrow-input", severity: "medium", box: box(r), detail: `Only ${Math.round(r.width)}px wide.` });
      continue;
    }
    const text = (el as HTMLElement).innerText?.trim() ?? "";
    if (!text || text.length > 32 || getComputedStyle(el).display === "inline") continue;
    const lines = textLines(el);
    if (lines > 1) add(el, { issue: "wraps", severity: "low", box: box(r), detail: `Its label “${text.replace(/\s+/g, " ")}” breaks onto ${lines} lines.` });
  }

  // 6. Touch targets under 24 × 24 (WCAG 2.2, 2.5.8), on touch screens. Links inside running text are exempt.
  if (opts.touch) {
    for (const el of interactive) {
      const r = shown(el);
      if (!r || (r.width >= 24 && r.height >= 24)) continue;
      if (el.tagName === "A" && getComputedStyle(el).display === "inline") continue;
      add(el, { issue: "small-target", severity: "low", box: box(r), detail: `${Math.round(r.width)} × ${Math.round(r.height)}px; touch targets need at least 24 × 24.` });
    }
  }

  // 7. Fixed or sticky bars that take a large share of a short screen.
  const all = document.body.getElementsByTagName("*");
  for (let i = 0; i < all.length && i < 5000; i++) {
    const el = all[i];
    const pos = getComputedStyle(el).position;
    if (pos !== "fixed" && pos !== "sticky") continue;
    const r = shown(el);
    if (!r || r.width < vw * 0.5) continue;
    const share = Math.min(r.height, vh) / vh;
    if (share > 0.35) add(el, { issue: "sticky-cover", severity: "high", box: box(r), detail: `It stays on screen and covers ${Math.round(share * 100)}% of the ${vh}px-tall page area.` });
  }

  // 8. Elements that must be fully on the first screen.
  for (const sel of opts.visible) {
    const el = document.querySelector(sel);
    const r = el && shown(el);
    if (!el || !r) {
      out.push({ issue: "first-screen", severity: "high", component: sel, element: sel, label: sel, box: { x: 0, y: 0, w: 0, h: 0 }, detail: `${sel} isn't on the page, or isn't visible.`, selector: sel, styles: {}, viewport: vw });
      owners.push(document.documentElement);
    } else if (r.top < 0 || r.bottom > vh - 8 || r.left < 0 || r.right > vw) {
      add(el, { issue: "first-screen", severity: "high", box: box(r), detail: `It ends at ${Math.round(r.bottom)}px, but the first screen is ${vh}px tall (8px margin).` });
    }
  }

  // A child of something already flagged for the same problem adds nothing.
  return out.filter((f, i) => !out.some((g, j) => j !== i && g.issue === f.issue && owners[j] !== owners[i] && owners[j].contains(owners[i]))).slice(0, 300);
}

/** Draw each finding on the page: an outline in its severity's colour and its number. */
export function annotateInPage(findings: { severity: string; box: { x: number; y: number; w: number; h: number }; issue: string }[]) {
  const layer = document.createElement("div");
  layer.setAttribute("data-aspect-overlay", "");
  layer.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;direction:ltr";
  const colour: Record<string, string> = { high: "#e5484d", medium: "#f59e0b", low: "#3b82f6" };
  findings.forEach((f, i) => {
    if (f.issue === "sideways-scroll" || !f.box.w) return;
    const c = colour[f.severity] ?? "#e5484d";
    const o = document.createElement("div");
    o.style.cssText = `position:absolute;left:${f.box.x - 2}px;top:${f.box.y - 2}px;width:${f.box.w + 4}px;height:${f.box.h + 4}px;outline:2px solid ${c};background:${c}1f;border-radius:3px`;
    const tag = document.createElement("span");
    tag.textContent = String(i + 1);
    // Keep the number on the page even when the box starts past its left edge.
    tag.style.cssText = `position:absolute;left:${Math.max(0, -f.box.x) - 2}px;top:${f.box.y < 18 ? 2 : -18}px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:${c};color:#fff;font:600 11px/16px system-ui,sans-serif;text-align:center`;
    o.appendChild(tag);
    layer.appendChild(o);
  });
  document.body.appendChild(layer);
}

/** Stress variants: change the page before detecting, the way real users and real content do. */
export function applyVariantInPage(variant: string) {
  if (variant === "rtl") {
    document.documentElement.dir = "rtl";
    return;
  }
  if (variant === "long-text") {
    // Translations run 30–40% longer than English: lengthen every short text the same way.
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walk.nextNode()) nodes.push(walk.currentNode as Text);
    for (const n of nodes) {
      const t = n.data.trim();
      const tag = n.parentElement?.tagName ?? "";
      if (t.length < 2 || t.length > 80 || tag === "SCRIPT" || tag === "STYLE") continue;
      n.data = `${n.data.replace(/\s+$/, "")} ${t.slice(0, Math.max(3, Math.ceil(t.length * 0.4)))}`;
    }
    return;
  }
  if (variant === "big-text") {
    // Larger text settings (iOS Dynamic Type, Android font scale): every text 1.5 times its size.
    const els = [...document.body.querySelectorAll<HTMLElement>("*")];
    const sizes = els.map((el) => parseFloat(getComputedStyle(el).fontSize));
    els.forEach((el, i) => sizes[i] && el.style.setProperty("font-size", `${sizes[i] * 1.5}px`, "important"));
  }
}

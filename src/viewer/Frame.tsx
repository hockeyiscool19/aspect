import type { Bar, Geometry } from "../matrix";
import { browserById } from "../matrix";

// One device drawn at its real CSS size and scaled down: its status or menu bar, the browser's own
// bars (generic drawings, no logos; only their heights matter) and the page running live in an iframe
// sized to exactly the area that's left.

// Phone and tablet browsers float their scrollbar over the page; a desktop iframe draws a classic one
// that would steal width. Widen mobile iframes by it and clip it off.
const SCROLLBAR = (() => {
  if (typeof document === "undefined") return 0;
  const d = document.createElement("div");
  d.style.cssText = "position:absolute;top:-999px;width:100px;height:100px;overflow:scroll";
  document.body.appendChild(d);
  const w = d.offsetWidth - d.clientWidth;
  d.remove();
  return w;
})();

function BarView({ bar, g, host }: { bar: Bar; g: Geometry; host: string }) {
  const mobile = g.device.kind !== "computer";
  const style = { height: bar.height };
  switch (bar.kind) {
    case "status":
      return (
        <div className="fr-status" style={style}>
          {bar.height > 20 ? <span>9:41</span> : <span />}
          <i aria-hidden><b /><b /><b /></i>
        </div>
      );
    case "menubar":
      return <div className="fr-menubar" style={style}><i aria-hidden><b /><b /><b /><b /></i><span>9:41</span></div>;
    case "tabs":
      return <div className="fr-tabs" style={style}><div className="fr-tab"><span>{host}</span></div></div>;
    case "url":
      return (
        <div className={`fr-bar${mobile ? "" : " is-desktop"}`} style={style}>
          {mobile ? null : <i className="fr-nav" aria-hidden><b /><b /><b /></i>}
          <div className="fr-url">{host}</div>
        </div>
      );
    case "toolbar": {
      const safariBottom = g.browser === "safari" && g.device.platform === "ios";
      return (
        <div className="fr-bar is-bottom" style={{ ...style, alignItems: "flex-start", paddingTop: Math.min(8, bar.height / 6) }}>
          {safariBottom
            ? <div className="fr-row" aria-hidden><span /><div className="fr-url">{host}</div><span /></div>
            : <div className="fr-row is-icons" aria-hidden><span /><span /><span /><span /><span /></div>}
        </div>
      );
    }
    case "home":
      return <div className="fr-homebar" style={style}><span /></div>;
    case "taskbar":
      return <div className="fr-taskbar" style={style}><i aria-hidden><b /><b /><b /><b /><b /></i></div>;
  }
}

/** The drawn device's corner radius, bezel and full size at scale 1. */
export function frameBox(g: Geometry) {
  const d = g.device;
  const mobile = d.kind !== "computer";
  const radius = d.kind === "phone" ? (d.homeIndicator ? 48 : 0) : d.kind === "tablet" ? 24 : 8;
  const bezel = mobile ? (d.kind === "phone" ? 10 : 14) : 1;
  return { radius, bezel, width: g.screen.width + bezel * 2, height: g.screen.height + bezel * 2 };
}

/** `shot`: draw a server screenshot of the first screen instead of the live page (for pages that refuse to be framed). */
export function Frame({ g, src, scale, shot }: { g: Geometry; src: string; scale: number; shot?: string }) {
  const { device: d, screen, page } = g;
  const mobile = d.kind !== "computer";
  const host = src.replace(/^https?:\/\//, "").replace(/[/#?].*$/, "");
  const { radius, bezel, width: W, height: H } = frameBox(g);
  // Bars that sit on top of the page rather than taking space from it (the home indicator in Safari) are part of `bottom` anyway.
  return (
    <div className={`fr ${mobile ? "is-device" : "is-window"}`} style={{ width: W * scale, height: H * scale, borderRadius: (radius + bezel) * scale }}>
      <div className="fr-inner" style={{ width: screen.width, height: screen.height, borderRadius: radius, transform: `scale(${scale})`, left: bezel * scale, top: bezel * scale }}>
        {g.top.map((b, i) => <BarView key={`t${i}`} bar={b} g={g} host={host} />)}
        <div className="fr-page" style={{ width: page.width, height: page.height }}>
          {shot ? (
            <img className="fr-shot" src={shot} alt={`First screen of ${host} on ${d.name}, ${browserById(g.browser).name}, ${g.orientation}`} loading="lazy" width={page.width} />
          ) : (
            <iframe
              title={`${d.name}, ${browserById(g.browser).name}, ${g.orientation}: ${host}`}
              src={src}
              loading="lazy"
              style={{ width: page.width + (mobile ? SCROLLBAR : 0), height: page.height }}
            />
          )}
        </div>
        {g.bottom.map((b, i) => <BarView key={`b${i}`} bar={b} g={g} host={host} />)}
      </div>
    </div>
  );
}

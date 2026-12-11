// Every screen aspect covers, in CSS px (portrait for phones and tablets).
// `pages` holds page areas known from a source better than our bar estimates: a Playwright device
// profile, or a measurement from a real phone. Anything not listed is worked out in geometry.ts.

export type Kind = "phone" | "tablet" | "computer";
export type Platform = "ios" | "ipados" | "android" | "macos" | "windows";

export type Device = {
  id: string;
  name: string;
  kind: Kind;
  platform: Platform;
  width: number;
  height: number;
  /** iPhone/iPad status bar, or the macOS menu bar (37 on notched MacBooks). Android uses 24. */
  statusBar?: number;
  /** Has a home indicator instead of a home button (iPhone X and later, newer iPads). */
  homeIndicator?: boolean;
  /** Known page heights (portrait) by browser, with where each came from. */
  pages?: Partial<Record<"safari" | "chrome", { height: number; source: string }>>;
};

const pw = "Playwright device profile";

export const DEVICES: Device[] = [
  // iPhones: Safari heights are Playwright's profiles; Chrome was measured on a real 390 × 844 iPhone.
  { id: "iphone-se", name: "iPhone SE", kind: "phone", platform: "ios", width: 375, height: 667, statusBar: 20, pages: { safari: { height: 548, source: "estimate from SE bar heights" } } },
  { id: "iphone-13-mini", name: "iPhone 13 mini", kind: "phone", platform: "ios", width: 375, height: 812, statusBar: 50, homeIndicator: true, pages: { safari: { height: 629, source: pw } } },
  { id: "iphone-14", name: "iPhone 14, 16e, 17e", kind: "phone", platform: "ios", width: 390, height: 844, statusBar: 47, homeIndicator: true, pages: { safari: { height: 664, source: pw }, chrome: { height: 652, source: "measured on a real iPhone" } } },
  { id: "iphone-16", name: "iPhone 15, 16", kind: "phone", platform: "ios", width: 393, height: 852, statusBar: 54, homeIndicator: true, pages: { safari: { height: 659, source: pw } } },
  { id: "iphone-17", name: "iPhone 16 Pro, 17, 17 Pro", kind: "phone", platform: "ios", width: 402, height: 874, statusBar: 62, homeIndicator: true, pages: { safari: { height: 681, source: pw } } },
  { id: "iphone-air", name: "iPhone Air", kind: "phone", platform: "ios", width: 420, height: 912, statusBar: 62, homeIndicator: true, pages: { safari: { height: 719, source: pw } } },
  { id: "iphone-16-plus", name: "iPhone 15, 16 Plus", kind: "phone", platform: "ios", width: 430, height: 932, statusBar: 54, homeIndicator: true, pages: { safari: { height: 739, source: pw } } },
  { id: "iphone-17-pro-max", name: "iPhone 16, 17 Pro Max", kind: "phone", platform: "ios", width: 440, height: 956, statusBar: 62, homeIndicator: true, pages: { safari: { height: 763, source: pw } } },

  // Android phones: Chrome heights are Playwright's profiles where it has a screen size.
  { id: "pixel-10", name: "Pixel 9, 10", kind: "phone", platform: "android", width: 360, height: 808, statusBar: 24, pages: { chrome: { height: 732, source: pw } } },
  { id: "pixel-8a", name: "Pixel 7, 8, 8a", kind: "phone", platform: "android", width: 412, height: 915, statusBar: 24, pages: { chrome: { height: 839, source: pw } } },
  { id: "pixel-10-pro", name: "Pixel 9, 10 Pro", kind: "phone", platform: "android", width: 427, height: 952, statusBar: 24, pages: { chrome: { height: 876, source: pw } } },
  { id: "pixel-10-pro-xl", name: "Pixel 9, 10 Pro XL", kind: "phone", platform: "android", width: 448, height: 997, statusBar: 24, pages: { chrome: { height: 921, source: pw } } },
  { id: "galaxy-s25", name: "Galaxy S24, S25", kind: "phone", platform: "android", width: 360, height: 780, statusBar: 24 },
  { id: "galaxy-s25-ultra", name: "Galaxy S24, S25 Ultra", kind: "phone", platform: "android", width: 384, height: 824, statusBar: 24 },
  { id: "galaxy-z-flip-7", name: "Galaxy Z Flip 6, 7", kind: "phone", platform: "android", width: 360, height: 840, statusBar: 24, pages: { chrome: { height: 764, source: pw } } },

  // Tablets.
  { id: "ipad-mini", name: "iPad mini", kind: "tablet", platform: "ipados", width: 744, height: 1133, statusBar: 24, homeIndicator: true },
  { id: "ipad-11", name: "iPad, iPad Air 11″", kind: "tablet", platform: "ipados", width: 820, height: 1180, statusBar: 24, homeIndicator: true },
  { id: "ipad-pro-11", name: "iPad Pro 11″", kind: "tablet", platform: "ipados", width: 834, height: 1210, statusBar: 24, homeIndicator: true },
  { id: "ipad-air-13", name: "iPad Air 13″", kind: "tablet", platform: "ipados", width: 1024, height: 1366, statusBar: 24, homeIndicator: true },
  { id: "ipad-pro-13", name: "iPad Pro 13″", kind: "tablet", platform: "ipados", width: 1032, height: 1376, statusBar: 24, homeIndicator: true },
  { id: "galaxy-tab-s9", name: "Galaxy Tab S9", kind: "tablet", platform: "android", width: 640, height: 1024, statusBar: 24 },
  { id: "galaxy-z-fold-7", name: "Galaxy Z Fold 7 (open)", kind: "tablet", platform: "android", width: 984, height: 1092, statusBar: 24, pages: { chrome: { height: 1016, source: pw } } },

  // Laptops and desktops: the screen in CSS px at the default scaling, browser window maximized.
  { id: "macbook-air-13", name: "MacBook Air 13″", kind: "computer", platform: "macos", width: 1470, height: 956, statusBar: 37 },
  { id: "macbook-pro-14", name: "MacBook Pro 14″", kind: "computer", platform: "macos", width: 1512, height: 982, statusBar: 37 },
  { id: "macbook-pro-16", name: "MacBook Pro 16″", kind: "computer", platform: "macos", width: 1728, height: 1117, statusBar: 37 },
  { id: "imac-24", name: "iMac 24″", kind: "computer", platform: "macos", width: 2048, height: 1152, statusBar: 25 },
  { id: "windows-1366", name: "Windows laptop 1366 × 768", kind: "computer", platform: "windows", width: 1366, height: 768 },
  { id: "windows-1536", name: "Windows laptop 1536 × 864 (1080p at 125%)", kind: "computer", platform: "windows", width: 1536, height: 864 },
  { id: "windows-1920", name: "Desktop 1920 × 1080", kind: "computer", platform: "windows", width: 1920, height: 1080 },
  { id: "windows-2560", name: "Desktop 2560 × 1440", kind: "computer", platform: "windows", width: 2560, height: 1440 },
];

export const KINDS: { kind: Kind; label: string }[] = [
  { kind: "phone", label: "Phones" },
  { kind: "tablet", label: "Tablets" },
  { kind: "computer", label: "Laptops and desktops" },
];

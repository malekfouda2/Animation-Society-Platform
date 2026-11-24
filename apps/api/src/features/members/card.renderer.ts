import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import QRCode from "qrcode";

/**
 * The bilingual PDF membership card, drawn from the Society's "Special Member" business card and
 * visual identity guideline. A headless browser does the layout because Arabic must be shaped
 * correctly. Member text is escaped, and the page can load nothing from outside.
 */
export interface CardData {
  name: { ar: string; en: string };
  plan: { ar: string; en: string };
  memberNumber: string;
  startsOn: string;
  endsOn: string;
  verifyUrl: string;
  photo: Buffer | null;
  /** Development memberships carry a visible SAMPLE stamp. */
  sample: boolean;
}

const ASSETS = join(dirname(fileURLToPath(import.meta.url)), "../../../assets/card");
// RNS Sanz stays out of the public repository (see README); production must place it here.
const RNS_DIR = join(ASSETS, "../../../web/public/fonts/rns-sanz");

const dataUri = (path: string, type: string) => `data:${type};base64,${readFileSync(path).toString("base64")}`;

function fontFaces(): { css: string; hasEnglishFont: boolean } {
  const rns = [[800, "RNSSanz-ExtraBold.otf"], [700, "RNSSanz-Bold.otf"], [500, "RNSSanz-Medium.otf"]] as const;
  const hasEnglishFont = rns.every(([, f]) => existsSync(join(RNS_DIR, f)));
  // Cairo draws « » reversed in right-to-left text, so with RNS Sanz present those marks come from it.
  const range = hasEnglishFont ? ";unicode-range:U+0-AA,U+AC-BA,U+BC-10FFFF" : "";
  const cairo = ([[900, "Cairo-Black.ttf"], [600, "Cairo-SemiBold.ttf"]] as const)
    .map(([w, f]) => `@font-face{font-family:Cairo;font-weight:${String(w)};src:url("${dataUri(join(ASSETS, f), "font/ttf")}")${range}}`)
    .join("");
  const english = hasEnglishFont ? rns.map(([w, f]) => `@font-face{font-family:RNS;font-weight:${String(w)};src:url("${dataUri(join(RNS_DIR, f), "font/otf")}")}`).join("") : "";
  return { css: cairo + english, hasEnglishFont };
}

let cached: { fonts: string; logo: string } | undefined;
function assets() {
  cached ??= { fonts: fontFaces().css, logo: readFileSync(join(ASSETS, "logo.svg"), "utf8").replace(/<\?xml[^>]*>/, "") };
  return cached;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** 2026-12-31 -> 31 Dec 2026, in Latin digits so it reads the same on both language halves. */
export function cardDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

const CSS = `
@page{size:85.6mm 54mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:85.6mm;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.card{position:relative;width:85.6mm;height:54mm;overflow:hidden;background:#fff;break-after:page;color:#1B2849}
.card:last-child{break-after:auto}
.art{position:absolute;inset:0;width:100%;height:100%}
.ar{font-family:Cairo,RNS;direction:rtl}.en{font-family:RNS,Cairo;direction:ltr}
.role{position:absolute;top:3.2mm;right:4.6mm;text-align:right;color:#fff}
.role .ar{display:block;font-weight:900;font-size:9.5pt;line-height:1.2}
.role .en{display:block;font-weight:700;font-size:6.2pt;letter-spacing:.03em;line-height:1.25}
.photo{position:absolute;left:4.6mm;top:11.6mm;width:21mm;height:26.25mm;border:.7mm solid #fff;border-radius:1.4mm;overflow:hidden;background:#E8EEF0;box-shadow:0 0 0 .18mm rgba(27,40,73,.22)}
.photo svg,.photo img{display:block;width:100%;height:100%;object-fit:cover}
.names{position:absolute;left:29mm;right:4.6mm;top:25.4mm;text-align:right}
.names .ar{display:block;font-weight:900;font-size:13.5pt;line-height:1.16;white-space:nowrap}
.names .en{display:block;font-weight:800;font-size:8.4pt;line-height:1.2;white-space:nowrap}
.facts{position:absolute;left:29mm;right:4.6mm;bottom:3.1mm;display:grid;grid-template-columns:minmax(0,1.32fr) minmax(0,1fr) minmax(0,1fr);column-gap:1.6mm;border-top:.2mm solid #89C16D;padding-top:1.1mm}
.k{display:flex;justify-content:space-between;gap:1mm;font-size:4.9pt;color:#42506B;line-height:1.25;white-space:nowrap}
.k .ar{font-weight:600}.k .en{font-weight:500}
.v{font-family:RNS,Cairo;direction:ltr;font-weight:700;font-size:6.3pt;line-height:1.25;text-align:left;font-variant-numeric:tabular-nums;white-space:nowrap}
.sample{position:absolute;left:2.6mm;top:2.5mm;background:#fff;color:#C8282B;border:.2mm solid #E44345;border-radius:.8mm;padding:.25mm 1.1mm;font-size:4.9pt;line-height:1.3;display:flex;gap:1mm;font-family:RNS,Cairo;font-weight:700;z-index:3}
.sample .ar{font-family:Cairo,RNS;font-weight:900}
.disc{position:absolute;right:-5mm;top:-3mm;width:60mm;height:60mm;border-radius:50%;background:#fff}
.logo{position:absolute;right:11mm;top:10.4mm;width:33.2mm;height:33.2mm}
.logo svg{display:block;width:100%;height:100%}
.qr{position:absolute;left:3.8mm;top:6.4mm;width:25.4mm;height:25.4mm;background:#fff;border-radius:1.2mm;padding:2.5mm}
.qr svg{display:block;width:100%;height:100%}
.scan{position:absolute;left:3.8mm;top:33.2mm;width:25.4mm;color:#fff;text-align:center}
.scan .ar{display:block;font-weight:900;font-size:7pt;line-height:1.3}
.scan .en{display:block;font-weight:700;font-size:5.6pt;line-height:1.3}`;

const GRADIENTS = `<defs>
<linearGradient id="navy" x1="1" y1="1" x2=".15" y2="0"><stop offset="0" stop-color="#1B2849"/><stop offset="1" stop-color="#3B568F"/></linearGradient>
<linearGradient id="sweep" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#89C16D"/><stop offset="1" stop-color="#ECD85D"/></linearGradient>
</defs>`;
const DOTS = [0, 1, 2].flatMap((c) => [0, 1].map((r) => `<circle cx="${String(404 + c * 40)}" cy="${String(150 + r * 36)}" r="7" fill="url(#sweep)"/>`)).join("");
const FRONT = `<svg class="art" viewBox="0 0 856 540" preserveAspectRatio="none" aria-hidden="true">${GRADIENTS}
<rect width="856" height="240" fill="url(#navy)"/>
<path d="M0 0H288C276 72 306 112 330 168C342 198 352 222 366 240H172C128 178 78 130 0 118Z" fill="url(#sweep)"/>
<path d="M0 118C78 130 128 178 172 240H0Z" fill="#2C4176"/>
<path d="M600 240C670 200 760 182 856 196V240Z" fill="url(#sweep)"/>
<path d="M690 240C730 214 796 204 856 214V240Z" fill="#3B568F"/>${DOTS}</svg>`;
const BACK = `<svg class="art" viewBox="0 0 856 540" preserveAspectRatio="none" aria-hidden="true">${GRADIENTS}
<rect width="856" height="540" fill="url(#navy)"/>
<path d="M300 540C352 420 300 330 346 214C378 132 440 62 520 0H620C520 90 450 170 424 262C396 362 440 450 408 540Z" fill="url(#sweep)"/></svg>`;
const NO_PHOTO = `<svg viewBox="0 0 200 250" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="250" fill="#E8EEF0"/><circle cx="100" cy="92" r="46" fill="#9AA8B8"/><path d="M18 250c4-62 40-96 82-96s78 34 82 96z" fill="#9AA8B8"/></svg>`;
const STAMP = `<span class="sample"><span class="ar">عينة</span><span class="en">SAMPLE</span></span>`;

const fact = (ar: string, en: string, v: string) => `<div><div class="k"><span class="en">${en}</span><span class="ar">${ar}</span></div><div class="v">${escapeHtml(v)}</div></div>`;

export async function cardHtml(d: CardData): Promise<string> {
  const { fonts, logo } = assets();
  const qr = await QRCode.toString(d.verifyUrl, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#1B2849", light: "#FFFFFF" } });
  const photo = d.photo ? `<img alt="" src="data:image/webp;base64,${d.photo.toString("base64")}">` : NO_PHOTO;
  const stamp = d.sample ? STAMP : "";
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">
<style>${fonts}${CSS}</style></head><body>
<section class="card">${FRONT}${stamp}
<div class="role"><span class="ar">${escapeHtml(d.plan.ar)}</span><span class="en">${escapeHtml(d.plan.en)}</span></div>
<div class="photo">${photo}</div>
<div class="names"><span class="ar">${escapeHtml(d.name.ar)}</span><span class="en">${escapeHtml(d.name.en)}</span></div>
<div class="facts">${fact("رقم العضوية", "Member No.", d.memberNumber)}${fact("من", "From", cardDate(d.startsOn))}${fact("حتى", "Until", cardDate(d.endsOn))}</div>
</section>
<section class="card">${BACK}${stamp}<div class="disc"></div><div class="logo">${logo}</div>
<div class="qr">${qr}</div>
<div class="scan"><span class="ar">امسح للتحقق</span><span class="en">Scan to verify</span></div>
</section></body></html>`;
}

/** Shrinks a long name to a readable floor, then lets it wrap. Run by the renderer, not the page. */
const FIT_NAMES = `(async () => {
  await document.fonts.ready;
  for (const box of document.querySelectorAll(".names span")) {
    const floor = box.classList.contains("ar") ? 12 : 8.5;
    const max = box.parentElement.clientWidth;
    let size = parseFloat(getComputedStyle(box).fontSize);
    box.style.width = "max-content";
    while (box.getBoundingClientRect().width > max && size > floor) { size -= 0.25; box.style.fontSize = size + "px"; }
    const tooWide = box.getBoundingClientRect().width > max;
    box.style.width = "";
    if (tooWide) { box.style.whiteSpace = "normal"; box.style.lineHeight = "1.12"; }
  }
})()`;

/** `chromePath` unset: the machine's installed Chrome. Two renders at most run at once. */
export function createCardRenderer({ chromePath }: { chromePath?: string | undefined } = {}) {
  let running = 0;
  const waiting: (() => void)[] = [];
  const acquire = () => (running < 2 ? (running++, Promise.resolve()) : new Promise<void>((r) => { waiting.push(r); }));
  const release = () => { const next = waiting.shift(); if (next) next(); else running--; };

  return async function renderCard(data: CardData): Promise<Buffer> {
    const html = await cardHtml(data);
    await acquire();
    try {
      const browser = await chromium.launch({ headless: true, ...(chromePath ? { executablePath: chromePath } : { channel: "chrome" }) });
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(20_000);
        await page.route("**/*", (route) => route.abort());
        await page.setContent(html, { waitUntil: "load" });
        await page.evaluate(FIT_NAMES);
        return Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
      } finally {
        await browser.close();
      }
    } finally {
      release();
    }
  };
}

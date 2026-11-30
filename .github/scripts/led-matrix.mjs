import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const user = process.env.GH_USER || "Qua-9-9-1";
const token = process.env.GITHUB_TOKEN;
const outDir = process.argv[2] || "assets";
if (!token) {
  console.error("GITHUB_TOKEN is required");
  process.exit(1);
}

const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{contributionCount date}}}}}}`;
const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "led-matrix" },
  body: JSON.stringify({ query, variables: { login: user } }),
});
const json = await res.json();
if (!res.ok || json.errors) {
  console.error(JSON.stringify(json.errors || json));
  process.exit(1);
}
const cal = json.data.user.contributionsCollection.contributionCalendar;
const weeks = cal.weeks.map((w) => w.contributionDays);
const days = weeks.flat();

let current = 0;
let i = days.length - 1;
if (days[i].contributionCount === 0) i--;
for (; i >= 0 && days[i].contributionCount > 0; i--) current++;
let longest = 0, run = 0;
for (const d of days) {
  run = d.contributionCount > 0 ? run + 1 : 0;
  longest = Math.max(longest, run);
}

const counts = days.map((d) => d.contributionCount).filter((c) => c > 0).sort((a, b) => a - b);
const q = (p) => (counts.length ? counts[Math.min(counts.length - 1, Math.floor(p * counts.length))] : 1);
const thresholds = [q(0.25), q(0.5), q(0.75)];
const level = (c) => (c === 0 ? 0 : c <= thresholds[0] ? 1 : c <= thresholds[1] ? 2 : c <= thresholds[2] ? 3 : 4);
const lastDate = days[days.length - 1].date;

const THEMES = {
  dark: {
    bg: "#0b0d0a", dot: "#161a12", border: "#262e1d", silk: "#4a5a30", muted: "#7f8873", acc: "#c6f135",
    screen: "#070905", ledStroke: "#1a2012", led: ["#141a0f", "#3b4d12", "#6b8f14", "#a3d121", "#d8ff4a"],
    segOff: "#151a10", today: "#f5b40b", disp: ["#c6f135", "#eef7c8", "#f5b40b"], scan: .16, glow: 2.2,
  },
  light: {
    bg: "#f8f9f4", dot: "#e4e8da", border: "#dde2d1", silk: "#9aa585", muted: "#69725c", acc: "#4d7000",
    screen: "#eef1e6", ledStroke: "#d3d9c4", led: ["#e3e7d8", "#d4ea9a", "#a9d13c", "#7aa80d", "#4d7000"],
    segOff: "#e1e5d6", today: "#b45309", disp: ["#5d8a00", "#2f3a12", "#b45309"], scan: .22, glow: 1,
  },
};

const FONT = `Consolas,'JetBrains Mono','Fira Code',monospace`;
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const SEG = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg" };

function render(T) {
  const W = 1200, H = 330, pitch = 18, rad = 6;
  const mx = Math.round((W - weeks.length * pitch) / 2), my = 74;
  let leds = "", labels = "", lastMonth = -1;
  weeks.forEach((week, wi) => {
    const m = new Date(week[0].date + "T00:00:00Z").getUTCMonth();
    if (m !== lastMonth && wi < weeks.length - 2) {
      labels += `<text x="${mx + wi * pitch}" y="${my - 16}" font-size="10" letter-spacing="2" fill="${T.silk}">${MONTHS[m]}</text>`;
      lastMonth = m;
    }
    week.forEach((d) => {
      const row = new Date(d.date + "T00:00:00Z").getUTCDay();
      const cx = mx + wi * pitch + pitch / 2, cy = my + row * pitch + pitch / 2;
      const l = level(d.contributionCount);
      const today = d.date === lastDate;
      const glow = l >= 3 || today ? ` filter="url(#glow)"` : "";
      const blink = today ? `<animate attributeName="opacity" values="1;.3;1" dur="1.2s" repeatCount="indefinite"/>` : "";
      leds += `<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${today ? T.today : T.led[l]}" stroke="${T.ledStroke}"${glow}><title>${d.date}: ${d.contributionCount}</title>${blink}</circle>`;
    });
  });

  const digit = (x, y, n, color) => {
    const w = 24, h = 44, t = 5, hh = h / 2;
    const s = {
      a: [x + t, y, w - 2 * t, t], b: [x + w - t, y + t, t, hh - 1.5 * t], c: [x + w - t, y + hh + 0.5 * t, t, hh - 1.5 * t],
      d: [x + t, y + h - t, w - 2 * t, t], e: [x, y + hh + 0.5 * t, t, hh - 1.5 * t], f: [x, y + t, t, hh - 1.5 * t], g: [x + t, y + hh - t / 2, w - 2 * t, t],
    };
    const on = n === null ? "" : SEG[n];
    return Object.entries(s).map(([k, [sx, sy, sw, sh]]) =>
      `<rect x="${sx}" y="${sy}" width="${sw}" height="${sh}" rx="1.5" fill="${on.includes(k) ? color : T.segOff}"${on.includes(k) ? ' filter="url(#glow)"' : ""}/>`).join("");
  };
  const display = (cx, y, value, len, label, color) => {
    const str = String(Math.min(value, 10 ** len - 1)).padStart(len, " ");
    const dw = 34, total = len * dw + 20, x = cx - total / 2;
    let o = `<rect x="${x}" y="${y}" width="${total}" height="64" rx="6" fill="${T.screen}" stroke="${T.border}"/>`;
    [...str].forEach((ch, k) => { o += digit(x + 14 + k * dw, y + 10, ch === " " ? null : Number(ch), color); });
    return o + `<text x="${cx}" y="${y + 86}" font-size="11" letter-spacing="3" fill="${T.muted}" text-anchor="middle">${label}</text>`;
  };

  const scanW = pitch * 2, mw = weeks.length * pitch;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">` +
    `<style>text{font-family:${FONT}}</style>` +
    `<defs><pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="11" cy="11" r="1" fill="${T.dot}"/></pattern>` +
    `<filter id="glow" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feGaussianBlur stdDeviation="${T.glow}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
    `<linearGradient id="scan" x1="0" x2="1"><stop offset="0" stop-color="${T.acc}" stop-opacity="0"/><stop offset=".5" stop-color="${T.acc}" stop-opacity="${T.scan}"/><stop offset="1" stop-color="${T.acc}" stop-opacity="0"/></linearGradient></defs>` +
    `<rect width="${W}" height="${H}" rx="10" fill="${T.bg}"/><rect width="${W}" height="${H}" rx="10" fill="url(#dots)"/><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="none" stroke="${T.border}"/>` +
    `<text x="30" y="32" font-size="13" fill="${T.muted}"><tspan fill="${T.acc}">LED</tspan> 53×7 matrix · multiplexed · 1 LED = 1 day of commits</text>` +
    `<text x="${W - 30}" y="32" font-size="11" letter-spacing="2" fill="${T.silk}" text-anchor="end">REFRESHED ${lastDate}</text>` +
    `<rect x="${mx - 10}" y="${my - 10}" width="${mw + 20}" height="${7 * pitch + 20}" rx="6" fill="${T.screen}" stroke="${T.border}"/>` +
    labels + leds +
    `<rect x="${mx - scanW}" y="${my - 6}" width="${scanW}" height="${7 * pitch + 12}" fill="url(#scan)"><animate attributeName="x" values="${mx - scanW};${mx + mw}" dur="4s" repeatCount="indefinite"/></rect>` +
    display(W / 2 - 300, 226, cal.totalContributions, 4, "COMMITS / 365 D", T.disp[0]) +
    display(W / 2, 226, current, 3, "CURRENT STREAK", T.disp[1]) +
    display(W / 2 + 300, 226, longest, 3, "LONGEST STREAK", T.disp[2]) +
    `</svg>`;
}

mkdirSync(outDir, { recursive: true });
for (const [name, T] of Object.entries(THEMES)) writeFileSync(join(outDir, `contrib-${name}.svg`), render(T));
console.log(`total=${cal.totalContributions} current=${current} longest=${longest}`);

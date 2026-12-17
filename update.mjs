// Draait elke nacht (via GitHub Actions) en schrijft data.json voor De Bilt.
// Vereist Node 18 of nieuwer (fetch zit er standaard in).
import { writeFileSync } from "node:fs";

const LAT = 52.10, LON = 5.18; // De Bilt
const nl = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Amsterdam" }));
const Y = nl.getFullYear(), M = nl.getMonth() + 1, D = nl.getDate();
const pad = n => String(n).padStart(2, "0");
const iso = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const doy = (m, d) => Math.round((Date.UTC(2001, m - 1, d) - Date.UTC(2001, 0, 1)) / 864e5);
const r1 = x => Math.round(x * 10) / 10;
const r2 = x => Math.round(x * 100) / 100;

const end = new Date(Date.now() - 5 * 864e5); // het archief loopt een paar dagen achter
const [fc, ar] = await Promise.all([
  fetch(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,weather_code&timezone=Europe%2FAmsterdam&forecast_days=1`).then(r => r.json()),
  fetch(`https://archive-api.open-meteo.com/v1/archive?latitude=${LAT}&longitude=${LON}&start_date=1950-01-01&end_date=${iso(end)}&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum&timezone=Europe%2FAmsterdam`).then(r => r.json())
]);
if (!fc.daily || !ar.daily) throw new Error("Open-Meteo gaf geen data terug");

const f = fc.daily, a = ar.daily, T = doy(M, D);
const rec = { mx: -99, mn: 99, rn: -1 };
let sx = 0, sn = 0, c = 0;
const ytd = {};
for (let i = 0; i < a.time.length; i++) {
  if (a.temperature_2m_mean[i] == null) continue;
  const y = +a.time[i].slice(0, 4), m = +a.time[i].slice(5, 7), d = +a.time[i].slice(8, 10), dd = doy(m, d);
  if (m === M && d === D) {
    if (a.temperature_2m_max[i] > rec.mx) { rec.mx = a.temperature_2m_max[i]; rec.mxy = y; }
    if (a.temperature_2m_min[i] < rec.mn) { rec.mn = a.temperature_2m_min[i]; rec.mny = y; }
    if ((a.precipitation_sum[i] || 0) > rec.rn) { rec.rn = a.precipitation_sum[i] || 0; rec.rny = y; }
  }
  if (y >= 1991 && y <= 2020 && Math.abs(dd - T) <= 3) { sx += a.temperature_2m_max[i]; sn += a.temperature_2m_min[i]; c++; }
  if (dd <= T) { (ytd[y] = ytd[y] || [0, 0]); ytd[y][0] += a.temperature_2m_mean[i]; ytd[y][1]++; }
}
const years = Object.keys(ytd).filter(y => ytd[y][1] >= T * 0.9).map(y => [+y, r2(ytd[y][0] / ytd[y][1])]);
const past = years.filter(x => x[0] < Y);
const ref = past.filter(x => x[0] >= 1991 && x[0] <= 2020);

const out = {
  updated: new Date().toISOString(),
  date: `${Y}-${pad(M)}-${pad(D)}`,
  location: "De Bilt",
  forecast: {
    max: f.temperature_2m_max[0], min: f.temperature_2m_min[0], rain: f.precipitation_sum[0],
    rainChance: f.precipitation_probability_max[0], wind: f.wind_speed_10m_max[0], code: f.weather_code[0]
  },
  normal: { max: r1(sx / c), min: r1(sn / c) },
  records: {
    max: r1(rec.mx), maxYear: rec.mxy, min: r1(rec.mn), minYear: rec.mny, rain: r1(rec.rn), rainYear: rec.rny
  },
  ytd: { years, avg: r2(ref.reduce((s, x) => s + x[1], 0) / ref.length) }
};
writeFileSync("data.json", JSON.stringify(out));
console.log("data.json geschreven voor", out.date);

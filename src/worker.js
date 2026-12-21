import { load, NotFound } from "./sources.js";
import { daysIn, FONTS, ICON, parseOptions, renderPage, USERNAME } from "../public/card.js";

const INK = { text: ["#1f2328", "#f0f3f6"], muted: ["#59636e", "#c0c6cd"], empty: ["#ebedf0", "#30363d"], line: ["#d0d7de", "#444c56"], bg: ["#ffffff", "#22272e"] };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function cardSvg(data, options) {
  const { show } = options;
  const ink = Object.fromEntries(Object.entries(INK).map(([k, pair]) => [k, pair[options.theme === "dark" ? 1 : 0]]));
  const pale = (part) => `#${[1, 3, 5].map((i) => Math.round(parseInt(options.color.slice(i, i + 2), 16) * part + 255 * (1 - part)).toString(16).padStart(2, "0")).join("")}`;
  const level = [ink.empty, ...[0.58, 0.72, 0.86, 1].map(pale)];
  const font = FONTS.find((f) => f[0] === options.font)[2].replace(/"/g, "'");
  const [W, pad] = [600, 40];
  const parts = [`<rect width="${W}" height="${W}" fill="${ink.bg}"/>`];
  parts.push(ICON[data.source].replace(/<svg /, `<svg x="${W - pad - 36}" y="${pad}" width="36" height="36" color="${ink.muted}" `));

  const name = data.name || data.user;
  const lines = [
    show.has("name") && `<text font-size="${Math.min(32, Math.round(560 / name.length))}" font-weight="650" fill="${ink.text}" letter-spacing="-0.6">${esc(name)}</text>`,
    show.has("handle") && `<text font-size="22" fill="${ink.muted}">@${esc(data.user)}</text>`,
  ].filter(Boolean);
  const ys = lines.length === 2 ? [74, 108] : [88];
  lines.forEach((t, i) => parts.push(t.replace("<text ", `<text x="${W / 2}" y="${ys[i]}" text-anchor="middle" `)));

  const days = daysIn(data.days, options.period);
  if (days.length) {
    const first = options.start === "mon" ? 1 : 0;
    const row = (date) => (new Date(date).getUTCDay() - first + 7) % 7;
    const weeks = 11;
    const recent = days.slice(-((weeks - 1) * 7 + row(days.at(-1).date) + 1));
    const pitch = (W - pad * 2) / weeks, cell = pitch * 0.8, round = cell * (options.radius / 10);
    const top = lines.length ? 140 : pad;
    const y0 = top + (W - pad - top - (7 * pitch - (pitch - cell))) / 2;
    const x0 = pad + (pitch - cell) / 2;
    recent.forEach((d, i) => parts.push(`<rect x="${(x0 + Math.floor(i / 7) * pitch).toFixed(1)}" y="${(y0 + (i % 7) * pitch).toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" rx="${round.toFixed(1)}" fill="${level[d.level]}"/>`));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}" font-family="${font}">${parts.join("")}</svg>`;
}


const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const [, kind, source, user] = url.pathname.match(/^\/(api|embed|image)\/(github|gitlab)\/([^/]+)\/?$/) ?? [];
    if (!kind) return new Response("Not found", { status: 404 });

    const options = parseOptions(url.searchParams);
    const year = source === "github" ? Number(options.period) || null : null;
    let data = null, error = null, status = 200;
    try {
      if (!USERNAME[source].test(user)) throw new NotFound("That isn't a valid username");
      data = await load(source, user, year, env);
    } catch (e) {
      if (!(e instanceof NotFound)) console.error(e);
      [status, error] = e instanceof NotFound ? [404, e.message] : [502, "Couldn't load this profile. Try again in a minute."];
    }

    const headers = { "X-Robots-Tag": "noindex", "Cache-Control": error ? "no-store" : `public, max-age=${data.partial ? 60 : 3600}` };
    if (kind === "api") return Response.json(error ? { error } : data, { status, headers });
    if (kind === "image") {
      if (error || !data.days.length) return new Response(error ?? "Not found", { status: error ? status : 404, headers });
      return new Response(cardSvg(data, options), {
        headers: { ...headers, "Content-Type": "image/svg+xml", "Access-Control-Allow-Origin": "*" },
      });
    }
    const image = `${url.origin}/image/${source}/${user}${url.search}`;
    const page = renderPage(data, options, error).replace("<head>", `<head><meta property="og:image" content="${attr(image)}">`);
    return new Response(page, {
      status,
      headers: {
        ...headers,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; img-src https:; style-src 'unsafe-inline'; script-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors *",
      },
    });
  },
};

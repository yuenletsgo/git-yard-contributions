import { load, NotFound } from "./sources.js";
import { daysIn, FONTS, ICON, parseOptions, renderPage, USERNAME } from "../public/card.js";

const INK = { text: ["#1f2328", "#f0f3f6"], muted: ["#59636e", "#c0c6cd"], empty: ["#ebedf0", "#30363d"], line: ["#d0d7de", "#444c56"], bg: ["#ffffff", "#22272e"] };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const short = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en");
const plural = (n, one, many = `${one}s`) => (n === 1 ? one : many);

export function cardSvg(data, options, avatar) {
  const { show } = options;
  const ink = Object.fromEntries(Object.entries(INK).map(([k, pair]) => [k, pair[options.theme === "dark" ? 1 : 0]]));
  const pale = (part) => `#${[1, 3, 5].map((i) => Math.round(parseInt(options.color.slice(i, i + 2), 16) * part + 255 * (1 - part)).toString(16).padStart(2, "0")).join("")}`;
  const level = [ink.empty, ...[0.58, 0.72, 0.86, 1].map(pale)];
  const font = FONTS.find((f) => f[0] === options.font)[2].replace(/"/g, "'");
  const days = daysIn(data.days, options.period);
  const on = (key) => show.has(key) && data[key] != null && data[key] !== "";
  const [W, pad] = [600, 40];
  const parts = [`<rect width="${W}" height="${W}" fill="${ink.bg}"/>`];

  const hasAvatar = on("avatar") && avatar;
  if (hasAvatar) parts.push(`<clipPath id="a"><circle cx="${pad + 48}" cy="${pad + 48}" r="48"/></clipPath><image href="${avatar}" x="${pad}" y="${pad}" width="96" height="96" clip-path="url(#a)"/>`);
  const tx = hasAvatar ? pad + 120 : pad;
  const names = [
    show.has("name") && `<text x="${tx}" font-size="40" font-weight="650" fill="${ink.text}" letter-spacing="-0.8">${esc(data.name || data.user)}</text>`,
    show.has("handle") && `<text x="${tx}" font-size="28" fill="${ink.muted}">@${esc(data.user)}</text>`,
  ].filter(Boolean);
  const top = names.length === 2 ? [80, 122] : [104];
  names.forEach((t, i) => parts.push(t.replace("<text ", `<text y="${top[i]}" `)));
  parts.push(ICON[data.source].replace(/<svg /, `<svg x="${W - pad - 36}" y="${pad}" width="36" height="36" color="${ink.muted}" `));

  const stat = (n, one, many) => `<tspan font-weight="650" fill="${ink.text}">${short.format(n)}</tspan> ${plural(n, one, many)}`;
  const stats = [
    on("followers") && stat(data.followers, "follower"),
    on("following") && stat(data.following, "following", "following"),
    on("stars") && stat(data.stars, "star"),
    on("repos") && stat(data.repos, data.source === "gitlab" ? "project" : "repo", data.source === "gitlab" ? "projects" : "repos"),
  ].filter(Boolean).slice(0, 3);
  if (stats.length) parts.push(`<text x="${pad}" y="212" font-size="26" fill="${ink.muted}">${stats.join('<tspan dx="22"> </tspan>')}</text>`);

  if (show.has("calendar") && days.length) {
    const first = options.start === "mon" ? 1 : 0;
    const row = (date) => (new Date(date).getUTCDay() - first + 7) % 7;
    const weeks = 17;
    const recent = days.slice(-((weeks - 1) * 7 + row(days.at(-1).date) + 1));
    const pitch = (W - pad * 2) / weeks, cell = pitch * 0.77, round = cell * (options.radius / 10);
    const y0 = stats.length ? 252 : 200;
    recent.forEach((d, i) => parts.push(`<rect x="${(pad + Math.floor(i / 7) * pitch).toFixed(1)}" y="${(y0 + (i % 7) * pitch).toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" rx="${round.toFixed(1)}" fill="${level[d.level]}"/>`));
  }

  if (show.has("total")) {
    const total = days.reduce((n, d) => n + d.count, 0);
    parts.push(`<text x="${pad}" y="${W - pad - 6}" font-size="28" fill="${ink.muted}"><tspan font-size="34" font-weight="650" fill="${ink.text}">${full.format(total)}</tspan> ${plural(total, "contribution")}</text>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}" font-family="${font}">${parts.join("")}</svg>`;
}

async function inline(src) {
  const res = await fetch(src).catch(() => null);
  if (!res?.ok || !/^image\//.test(res.headers.get("content-type") ?? "")) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${res.headers.get("content-type")};base64,${btoa(bin)}`;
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
      const avatar = options.show.has("avatar") && data.avatar ? await inline(`${data.avatar}${data.avatar.includes("?") ? "&" : "?"}s=192`) : null;
      return new Response(cardSvg(data, options, avatar), {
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

import { load, NotFound } from "./sources.js";
import { parseOptions, renderPage, USERNAME } from "../public/card.js";

export function graphSvg(days, options) {
  const first = options.start === "mon" ? 1 : 0;
  const row = (date) => (new Date(date).getUTCDay() - first + 7) % 7;
  const recent = days.slice(-(175 + row(days.at(-1).date) + 1));
  const [pitch, cell, pad] = [40, 32, 20];
  const dark = options.theme === "dark";
  const cells = recent.map((d, i) => {
    const col = Math.floor(i / 7);
    const x = pad + (col % 13) * pitch, y = pad + (Math.floor(col / 13) * 7 + (i % 7)) * pitch;
    const fill = d.level ? `fill="${options.color}" fill-opacity="${[0, 0.4, 0.6, 0.8, 1][d.level]}"` : `fill="${dark ? "#161b22" : "#ebedf0"}"`;
    return `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="6" ${fill}/>`;
  });
  const [w, h] = [pad * 2 + 13 * pitch - (pitch - cell), pad * 2 + 14 * pitch - (pitch - cell)];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${dark ? "#0d1117" : "#ffffff"}"/>${cells.join("")}</svg>`;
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
      return new Response(graphSvg(data.days, options), {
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

// Pavani media edge.
//
//   GET /s/images/<file>?<params>  Sanity image, cached at the edge for a year (asset URLs never change).
//   GET /s/files/<file>            Sanity file or video, cached, with Range support for video seeking.
//   GET /r/<key>                   A file stored in R2 (things shared into the admin app).
//   PUT /r/<key>?exp=..&sig=..     Upload straight from the browser with a short-lived signature
//                                  the app signs, so large files skip Vercel's 4.5 MB request limit.
//
// R2 keys are random and unguessable; the app only hands them to signed-in staff.

const YEAR = 31536000;

function cors(request, env) {
  const origin = request.headers.get("origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((item) => item.trim());
  return {
    "access-control-allow-origin": allowed.includes(origin) ? origin : allowed[0] || "*",
    "access-control-allow-methods": "GET, HEAD, PUT, OPTIONS",
    "access-control-allow-headers": "content-type, range",
    "access-control-expose-headers": "content-length, content-range, accept-ranges, etag",
    vary: "origin",
  };
}

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header || "");
  if (!match) return null;
  let start = match[1] === "" ? null : Number(match[1]);
  let end = match[2] === "" ? null : Number(match[2]);
  if (start === null && end === null) return null;
  if (start === null) {
    start = Math.max(0, size - end);
    end = size - 1;
  } else if (end === null || end >= size) {
    end = size - 1;
  }
  if (start > end || start >= size) return "invalid";
  return { offset: start, length: end - start + 1 };
}

async function fromSanity(request, env, url, headers) {
  const [, , family, ...rest] = url.pathname.split("/");
  if (!["images", "files"].includes(family) || !rest.length || rest.some((part) => part.includes(".."))) {
    return new Response("Not found", { status: 404, headers });
  }
  const upstream = `https://cdn.sanity.io/${family}/${env.SANITY_PROJECT}/${env.SANITY_DATASET}/${rest.join("/")}${url.search}`;
  const init = {
    method: request.method,
    headers: request.headers.get("range") ? { range: request.headers.get("range") } : {},
    cf: { cacheEverything: true, cacheTtl: YEAR, cacheTtlByStatus: { "200-299": YEAR, "404": 60, "500-599": 0 } },
  };
  const response = await fetch(upstream, init);
  const out = new Response(response.body, response);
  for (const [name, value] of Object.entries(headers)) out.headers.set(name, value);
  if (response.ok) out.headers.set("cache-control", `public, max-age=${YEAR}, immutable`);
  out.headers.set("x-pavani-edge", "sanity");
  return out;
}

async function fromBucket(request, env, key, headers) {
  if (request.method === "PUT") {
    const url = new URL(request.url);
    const exp = Number(url.searchParams.get("exp") || 0);
    const sig = url.searchParams.get("sig") || "";
    const type = url.searchParams.get("type") || "application/octet-stream";
    const max = Number(url.searchParams.get("max") || 0);
    if (!env.UPLOAD_SECRET || !exp || exp < Date.now() / 1000) return new Response("Expired", { status: 403, headers });
    const expected = await hmac(env.UPLOAD_SECRET, `${key}\n${exp}\n${type}\n${max}`);
    if (!safeEqual(expected, sig)) return new Response("Bad signature", { status: 403, headers });
    const length = Number(request.headers.get("content-length") || 0);
    if (max && length > max) return new Response("Too large", { status: 413, headers });
    const name = url.searchParams.get("name") || "";
    await env.BUCKET.put(key, request.body, {
      httpMetadata: {
        contentType: type,
        cacheControl: `public, max-age=${YEAR}, immutable`,
        ...(name ? { contentDisposition: `inline; filename*=UTF-8''${encodeURIComponent(name)}` } : {}),
      },
    });
    return Response.json({ ok: true, key }, { headers });
  }

  const head = await env.BUCKET.head(key);
  if (!head) return new Response("Not found", { status: 404, headers });
  const range = parseRange(request.headers.get("range"), head.size);
  if (range === "invalid") {
    return new Response("Range not satisfiable", { status: 416, headers: { ...headers, "content-range": `bytes */${head.size}` } });
  }
  const object = request.method === "HEAD" ? head : await env.BUCKET.get(key, range ? { range } : undefined);
  const out = new Headers(headers);
  object.writeHttpMetadata(out);
  out.set("etag", object.httpEtag);
  out.set("accept-ranges", "bytes");
  if (range) {
    out.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`);
    out.set("content-length", String(range.length));
  } else {
    out.set("content-length", String(head.size));
  }
  return new Response(request.method === "HEAD" ? null : object.body, { status: range ? 206 : 200, headers: out });
}

export default {
  async fetch(request, env) {
    const headers = cors(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "/health") return Response.json({ ok: true }, { headers });

    if (url.pathname.startsWith("/s/")) {
      if (!["GET", "HEAD"].includes(request.method)) return new Response("Method not allowed", { status: 405, headers });
      return fromSanity(request, env, url, headers);
    }

    if (url.pathname.startsWith("/r/")) {
      const key = decodeURIComponent(url.pathname.slice(3));
      if (!/^[a-z0-9][a-z0-9/_.-]{8,200}$/i.test(key) || key.includes("..")) return new Response("Not found", { status: 404, headers });
      if (!["GET", "HEAD", "PUT"].includes(request.method)) return new Response("Method not allowed", { status: 405, headers });
      return fromBucket(request, env, key, headers);
    }

    return new Response("Not found", { status: 404, headers });
  },
};

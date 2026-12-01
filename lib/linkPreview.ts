import "server-only";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import type { Readable } from "node:stream";

export interface LinkPreview {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
  icon?: string;
  type?: string;
  video?: string;
}

/**
 * Addresses a link preview must never reach: loopback, private networks, link-local
 * (cloud metadata at 169.254.169.254), carrier NAT, documentation and multicast ranges,
 * and IPv6 forms that can wrap an IPv4 address (mapped, NAT64, 6to4).
 */
// Two lists on purpose: a BlockList holding ::ffff:0:0/96 also matches every plain IPv4
// address, so IPv4 and IPv6 rules must never share one list.
const blockedV4 = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) blockedV4.addSubnet(net, prefix, "ipv4");
const blockedV6 = new BlockList();
for (const [net, prefix] of [
  ["::", 127], ["::ffff:0:0", 96], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64],
  ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) blockedV6.addSubnet(net, prefix, "ipv6");

export function isPrivateAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return blockedV4.check(address, "ipv4");
  if (family === 6) return blockedV6.check(address, "ipv6");
  return true;
}

class PreviewError extends Error {}

/**
 * Resolves the host and refuses if any address is private. Node calls this at connect
 * time, so the address that was checked is the address that is used: a DNS answer that
 * changes between a check and the request (rebinding) cannot slip through.
 */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
    if (error) return callback(error, "", 0);
    if (!addresses.length || addresses.some((item) => isPrivateAddress(item.address))) {
      return callback(new PreviewError("That address is private."), "", 0);
    }
    if (options.all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

const ALLOWED_PORTS = new Set(["", "80", "443", "8080", "8443"]);

function checkUrl(url: URL) {
  if (!["http:", "https:"].includes(url.protocol)) throw new PreviewError("Only web links can be previewed.");
  if (url.username || url.password) throw new PreviewError("Links with passwords cannot be previewed.");
  if (!ALLOWED_PORTS.has(url.port)) throw new PreviewError("That address is private.");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new PreviewError("That address is private.");
  }
  // IP literals never go through lookup, so they are checked here.
  if (isIP(host) && isPrivateAddress(host)) throw new PreviewError("That address is private.");
}

const MAX_BYTES = 512_000;
const TIMEOUT_MS = 7000;

function get(url: URL): Promise<IncomingMessage> {
  const client = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const request = client.get(
      url,
      {
        lookup: publicLookup,
        timeout: TIMEOUT_MS,
        headers: {
          // Many sites only serve their tags to link-preview crawlers.
          "user-agent": "Mozilla/5.0 (compatible; PavaniLinkPreview/1.0) facebookexternalhit/1.1",
          accept: "text/html,application/xhtml+xml",
          "accept-language": "en",
          "accept-encoding": "gzip, deflate, br",
        },
      },
      resolve
    );
    request.on("timeout", () => request.destroy(new PreviewError("That link took too long to answer.")));
    request.on("error", reject);
  });
}

function decoded(response: IncomingMessage): Readable {
  const encoding = String(response.headers["content-encoding"] || "").toLowerCase();
  if (encoding === "gzip") return response.pipe(createGunzip());
  if (encoding === "deflate") return response.pipe(createInflate());
  if (encoding === "br") return response.pipe(createBrotliDecompress());
  return response;
}

/** Reads up to the end of <head>, capped at 512 KB, then hangs up. */
async function readHead(response: IncomingMessage) {
  const stream = decoded(response);
  const decoder = new TextDecoder();
  let html = "";
  try {
    for await (const chunk of stream) {
      html += decoder.decode(chunk as Buffer, { stream: true });
      if (html.length >= MAX_BYTES || /<\/head>/i.test(html)) break;
    }
  } finally {
    response.destroy();
  }
  return html.slice(0, MAX_BYTES);
}

const decode = (text: string) =>
  text
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code) => {
      const point = Number(code);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    })
    .replace(/\s+/g, " ")
    .trim();

function meta(html: string, keys: string[]) {
  for (const key of keys) {
    const pattern = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${key.replace(/[:.]/g, "\\$&")}["'][^>]*>`, "i");
    const tag = html.match(pattern)?.[0];
    const content = tag?.match(/content=["']([^"']*)["']/i)?.[1] ?? tag?.match(/content=([^\s>]+)/i)?.[1];
    if (content) return decode(content);
  }
  return undefined;
}

const absolute = (value: string | undefined, base: URL) => {
  if (!value) return undefined;
  try {
    const url = new URL(value, base);
    return ["http:", "https:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
};

const fileTitle = (url: URL) => decodeURIComponent(url.pathname.split("/").pop() || "") || url.hostname;

/** Reads a page's Open Graph and Twitter tags, the way WhatsApp builds its link cards. */
export async function linkPreview(raw: string): Promise<LinkPreview> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new PreviewError("That is not a web link.");
  }
  for (let hop = 0; hop < 5; hop += 1) {
    checkUrl(url);
    const response = await get(url);
    const status = response.statusCode ?? 0;
    const location = response.headers.location;
    if (status >= 300 && status < 400 && location) {
      response.destroy();
      url = new URL(location, url);
      continue;
    }
    const type = String(response.headers["content-type"] || "");
    if (status >= 400) {
      response.destroy();
      return { url: url.href, title: url.hostname.replace(/^www\./, ""), siteName: url.hostname.replace(/^www\./, "") };
    }
    if (type.startsWith("image/")) {
      response.destroy();
      return { url: url.href, image: url.href, title: fileTitle(url), siteName: url.hostname };
    }
    if (!type.includes("html")) {
      response.destroy();
      return { url: url.href, title: fileTitle(url), siteName: url.hostname, type };
    }
    const html = await readHead(response);
    const plainTitle = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
    const title = meta(html, ["og:title", "twitter:title"]) ?? (plainTitle ? decode(plainTitle) : undefined);
    const iconHref = html.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*>/i)?.[0]?.match(/href=["']([^"']+)["']/i)?.[1];
    return {
      url: absolute(meta(html, ["og:url"]), url) ?? url.href,
      title: title?.slice(0, 300),
      description: meta(html, ["og:description", "twitter:description", "description"])?.slice(0, 600),
      image: absolute(meta(html, ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"]), url),
      siteName: meta(html, ["og:site_name", "application-name"]) ?? url.hostname.replace(/^www\./, ""),
      icon: absolute(iconHref ?? "/favicon.ico", url),
      type: meta(html, ["og:type"]),
      video: absolute(meta(html, ["og:video:secure_url", "og:video", "og:video:url"]), url),
    };
  }
  throw new PreviewError("That link redirects too many times.");
}

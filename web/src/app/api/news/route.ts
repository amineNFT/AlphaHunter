import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import dns from 'node:dns';
import type { NewsItem } from '@/lib/types';

// Node/undici otherwise prefers IPv6 for some hosts, which hangs on many
// networks and surfaces as connect timeouts. Prefer IPv4 to fix it.
dns.setDefaultResultOrder('ipv4first');

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Cache results so normal browsing doesn't hammer upstream APIs, and serve stale
// data on failure.
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes
const cache = new Map<string, { ts: number; items: NewsItem[] }>();

function stableId(url: string): string {
  return createHash('sha1').update(url).digest('hex').slice(0, 18);
}

function clean(s: unknown): string {
  return String(s ?? '').replace(/\s+/g, ' ').trim();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Pull lowercase keyword tokens out of a GDELT-style boolean query so we can do
// lightweight category matching against ChainCatcher items.
function queryTokens(q: string): string[] {
  return q
    .toLowerCase()
    .replace(/[()"']/g, ' ')
    .split(/\s+/)
    .filter((w) => w && w !== 'or' && w !== 'and' && w.length > 2);
}

async function fetchWithTimeout(url: string, ms: number, headers?: Record<string, string>) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { headers, cache: 'no-store', signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

// --- ChainCatcher (primary, web3-native, no key) ---------------------------
interface CCItem {
  title?: string;
  url?: string;
  keywords?: string;
  releaseTimeStamp?: number;
  original?: boolean;
}

async function fromChainCatcher(tokens: string[], max: number): Promise<NewsItem[]> {
  const url =
    `https://api.chaincatcher.com/v1/open-api/news-flash?lang=en&page=1&size=${Math.min(
      Math.max(max * 2, 40),
      100,
    )}`;

  let res: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetchWithTimeout(url, 18000, { 'User-Agent': 'Mozilla/5.0 (compatible; AlphaHunter/1.0)' });
    } catch {
      await sleep(1200);
      continue;
    }
    break;
  }
  if (!res || !res.ok) return [];

  let data: { data?: { items?: CCItem[] } };
  try {
    data = JSON.parse(await res.text());
  } catch {
    return [];
  }

  const items = data?.data?.items ?? [];
  const out: NewsItem[] = [];

  for (const it of items) {
    const link = clean(it.url);
    const headline = clean(it.title);
    if (!link || !headline) continue;

    const tags = clean(it.keywords)
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 4);

    // Category match: keep items whose title/keywords hit any query token.
    if (tokens.length) {
      const hay = `${headline} ${tags.join(' ')}`.toLowerCase();
      if (!tokens.some((t) => hay.includes(t))) continue;
    }

    out.push({
      storyId: stableId(link),
      headline,
      source: 'chaincatcher',
      url: link,
      publishedAt: it.releaseTimeStamp ? new Date(it.releaseTimeStamp).toISOString() : undefined,
      tags,
      original: Boolean(it.original),
    });
  }
  return out;
}

// --- GDELT (secondary, broad coverage via the category query) --------------
// Kept on a tight budget so it can't stall the response when rate-limited —
// ChainCatcher is the primary source.
async function fromGdelt(query: string, max: number): Promise<NewsItem[]> {
  const url =
    `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(query)}` +
    `&mode=ArtList&maxrecords=${max}&format=json&sort=DateDesc`;

  let res: Response;
  try {
    res = await fetchWithTimeout(url, 8000, { 'User-Agent': 'Mozilla/5.0 (compatible; AlphaHunter/1.0)' });
  } catch {
    return [];
  }
  if (!res.ok) return []; // incl. 429 — don't wait, ChainCatcher already covers us

  let data: { articles?: Record<string, unknown>[] };
  try {
    data = JSON.parse(await res.text());
  } catch {
    return [];
  }

  const articles = Array.isArray(data.articles) ? data.articles : [];
  const out: NewsItem[] = [];
  for (const a of articles) {
    const link = clean(a.url);
    const headline = clean(a.title);
    if (!link || !headline) continue;
    out.push({
      storyId: stableId(link),
      headline,
      source: clean(a.domain) || 'gdelt',
      url: link,
      publishedAt: clean(a.seendate) || undefined,
      tags: [],
      original: false,
    });
  }
  return out;
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q')?.trim() || 'crypto OR blockchain OR web3 OR markets';
  const max = Math.min(Number(req.nextUrl.searchParams.get('max')) || 24, 50);
  const key = `${q}|${max}`;

  const hit = cache.get(key);
  if (hit && Date.now() - hit.ts < CACHE_TTL) {
    return NextResponse.json({ items: hit.items, cached: true });
  }

  try {
    const [chain, gdelt] = await Promise.all([
      fromChainCatcher(queryTokens(q), max).catch(() => []),
      fromGdelt(q, max).catch(() => []),
    ]);

    // ChainCatcher first (web3-native, richer metadata), GDELT fills in.
    const merged = new Map<string, NewsItem>();
    for (const item of [...chain, ...gdelt]) {
      if (!merged.has(item.storyId)) merged.set(item.storyId, item);
    }
    const items = [...merged.values()].slice(0, max);

    if (items.length > 0) {
      cache.set(key, { ts: Date.now(), items });
      return NextResponse.json({ items });
    }
    if (hit) return NextResponse.json({ items: hit.items, stale: true });
    return NextResponse.json({ items: [], error: 'no_results' });
  } catch {
    if (hit) return NextResponse.json({ items: hit.items, stale: true });
    return NextResponse.json({ items: [], error: 'news_fetch_failed' }, { status: 200 });
  }
}

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CONTRACT_CONFIGURED,
  analyzeStory,
  connectWallet,
  fetchFeed,
  fetchStats,
  fetchStory,
  type Stats,
} from '@/lib/genlayer';
import type { NewsItem, StoryRecord } from '@/lib/types';
import { useSmoothPointer } from '@/lib/useSmoothPointer';
import { setActivity, pulse } from '@/lib/bgSignal';
import NewsRow from '@/components/NewsRow';
import Magnetic from '@/components/Magnetic';

const NETWORK = process.env.NEXT_PUBLIC_GENLAYER_NETWORK || 'testnetBradbury';

const CATEGORIES: { label: string; query: string }[] = [
  { label: 'All', query: 'cryptocurrency OR markets OR economy OR blockchain' },
  { label: 'Crypto', query: 'cryptocurrency OR bitcoin OR ethereum' },
  { label: 'DeFi', query: '"decentralized finance" OR defi' },
  { label: 'NFT', query: 'nft OR "non-fungible token"' },
  { label: 'AI', query: '"artificial intelligence" OR "machine learning"' },
  { label: 'Web3', query: 'web3 OR blockchain' },
  { label: 'Markets', query: 'stock market OR trading OR equities' },
  { label: 'Regulation', query: 'crypto regulation OR SEC OR financial regulation' },
  { label: 'Tech', query: 'technology OR startup OR software' },
];

type Filter = 'all' | 'original' | 'bull' | 'bear';

const HEAD_WORDS: { t: string; cls?: string }[] = [
  { t: 'Don’t' },
  { t: 'ask' },
  { t: 'what' },
  { t: 'happened.', cls: 'recede' },
  { t: 'Know' },
  { t: 'what' },
  { t: 'matters.', cls: 'it' },
];

function Mark() {
  return (
    <svg className="mark" viewBox="0 0 32 32" fill="none">
      <circle cx="16" cy="16" r="13" stroke="rgba(255,255,255,0.2)" strokeWidth="1.3" />
      <circle cx="16" cy="16" r="7" stroke="rgba(255,255,255,0.2)" strokeWidth="1.3" />
      <circle cx="16" cy="16" r="2.4" fill="#ff6a3d" />
      <path d="M16 16L25 9" stroke="#ff6a3d" strokeWidth="1.4" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export default function Home() {
  const [address, setAddress] = useState<`0x${string}` | null>(null);
  const [feed, setFeed] = useState<StoryRecord[]>([]);
  const [stats, setStats] = useState<Stats>({ totalAnalyzed: 0, feedSize: 0 });
  const [queue, setQueue] = useState<NewsItem[]>([]);
  const [cat, setCat] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [scanning, setScanning] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const { pos, active } = useSmoothPointer(0.1);

  const loadFeed = useCallback(async () => {
    if (!CONTRACT_CONFIGURED) return;
    try {
      const [f, s] = await Promise.all([fetchFeed(80, 0), fetchStats()]);
      setFeed(f);
      setStats(s);
    } catch {
      /* read failures are non-fatal */
    }
  }, []);

  const scanNews = useCallback(async (query: string) => {
    setScanning(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/news?q=${encodeURIComponent(query)}&max=40`);
      const data = (await res.json()) as { items?: NewsItem[] };
      const items = data.items ?? [];
      setQueue(items);
      setActivity(items.length);
      pulse();
      if (items.length === 0) {
        setNotice('The news feed is rate-limited right now (GDELT allows 1 request / 5s). Try again in a moment.');
      }
    } catch {
      setError('Could not reach the news sources. Try again.');
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    loadFeed();
    scanNews(CATEGORIES[0].query);
  }, [loadFeed, scanNews]);

  function selectCategory(i: number) {
    setCat(i);
    scanNews(CATEGORIES[i].query);
  }

  async function handleConnect() {
    setError('');
    try {
      setAddress(await connectWallet());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Wallet connection failed.');
    }
  }

  async function handleAnalyze(item: NewsItem) {
    setError('');
    if (!CONTRACT_CONFIGURED) {
      setError(
        'No contract deployed yet. Deploy the AlphaHunter contract and set NEXT_PUBLIC_CONTRACT_ADDRESS in web/.env.local, then restart, to analyse stories on-chain.',
      );
      return;
    }
    let acct = address;
    if (!acct) {
      try {
        acct = await connectWallet();
        setAddress(acct);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Connect a wallet to analyze.');
        return;
      }
    }

    setBusyId(item.storyId);
    setPendingId(item.storyId);
    pulse();
    try {
      await analyzeStory(acct, item.storyId, item.headline, item.source, item.url);
      let settled: StoryRecord | null = null;
      for (let i = 0; i < 20 && !settled; i++) {
        settled = await fetchStory(item.storyId);
        if (!settled) await new Promise((r) => setTimeout(r, 2000));
      }
      await loadFeed();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Analysis transaction failed.');
    } finally {
      setPendingId(null);
      setBusyId(null);
    }
  }

  const storyMap = useMemo(() => {
    const m = new Map<string, StoryRecord>();
    for (const s of feed) m.set(s.storyId, s);
    return m;
  }, [feed]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return queue.filter((item) => {
      if (q && !item.headline.toLowerCase().includes(q)) return false;
      const story = storyMap.get(item.storyId);
      if (filter === 'original') return item.original === true;
      if (filter === 'bull') return story?.verdict.direction === 'bullish';
      if (filter === 'bear') return story?.verdict.direction === 'bearish';
      return true;
    });
  }, [queue, search, filter, storyMap]);

  const short = address ? `${address.slice(0, 6)}…${address.slice(-4)}` : null;

  return (
    <>
      <div
        className={`spotlight ${active ? 'on' : ''}`}
        style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }}
        aria-hidden
      />

      <div className="nav-wrap">
        <nav className="nav liquid-glass">
          <div className="nav-brand">
            <Mark />
            <span className="wm">
              Alpha <em>Hunter</em>
            </span>
          </div>
          <span className="nav-sep" />
          <div className="nav-links">
            <a href="#feed">News Feed</a>
          </div>
          <Magnetic strength={0.25}>
            <button className="btn btn-accent" onClick={handleConnect}>
              {short ?? 'Connect Wallet'}
            </button>
          </Magnetic>
        </nav>
      </div>

      <main className="shell" style={{ paddingBottom: 40 }}>
        <section className="hero">
          <div className="eyebrow anim" style={{ animationDelay: '0.05s' }}>
            Web3 news intelligence — GenLayer network
          </div>
          <h1 style={{ marginTop: 22 }}>
            {HEAD_WORDS.map((w, i) => (
              <span key={i} className={`word ${w.cls ?? ''}`} style={{ animationDelay: `${0.15 + i * 0.08}s` }}>
                {w.t}
              </span>
            ))}
          </h1>
          <p className="hero-lead anim" style={{ animationDelay: '0.85s' }}>
            Live stories from open news sources, scored by GenLayer validators across importance,
            novelty, credibility, market impact and hype. Pick any headline and send it to consensus.
          </p>
          <div className="statline anim" style={{ animationDelay: '1s' }}>
            <div className="stat">
              <div className="n"><em>{stats.totalAnalyzed}</em></div>
              <div className="l">Stories scored</div>
            </div>
            <div className="stat">
              <div className="n">{queue.length}</div>
              <div className="l">In the feed</div>
            </div>
            <div className="stat">
              <div className="n">6</div>
              <div className="l">Signal dimensions</div>
            </div>
          </div>
        </section>
      </main>

      <section className="intel" id="feed">
        <div className="intel-bar">
          <span className="lbl">All sources · Latest</span>
          <span className="pill">
            <span className="dot" /> {NETWORK}
          </span>
        </div>

        <div className="cat-tabs">
          {CATEGORIES.map((c, i) => (
            <button
              key={c.label}
              className={`cat ${i === cat ? 'active' : ''}`}
              onClick={() => selectCategory(i)}
              disabled={scanning}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="subrow">
          <span className="src">{scanning ? 'Scanning sources…' : `${CATEGORIES[cat].label} · Latest`}</span>
          <span className="shown">{visible.length} shown</span>
        </div>

        <div className="searchbar">
          <span className="ico"><SearchIcon /></span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search headlines, keywords…"
            aria-label="search headlines"
          />
          <div className="filters">
            {(['all', 'original', 'bull', 'bear'] as Filter[]).map((f) => (
              <button
                key={f}
                className={`fpill ${f} ${filter === f ? 'active' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f === 'bull' ? '▲ Bull' : f === 'bear' ? '▼ Bear' : f}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="banner err" style={{ marginTop: 14 }}>{error}</div>}

        <div className="news-list">
          {visible.length === 0 ? (
            <div className="empty-feed">
              <div className="big">{scanning ? 'Scanning the wires…' : 'No stories here.'}</div>
              {notice || 'Try another category, clear the search, or scan again in a moment.'}
            </div>
          ) : (
            visible.map((item) => (
              <NewsRow
                key={item.storyId}
                item={item}
                story={storyMap.get(item.storyId)}
                pending={pendingId === item.storyId}
                busy={busyId !== null}
                onAnalyze={handleAnalyze}
              />
            ))
          )}
        </div>

        <footer className="footer">
          <span>Verdicts settled by GenLayer Optimistic Democracy</span>
          <span>Sources — GDELT · newsdata.io</span>
        </footer>
      </section>
    </>
  );
}

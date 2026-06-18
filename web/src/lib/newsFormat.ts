// Parse GDELT's "YYYYMMDDTHHMMSSZ" (and ISO) timestamps to a Date.
export function parseNewsDate(s?: string): Date | null {
  if (!s) return null;
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s);
  if (m) {
    return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

export function timeAgo(s?: string): string {
  const d = parseNewsDate(s);
  if (!d) return 'recent';
  const sec = Math.max(0, (Date.now() - d.getTime()) / 1000);
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  return `${day}d ago`;
}

const TAG_RULES: { re: RegExp; tag: string }[] = [
  { re: /\bbitcoin|btc\b/i, tag: 'BTC' },
  { re: /\bethereum|\beth\b/i, tag: 'ETH' },
  { re: /\bsolana|\bsol\b/i, tag: 'SOL' },
  { re: /\bxrp|ripple\b/i, tag: 'XRP' },
  { re: /\bdefi|decentralized finance\b/i, tag: 'DeFi' },
  { re: /\bnft\b/i, tag: 'NFT' },
  { re: /\betf\b/i, tag: 'ETF' },
  { re: /\bsec\b|regulat/i, tag: 'Regulation' },
  { re: /\bfed|interest rate|inflation\b/i, tag: 'Macro' },
  { re: /\bai\b|artificial intelligence\b/i, tag: 'AI' },
  { re: /\bhack|exploit|breach\b/i, tag: 'Security' },
  { re: /\bliquidat/i, tag: 'Liquidations' },
];

// Lightweight keyword tags derived from the headline (max 3).
export function deriveTags(headline: string): string[] {
  const out: string[] = [];
  for (const { re, tag } of TAG_RULES) {
    if (re.test(headline) && !out.includes(tag)) out.push(tag);
    if (out.length >= 3) break;
  }
  return out;
}

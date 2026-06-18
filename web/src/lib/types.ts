export type Direction = 'bullish' | 'bearish' | 'neutral';

export interface Verdict {
  importance: number;
  novelty: number;
  credibility: number;
  marketImpact: number;
  hype: number;
  direction: Direction;
  alphaScore: number;
  reasoning: string;
}

export interface StoryRecord {
  storyId: string;
  headline: string;
  source: string;
  url: string;
  analyst: string;
  createdAt: string;
  verdict: Verdict;
}

export interface NewsItem {
  storyId: string;
  headline: string;
  source: string;
  url: string;
  publishedAt?: string;
  tags?: string[];
  original?: boolean;
}

export const SCORE_DIMENSIONS: { key: keyof Verdict; label: string }[] = [
  { key: 'importance', label: 'Importance' },
  { key: 'novelty', label: 'Novelty' },
  { key: 'credibility', label: 'Credibility' },
  { key: 'marketImpact', label: 'Market Impact' },
  { key: 'hype', label: 'Hype' },
];

export interface NewsCategory {
  id: string;
  label: string;
  query: string;
}

// Tabs map to a newsdata.io keyword query (web3 niches aren't native categories).
export const NEWS_CATEGORIES: NewsCategory[] = [
  { id: 'all', label: 'All', query: 'crypto OR blockchain OR web3 OR markets' },
  { id: 'crypto', label: 'Crypto', query: 'cryptocurrency OR bitcoin OR ethereum' },
  { id: 'defi', label: 'DeFi', query: 'defi OR "decentralized finance" OR stablecoin' },
  { id: 'nft', label: 'NFT', query: 'nft OR "non-fungible"' },
  { id: 'ai', label: 'AI', query: 'artificial intelligence OR AI OR LLM' },
  { id: 'web3', label: 'Web3', query: 'web3 OR blockchain OR onchain' },
  { id: 'markets', label: 'Markets', query: 'markets OR trading OR stocks OR economy' },
  { id: 'regulation', label: 'Regulation', query: 'crypto regulation OR SEC OR lawsuit' },
  { id: 'tech', label: 'Tech', query: 'technology OR startup OR software' },
];

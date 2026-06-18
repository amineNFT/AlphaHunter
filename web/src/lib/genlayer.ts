import { createClient } from 'genlayer-js';
import { testnetBradbury } from 'genlayer-js/chains';
import { TransactionStatus } from 'genlayer-js/types';
import type { StoryRecord } from './types';

export const CONTRACT_ADDRESS = (process.env.NEXT_PUBLIC_CONTRACT_ADDRESS ||
  '') as `0x${string}`;

export const CONTRACT_CONFIGURED = /^0x[0-9a-fA-F]{40}$/.test(CONTRACT_ADDRESS);

export { TransactionStatus };

// Read-only client (no wallet). Safe in any component / server context.
export const readClient = createClient({ chain: testnetBradbury });

type EthereumProvider = { request: (args: { method: string; params?: unknown[] }) => Promise<unknown> };

function getEthereum(): EthereumProvider {
  const eth = (globalThis as { ethereum?: EthereumProvider }).ethereum;
  if (!eth) {
    throw new Error('No Ethereum wallet found. Install MetaMask to analyze stories.');
  }
  return eth;
}

export async function connectWallet(): Promise<`0x${string}`> {
  const eth = getEthereum();
  const accounts = (await eth.request({ method: 'eth_requestAccounts' })) as string[];
  if (!accounts?.length) throw new Error('Wallet connection rejected.');
  return accounts[0] as `0x${string}`;
}

export function getWriteClient(address: `0x${string}`) {
  return createClient({
    chain: testnetBradbury,
    account: address,
    provider: getEthereum(),
  });
}

function parseStory(raw: unknown): StoryRecord | null {
  if (!raw) return null;
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== 'object' || !('storyId' in obj)) return null;
    return obj as StoryRecord;
  } catch {
    return null;
  }
}

export async function fetchFeed(limit = 50, offset = 0): Promise<StoryRecord[]> {
  if (!CONTRACT_CONFIGURED) return [];
  const raw = await readClient.readContract({
    address: CONTRACT_ADDRESS,
    functionName: 'get_feed',
    args: [limit, offset],
  });
  try {
    const arr: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(arr)) return [];
    return arr.map(parseStory).filter((s): s is StoryRecord => s !== null);
  } catch {
    return [];
  }
}

export async function fetchStory(storyId: string): Promise<StoryRecord | null> {
  if (!CONTRACT_CONFIGURED) return null;
  const raw = await readClient.readContract({
    address: CONTRACT_ADDRESS,
    functionName: 'get_story',
    args: [storyId],
  });
  return parseStory(raw);
}

export interface Stats {
  totalAnalyzed: number;
  feedSize: number;
}

export async function fetchStats(): Promise<Stats> {
  if (!CONTRACT_CONFIGURED) return { totalAnalyzed: 0, feedSize: 0 };
  const raw = await readClient.readContract({
    address: CONTRACT_ADDRESS,
    functionName: 'get_stats',
    args: [],
  });
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : (raw as unknown as Stats);
  } catch {
    return { totalAnalyzed: 0, feedSize: 0 };
  }
}

export async function analyzeStory(
  address: `0x${string}`,
  storyId: string,
  headline: string,
  source: string,
  url: string,
): Promise<void> {
  const client = getWriteClient(address);
  const txHash = await client.writeContract({
    address: CONTRACT_ADDRESS,
    functionName: 'analyze',
    args: [storyId, headline, source, url],
    value: 0n,
  });

  // Don't block on a fixed receipt window — Bradbury consensus can exceed it and
  // would throw a misleading timeout. The caller polls get_story for the verdict,
  // which only appears once the tx is accepted. Best-effort wait, never throws.
  try {
    await client.waitForTransactionReceipt({
      hash: txHash,
      status: TransactionStatus.ACCEPTED,
      interval: 4000,
      retries: 75,
    });
  } catch {
    /* ignore — verdict is surfaced via state polling */
  }
}

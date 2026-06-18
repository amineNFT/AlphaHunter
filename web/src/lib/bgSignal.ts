// Lightweight bridge so the page can drive the background motion with live news
// data: `activity` (how many stories are in the feed) makes the network denser
// and livelier, and `pulse()` fires a ripple when stories are scanned/analysed.

export interface BgEvent {
  type: 'activity' | 'pulse';
  activity: number;
}

let activity = 0;
const subs = new Set<(e: BgEvent) => void>();

export function setActivity(n: number): void {
  activity = Math.max(0, n);
  subs.forEach((f) => f({ type: 'activity', activity }));
}

export function pulse(): void {
  subs.forEach((f) => f({ type: 'pulse', activity }));
}

export function getActivity(): number {
  return activity;
}

export function subscribeBg(cb: (e: BgEvent) => void): () => void {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

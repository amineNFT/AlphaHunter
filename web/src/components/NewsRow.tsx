import { SCORE_DIMENSIONS, type NewsItem, type StoryRecord, type Verdict } from '@/lib/types';
import { timeAgo, deriveTags } from '@/lib/newsFormat';

const DIR_GLYPH: Record<string, string> = { bullish: '↑', bearish: '↓', neutral: '→' };
const DIR_COLOR: Record<string, string> = {
  bullish: 'var(--bull)',
  bearish: 'var(--bear)',
  neutral: 'var(--neutral)',
};

function Bolt() {
  return (
    <svg className="bolt" width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" />
    </svg>
  );
}

export default function NewsRow({
  item,
  story,
  pending,
  busy,
  onAnalyze,
}: {
  item: NewsItem;
  story?: StoryRecord;
  pending: boolean;
  busy: boolean;
  onAnalyze: (item: NewsItem) => void;
}) {
  const v: Verdict | undefined = story?.verdict;
  const tags = item.tags && item.tags.length ? item.tags : deriveTags(item.headline);

  return (
    <article className="news-row">
      <div className="nr-main">
        <div className="nr-time">
          <span>{timeAgo(item.publishedAt)}</span>
          {item.original ? <span className="nr-orig">ORIGINAL</span> : null}
          {v ? <span className="nr-orig analysed">ANALYSED</span> : null}
        </div>

        <a className="nr-head" href={item.url} target="_blank" rel="noreferrer">
          {item.headline}
        </a>

        <div className="nr-tags">
          <span className="chip">{item.source}</span>
          {tags.map((t) => (
            <span className="chip" key={t}>
              {t}
            </span>
          ))}
        </div>

        {v && (
          <div className="nr-bars">
            {SCORE_DIMENSIONS.map(({ key, label }, i) => {
              const value = Number(v[key as keyof Verdict] ?? 0);
              return (
                <div className={`bar-row ${key === 'hype' ? 'hype' : ''}`} key={key}>
                  <span className="bl">{label}</span>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{ width: `${value}%`, animationDelay: `${0.1 + i * 0.05}s` }}
                    />
                  </div>
                  <span className="bv">{value}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="nr-action">
        {pending ? (
          <span className="analysing">
            <span className="spin" />
            Validating…
          </span>
        ) : v ? (
          <div className="verdict-badge">
            <div className="vmeta">
              <span className={`tag ${v.direction}`} style={{ color: DIR_COLOR[v.direction] }}>
                {DIR_GLYPH[v.direction]} {v.direction}
              </span>
              <div className="vlbl" style={{ marginTop: 8 }}>
                Alpha Score
              </div>
            </div>
            <div className="vscore">
              {v.alphaScore}
              <span>/100</span>
            </div>
          </div>
        ) : (
          <button className="analyse-btn" onClick={() => onAnalyze(item)} disabled={busy}>
            <Bolt />
            Scan
          </button>
        )}
      </div>
    </article>
  );
}

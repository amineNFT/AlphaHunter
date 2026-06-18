# Alpha Hunter

**Don't ask what happened. Know what matters.**

Alpha Hunter is an AI-powered news-intelligence platform built on
[GenLayer](https://genlayer.com). Instead of dumping raw articles on you, it pulls
live stories from open news sources and asks a network of validators to
independently judge *which events deserve your attention* — and settles a single,
comparable verdict on-chain through Optimistic Democracy.

Every story is scored across six subjective dimensions:

| Dimension | Question it answers |
|---|---|
| **Importance** | How significant is this event in the long term? |
| **Novelty** | Is this genuinely new, or recycled news? |
| **Credibility** | How trustworthy is it, given source quality and verifiability? |
| **Market Impact** | How strong is the expected market reaction? |
| **Hype** | Is the attention justified by the actual substance? |
| **Alpha Score** | Overall signal — does this event deserve attention? |

A `direction` (bullish / bearish / neutral) rides alongside the scores.

## Why GenLayer

Scoring news is subjective, so a single server's opinion isn't trustworthy. Alpha
Hunter runs the judgment inside a GenLayer intelligent contract: the **leader**
fetches the article and asks an LLM to score it; every **validator** independently
re-runs the same analysis and the round only settles when they agree on the
verdict. The consensus-critical fields are kept small and comparable:

- `direction` — must match **exactly** across validators.
- `alphaScore` — validators must reproduce it **within a tolerance band**.

LLM noise is normalized into a stable, sorted-key JSON verdict before comparison,
and failure modes are classified (`EXPECTED` / `EXTERNAL` / `TRANSIENT` /
`LLM_ERROR`) so a transient fetch error never masquerades as disagreement.

## Architecture

```
contracts/alpha_hunter.py   Intelligent contract — scoring + consensus + feed storage
scripts/deploy.mjs          Deploy to the Bradbury testnet via genlayer-js
tests/direct/               Fast in-memory contract tests (pytest)
web/                        Next.js frontend (Vercel root dir)
  src/app/api/news/         Server route that pulls from GDELT + newsdata.io
  src/lib/genlayer.ts       Read/write client + contract calls
  src/components/           Signal feed, score bars, pending-consensus radar
```

News sources: [GDELT](https://www.gdeltproject.org/) (no key required) and
[newsdata.io](https://newsdata.io/) (optional, set `NEWSDATA_API_KEY`).

## Quick start

### 1. Contract — lint & test

```bash
pip install -r requirements.txt
npm run lint:contract     # genvm-lint check
npm test                  # pytest direct-mode tests
```

### 2. Deploy to Bradbury

Fund the deployer account with Bradbury test funds, then:

```bash
cp .env.example .env      # set DEPLOYER_PRIVATE_KEY
npm install               # root deps: genlayer-js, dotenv
npm run deploy            # prints the deployed contract address
```

### 3. Frontend

```bash
cd web
cp ../.env.example .env.local   # set NEXT_PUBLIC_CONTRACT_ADDRESS
npm install
npm run dev                     # http://localhost:3000
```

## Deploy the frontend (Vercel)

1. Push to GitHub and import the repo in Vercel.
2. **Root Directory = `web`**, Framework Preset = **Next.js**.
3. Set environment variables (build-time):
   - `NEXT_PUBLIC_CONTRACT_ADDRESS` — the deployed contract address
   - `NEXT_PUBLIC_GENLAYER_NETWORK` — `testnetBradbury`
   - `NEWSDATA_API_KEY` — optional
4. Deploy.

## Configuration

| Variable | Where | Purpose |
|---|---|---|
| `DEPLOYER_PRIVATE_KEY` | root `.env` | Signs the deploy transaction |
| `GENLAYER_NETWORK` | root `.env` | Deploy target (default `testnetBradbury`) |
| `NEXT_PUBLIC_CONTRACT_ADDRESS` | `web/.env.local` | Contract the UI reads/writes |
| `NEXT_PUBLIC_GENLAYER_NETWORK` | `web/.env.local` | Chain the UI connects to |
| `NEWSDATA_API_KEY` | `web/.env.local` | Optional newsdata.io blend |

Secrets live only in `.env` / `.env.local` (both gitignored). Never commit them.

## License

MIT

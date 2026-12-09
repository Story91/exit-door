# Exit door

**How big a Solana position can you actually get out of?**

TVL says a token is liquid. The door says how much of it you can really sell. Exit door asks Jupiter for live
sell quotes across every Solana venue and finds the largest sell that loses no more than 1%, 2%, 5% or 10%. It
sets that against the TVL CoinGecko reports for all the token's pools, and against how the door has narrowed or
widened over the last 7 and 30 days.

Built for **Long Tail: a Coingecko API Hackathon on Solana** (Trading & Financial Markets track). It also runs as a
live widget on [Cashboard](https://cashboard.live), a canvas for crypto traders.

![Exit door as a Cashboard widget, measuring POPCAT](docs/cashboard-widget-popcat.jpg)

## What it finds

Measured on 2026-12-09:

| Token | TVL, all pools | Sell within 2% loss | 2% door as share of TVL |
|---|---|---|---|
| JUP | $3.02M | $167,860 | 5.6% |
| POPCAT | $2.58M | $23,444 | **0.9%** |
| Chadmas (long-tail memecoin) | $33,728 | $242 | **0.7%** |

POPCAT has nearly as much TVL as JUP, yet a position seven times smaller fills the 2% door. Most of the liquidity
sits away from the current price, where no seller reaches it. The Chadmas wallet in the example below holds $1,121
and would lose 7% getting out, while the door narrowed 53% in a week.

## Run it

Needs Node.js 22.18 or later. No install step and no dependencies.

```bash
git clone https://github.com/Story91/exit-door.git
cd exit-door
cp .env.example .env   # optional: add a CoinGecko API key
npm test
npm run door -- token 7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr --size 50000
npm run door -- wallet <any Solana address>
```

Add `--json` for the full report. Without a key the CLI uses the public GeckoTerminal API (CoinGecko's onchain
data, about 30 calls a minute); with `COINGECKO_API_KEY` it uses the CoinGecko API. To load the `.env` file:
`node --env-file=.env src/cli.ts token <mint>`.

Example:

```
Chadmas (Chadmas)  price $0.0002238003307
  TVL across 6 pools: $33,728   24h volume: $36,449
  What you can sell right now, routed by Jupiter into USDC:
    within  1% loss             $91
    within  2% loss            $242
    within  5% loss            $726
    within 10% loss          $1,583
  Liquidity illusion: the 2% door is 0.72% of TVL
  Door width trend (Amihud depth): 7d -53%, 30d n/a
  Your $1,121: receive $1,042 (loss 7.03%) via Pump.fun Amm, Scorch, BisonFi
    Fits the 10% door; 0.03 days of 24h volume
```

## How it works

1. **The door now.** Jupiter quotes a ladder of USD-sized sells into USDC. A binary search on a log scale finds
   the largest sell within each loss threshold, in about eight quotes per threshold. The loss is measured against
   the market price, so it counts price impact, pool fees and route costs together: what the seller actually
   gives up.
2. **The illusion.** The 2% door divided by the TVL of all the token's pools.
3. **The trend.** For the most liquid pools, 30 days of hourly candles give each day's Amihud illiquidity: the
   median |hourly return| per dollar traded. Its inverse is the dollars that move the price about 1%. Pools add up,
   because depth across venues adds up. The trend compares the last three full days with 7 and 30 days earlier.
   It is a relative measure: the absolute width always comes from the live quotes.
4. **Your position.** One more quote at your exact size, the threshold it fits under, and the size as days of
   the token's 24h volume.

What it does not claim: a quote is a snapshot, and routes change from block to block. The trend uses traded
candles, so a pool nobody trades shows no depth at all.

## How CoinGecko API is used

| Endpoint (onchain) | Used for |
|---|---|
| `/networks/solana/tokens/{address}` | Price, decimals, symbol, 24h volume, total reserve |
| `/networks/solana/tokens/{address}/pools` | Every pool of the token, its DEX and TVL: the denominator of the illusion |
| `/networks/solana/pools/{pool}/ohlcv/hour` | 30 days of hourly candles per pool for the Amihud depth trend |
| `/simple/networks/solana/token_price/{addresses}` | Prices for every token in a wallet, 30 per call |
| `/networks/solana/pools/{pool}/trades` | The trade tape (client method, used by the Cashboard widget) |

`src/coingecko.ts` speaks to the CoinGecko Pro API (`x-cg-pro-api-key`), the Demo API or the public GeckoTerminal
API with the same paths. It spaces calls to the plan's rate limit, retries on 429 and caches answers for a
minute.

## How Solana is used

- **Jupiter routing over Solana pools:** every number in the door is a real Solana route (Raydium, Orca,
  Meteora, Pump.fun AMM and others) quoted for the current state of those pools.
- **Wallet mode:** `getTokenAccountsByOwner` over a Solana RPC, for both the SPL Token and Token-2022 programs,
  reads any public wallet's positions, then checks the door for its largest holdings. Read-only: no connection,
  no signing.
- In Cashboard the same check runs as a widget next to the trader's other Solana widgets.

## Built during the hackathon

Everything in this repository was written from 2026-12-01 onward for the hackathon: the CoinGecko client, the
Jupiter exit ladder, the illusion and Amihud trend, wallet mode, the CLI and the tests. Cashboard, the app that
shows the widget, existed before. Only the Exit door widget in it is new, and it imports this code.

## Data attribution

Market and pool data: [CoinGecko](https://www.coingecko.com/en/api) (onchain data via the CoinGecko API and
GeckoTerminal). Sell quotes: [Jupiter](https://jup.ag).

## License

MIT

#!/usr/bin/env node
/**
 * exit-door CLI.
 *   npm run door -- token <mint> [--size 50000] [--json]
 *   npm run door -- wallet <address> [--json]
 * COINGECKO_API_KEY (and COINGECKO_PLAN=pro|demo) switch from the public GeckoTerminal API to the CoinGecko API.
 * SOLANA_RPC_URL replaces the public Solana RPC for wallet reads.
 */
import { CoinGeckoOnchain } from './coingecko.ts'
import { exitDoor, type ExitDoorReport } from './door.ts'
import { JupiterQuotes } from './jupiter.ts'
import { walletPositions } from './wallet.ts'

const args = process.argv.slice(2)
const flag = (name: string): string | undefined => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : undefined
}
const json = args.includes('--json')
const [mode, target] = args.filter((arg, index) => !arg.startsWith('--') && !args[index - 1]?.startsWith('--'))

const cg = new CoinGeckoOnchain({ apiKey: process.env.COINGECKO_API_KEY || undefined, plan: process.env.COINGECKO_PLAN === 'demo' ? 'demo' : 'pro' })
const jup = new JupiterQuotes()
const usd = (n: number): string => '$' + Math.round(n).toLocaleString('en-US')
const pct = (n: number | null, digits = 1): string => (n === null ? 'n/a' : `${n >= 0 ? '+' : ''}${(n * 100).toFixed(digits)}%`)

const print = (r: ExitDoorReport): void => {
  const tvl = r.pools.reduce((sum, pool) => sum + pool.reserveUsd, 0)
  console.log(`\n${r.token.symbol} (${r.token.name})  price $${r.token.priceUsd}`)
  console.log(`  TVL across ${r.pools.length} pools: ${usd(tvl)}   24h volume: ${usd(r.token.volume24hUsd)}`)
  console.log('  What you can sell right now, routed by Jupiter into USDC:')
  for (const step of r.steps) console.log(`    within ${String(step.threshold * 100).padStart(2)}% loss  ${usd(step.maxSizeUsd).padStart(14)}`)
  console.log(`  Liquidity illusion: the 2% door is ${r.illusion === null ? 'n/a' : (r.illusion * 100).toFixed(2) + '%'} of TVL`)
  console.log(`  Door width trend (Amihud depth): 7d ${pct(r.trend7d, 0)}, 30d ${pct(r.trend30d, 0)}`)
  if (r.position) {
    const q = r.position.quote
    console.log(`  Your ${usd(r.position.sizeUsd)}: ${q ? `receive ${usd(q.receivedUsd)} (loss ${(q.loss * 100).toFixed(2)}%) via ${q.venues.join(', ')}` : 'no route'}`)
    console.log(`    ${r.position.fitsUnder === null ? 'Wider than the 10% door' : `Fits the ${r.position.fitsUnder * 100}% door`}; ${r.position.volumeDays === null ? '' : `${r.position.volumeDays.toFixed(2)} days of 24h volume`}`)
  }
  console.log(`  Data: ${r.sources.market}, ${r.sources.quotes}. ${r.at}`)
}

if (mode === 'token' && target) {
  const size = flag('size')
  const report = await exitDoor(target, { coingecko: cg, jupiter: jup, positionUsd: size ? Number(size) : undefined })
  if (json) console.log(JSON.stringify(report, null, 2))
  else print(report)
} else if (mode === 'wallet' && target) {
  const positions = await walletPositions(target, cg, { rpcUrl: process.env.SOLANA_RPC_URL || undefined })
  const top = positions.filter((p) => p.mint !== 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v').slice(0, 5)
  const reports = []
  for (const position of top) reports.push(await exitDoor(position.mint, { coingecko: cg, jupiter: jup, positionUsd: position.valueUsd, trendPools: 1 }))
  if (json) console.log(JSON.stringify(reports, null, 2))
  else {
    console.log(`Wallet ${target}: ${positions.length} priced positions, checking the ${reports.length} largest`)
    for (const report of reports) print(report)
  }
} else {
  console.log('Usage:\n  npm run door -- token <mint> [--size 50000] [--json]\n  npm run door -- wallet <address> [--json]')
  process.exitCode = 1
}

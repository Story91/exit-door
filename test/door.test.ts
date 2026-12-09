import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CoinGeckoOnchain } from '../src/coingecko.ts'
import { dailyDepth } from '../src/door.ts'
import { JupiterQuotes } from '../src/jupiter.ts'
import { isSolanaAddress, walletPositions } from '../src/wallet.ts'

const DAY = 86_400

test('dailyDepth turns hourly candles into USD per 1% move, using the median hour', () => {
  // 24 hours on one day: each hour moves 1% on $10,000 except one wild hour.
  const candles = Array.from({ length: 24 }, (_, h) => {
    const wild = h === 5
    return [DAY * 10 + h * 3600, 1, 1, 1, wild ? 1.5 : Math.exp(0.01), 10_000] as [number, number, number, number, number, number]
  })
  const depth = dailyDepth(candles)
  assert.equal(depth.size, 1)
  const value = depth.get(DAY * 10)!
  // Median |r|/V = 0.01/10000, so 1% moves on about $10,000; the wild hour does not change it.
  assert.ok(Math.abs(value - 10_000) < 1, `got ${value}`)
})

test('dailyDepth skips days with fewer than six usable hours', () => {
  const candles = Array.from({ length: 4 }, (_, h) => [DAY * 3 + h * 3600, 1, 1, 1, 1.01, 500] as [number, number, number, number, number, number])
  assert.equal(dailyDepth(candles).size, 0)
})

/** A fake Jupiter with a constant-product pool holding $1M of the token: loss = size / (1M + size). */
const fakeJupiter = (): JupiterQuotes => new JupiterQuotes({
  minGapMs: 0,
  fetchImpl: (async (input: string | URL) => {
    const url = new URL(String(input))
    const tokens = Number(url.searchParams.get('amount')) / 1e6
    const sizeUsd = tokens * 2 // price $2, 6 decimals
    const out = sizeUsd * (1 - sizeUsd / (1_000_000 + sizeUsd))
    return new Response(JSON.stringify({ outAmount: String(Math.round(out * 1e6)), routePlan: [{ swapInfo: { label: 'Fake' } }] }))
  }) as typeof fetch
})

test('exitLadder finds the largest sell within each loss threshold', async () => {
  const { steps, quotes } = await fakeJupiter().exitLadder('Mint1111111111111111111111111111111111111111', 6, 2, [0.01, 0.05], 5_000_000)
  // size / (1M + size) = t  =>  size = t * 1M / (1 - t): about $10,101 at 1% and $52,632 at 5%.
  const at1 = steps.find((s) => s.threshold === 0.01)!.maxSizeUsd
  const at5 = steps.find((s) => s.threshold === 0.05)!.maxSizeUsd
  assert.ok(at1 <= 10_101 && at1 > 10_101 / 1.08, `1%: ${at1}`)
  assert.ok(at5 <= 52_632 && at5 > 52_632 / 1.08, `5%: ${at5}`)
  assert.ok(quotes.length > 0 && quotes.every((q, i) => i === 0 || q.sizeUsd >= quotes[i - 1]!.sizeUsd))
})

test('walletPositions sums token accounts, prices them and drops dust', async () => {
  const owner = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('token_price')) {
      return new Response(JSON.stringify({ data: { attributes: { token_prices: { MintA: '2', MintB: '0.0001' } } } }))
    }
    const body = JSON.parse(String(init?.body))
    const program = body.params[1].programId as string
    const accounts = program.startsWith('Tokenkeg')
      ? [{ mint: 'MintA', ui: 100 }, { mint: 'MintA', ui: 50 }, { mint: 'MintB', ui: 10 }]
      : []
    return new Response(JSON.stringify({ result: { value: accounts.map((a) => ({ account: { data: { parsed: { info: { mint: a.mint, tokenAmount: { uiAmount: a.ui } } } } } })) } }))
  }) as typeof fetch
  const cg = new CoinGeckoOnchain({ fetchImpl, minGapMs: 0 })
  const positions = await walletPositions(owner, cg, { fetchImpl })
  assert.deepEqual(positions, [{ mint: 'MintA', amount: 150, priceUsd: 2, valueUsd: 300 }])
})

test('isSolanaAddress accepts base58 addresses only', () => {
  assert.equal(isSolanaAddress('9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'), true)
  assert.equal(isSolanaAddress('0x83C6000000000000000000000000000000001E83'), false)
})

/**
 * A Solana wallet's token positions, valued in USD: token accounts from a Solana RPC (SPL Token and Token-2022),
 * prices from CoinGecko onchain. Read-only: a public address, no wallet connection, no signing.
 */
import type { CoinGeckoOnchain } from './coingecko.ts'

const TOKEN_PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']
export const PUBLIC_RPC = 'https://api.mainnet-beta.solana.com'

export interface WalletPosition {
  mint: string
  amount: number
  priceUsd: number
  valueUsd: number
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
export const isSolanaAddress = (value: string): boolean => BASE58.test(value)

export async function walletPositions(owner: string, cg: CoinGeckoOnchain, options: { rpcUrl?: string; fetchImpl?: typeof fetch; minValueUsd?: number } = {}): Promise<WalletPosition[]> {
  if (!isSolanaAddress(owner)) throw new Error('That is not a Solana address')
  const fetchImpl = options.fetchImpl ?? fetch
  const balances = new Map<string, number>()
  for (const programId of TOKEN_PROGRAMS) {
    const response = await fetchImpl(options.rpcUrl ?? PUBLIC_RPC, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [owner, { programId }, { encoding: 'jsonParsed' }] })
    })
    if (!response.ok) throw new Error(`Solana RPC answered ${response.status}`)
    const body = await response.json() as { error?: { message?: string }; result?: { value?: Array<{ account: { data: { parsed: { info: { mint: string; tokenAmount: { uiAmount: number | null } } } } } }> } }
    if (body.error) throw new Error(`Solana RPC: ${body.error.message ?? 'error'}`)
    for (const entry of body.result?.value ?? []) {
      const info = entry.account.data.parsed.info
      const amount = info.tokenAmount.uiAmount ?? 0
      if (amount > 0) balances.set(info.mint, (balances.get(info.mint) ?? 0) + amount)
    }
  }
  const mints = [...balances.keys()]
  const prices = await cg.tokenPrices('solana', mints)
  return mints
    .map((mint) => {
      const amount = balances.get(mint) ?? 0
      const priceUsd = prices.get(mint) ?? 0
      return { mint, amount, priceUsd, valueUsd: amount * priceUsd }
    })
    .filter((position) => position.valueUsd >= (options.minValueUsd ?? 25))
    .sort((a, b) => b.valueUsd - a.valueUsd)
}

# PollChain — voting on Stellar (Soroban)

A decentralized voting/polling dApp, ported from an original Ethereum/Solidity
spec to Stellar's Soroban smart-contract platform. Functional scope matches
the original brief; the underlying stack does not, because Solidity/Hardhat/
Ethers.js/MetaMask don't run on Stellar. See "Design Decisions & Tradeoffs"
below for what changed and why.

## Project structure

```
pollchain/
  contracts/pollchain/     Soroban smart contract (Rust)
    src/lib.rs              Contract logic
    src/test.rs              Test suite
    Cargo.toml
  scripts/
    deploy.sh                Build + deploy to Stellar Testnet
  frontend/                  React + TypeScript + Tailwind
    src/lib/contract.ts       Contract call wrapper (Stellar SDK)
    src/hooks/useWallet.ts    Freighter connection hook
    src/components/           WalletConnect, CreatePollForm, PollList, PollView
    src/App.tsx
```

## Setup

### 1. Smart contract

```bash
# One-time tooling setup
rustup target add wasm32-unknown-unknown
cargo install --locked stellar-cli

# Create and fund a deployer identity on testnet
stellar keys generate deployer --network testnet --fund

# Run tests
cd contracts/pollchain
cargo test

# Build + deploy (from repo root)
cd ../..
./scripts/deploy.sh
```

`deploy.sh` prints a contract ID — copy it into `frontend/.env`.

### 2. Frontend

```bash
cd frontend
cp .env.example .env   # then paste in your deployed contract ID
npm install
npm run dev
```

You'll also need the [Freighter](https://freighter.app) browser extension,
switched to Testnet, with a funded testnet account (Freighter has a built-in
"Fund with Friendbot" option).

## Functional scope (matches original brief)

1. Create a ballot: question, 2–10 options, a voting window, and eligibility
   — open to anyone, or a whitelist of specific addresses.
2. Each eligible wallet can vote exactly once per ballot.
3. Votes are immutable and publicly verifiable on-chain (anyone can call
   `get_poll` / `get_results` — no auth required for reads).
4. The ballot's creator can end it early.
5. Many concurrent ballots, tracked by an incrementing `poll_id` (see design
   note below on why this isn't a Solidity-style factory).
6. Live vote counts, queryable any time; `ended` flips permanently once
   closed (by deadline or manually).
7. On-chain events (`created`, `voted`, `ended`) are published for each
   action — an indexer or subgraph-equivalent could subscribe to these
   instead of polling, though the frontend here polls for simplicity.

## Design Decisions & Tradeoffs

**Single contract instead of a factory-per-poll.** The original spec asked
for a Solidity-style factory that deploys a new `Poll.sol` instance per poll.
Soroban's idiomatic pattern is different: deploying a fresh WASM contract per
poll is unusual and costly. Instead, `PollChain` is one contract that stores
many polls in persistent storage, keyed by `poll_id`. This still satisfies
"support multiple concurrent polls, independently queryable" — it's a
different mechanism for the same guarantee, not a missing feature.

**Access control via `require_auth`, not an Ownable pattern.** Soroban has a
native authorization primitive: `address.require_auth()` cryptographically
verifies that the specific `Address` passed into the call actually authorized
this invocation — the direct equivalent of (and stricter than) checking
`msg.sender` in Solidity. There's no `Ownable` import to reach for; instead,
each poll stores its own `admin: Address`, set at creation, and `end_poll`
checks `poll.admin == caller` after `caller.require_auth()`. This is also why
there's no `tx.origin`-equivalent footgun to avoid — Soroban's auth model
doesn't have that failure mode.

**Double-vote protection via a dedicated storage entry, not an array scan.**
`Voted(poll_id, voter)` is its own storage key; checking `has()` on it is a
single storage read regardless of how many people have voted, mirroring the
"mapping-based check, not array iteration" requirement from the original
spec.

**No reentrancy guard.** Soroban's storage model and cross-contract call
semantics don't share Solidity's checks-effects-interactions reentrancy
hazard in the same way for a contract with no token transfers or external
calls in its voting path (this contract makes none). If you extend PollChain
to move value — e.g., staking to vote, or paying out a prize to a winning
option — revisit this and consider Soroban's `Env::current_contract_address()`
call-depth patterns at that point.

**Custom `Error` enum instead of `require()` strings.** Soroban functions
return `Result<T, Error>` with a `#[contracterror]` enum. This is the
gas/fee-optimization analogue of "prefer custom errors over require strings"
from the original spec — enum variants are cheap `u32` codes rather than
strings written to the transaction result.

**"Gas" reframed as storage footprint.** Soroban doesn't meter execution the
way the EVM does. Cost is driven mainly by ledger *storage footprint* (how
many entries a call reads/writes, and their size) plus CPU instructions.
Comments in `lib.rs` flag footprint per function instead of gas estimates.

**Manual ScVal encoding in the frontend, not generated bindings.** Stellar's
CLI can generate a fully-typed TypeScript client from a deployed contract's
on-chain spec (`stellar contract bindings typescript`). That's the
production-correct approach and is documented in `deploy.sh`'s output. This
repo ships a manual wrapper (`src/lib/contract.ts`) instead, so the frontend
is usable immediately after your first deploy, without a second codegen step
mid-hackathon. Swap it for generated bindings once you're past the demo.

## Known Limitations (read before you build)

This was written in a sandboxed environment **without network access** — no
`cargo build`, `cargo test`, or `npm install` were run against real
dependency registries, and no code here has touched a live Stellar network.
Treat this as a strong, carefully-reasoned starting point, not
pre-verified working code. Specifically worth double-checking:

- **`soroban-sdk` version.** Pinned to `22.0.0` in `Cargo.toml` — check
  [crates.io/crates/soroban-sdk](https://crates.io/crates/soroban-sdk) for
  the current release before your first `cargo build`.
- **`@stellar/stellar-sdk` RPC namespace.** This package has renamed its RPC
  client across versions (`SorobanRpc` → `rpc`). `contract.ts` uses `rpc`;
  if that import fails, check the installed version's changelog.
- **Enum decoding in `contract.ts`.** `decodeEligibility()` guesses at how
  `scValToNative` represents the Rust `EligibilityMode` enum. This is the
  single most likely thing to need a tweak — generating typed bindings (see
  above) sidesteps it entirely by deriving the correct shape from the
  contract's actual spec.
- **Whitelist size.** Whitelists are stored inline on the `Poll` struct.
  Fine at hackathon scale; for large whitelists, move to a separate
  `(poll_id, address) -> bool` map so voting doesn't read/write the whole
  list every time.

## Next Steps / Production Hardening

- **Audit.** Get the contract reviewed before handling anything with real
  value — this has not been audited.
- **Storage TTL / rent management.** Persistent entries need their TTL
  extended periodically or they expire ("archive") on Stellar. The contract
  bumps TTL on write, but a long-lived poll with no new votes near its
  threshold could still lapse — add an explicit `bump_ttl` admin call, or a
  keeper/cron job, for production use.
- **Vote front-running / MEV.** Votes are visible in the mempool before
  confirmation, same class of issue as public EVM voting. For sensitive
  votes, look at commit-reveal voting or a ZK-based private-vote scheme —
  Stellar's ecosystem has active ZK tooling (Circom/Noir on Soroban) worth
  building on top of this contract.
- **Rate-limiting poll creation.** Currently anyone can call `create_poll`
  freely. Consider a creation fee, a stake requirement, or an allowlist of
  approved creators depending on your use case.
- **Generated TypeScript bindings.** Replace the manual `contract.ts`
  wrapper with `stellar contract bindings typescript` output once deployed,
  per the note above.
- **Indexer for `PollList`.** The frontend currently reads every poll by ID
  on each load (`0..poll_count`). Fine for a hackathon demo; for many polls,
  subscribe to the `created`/`voted`/`ended` events via an indexer instead
  of enumerating on-chain.

## Acceptance criteria

- [ ] `cd contracts/pollchain && cargo test` — all tests pass
- [ ] `./scripts/deploy.sh` — prints a working contract ID on testnet
- [ ] `cd frontend && npm run dev` — connect Freighter, create a ballot,
      vote on it, see live results update

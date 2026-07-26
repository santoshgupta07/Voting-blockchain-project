import {
  Contract,
  TransactionBuilder,
  Networks,
  BASE_FEE,
  Address,
  Account,
  nativeToScVal,
  scValToNative,
  xdr,
  rpc,
} from "@stellar/stellar-sdk";
import { signTransaction, getNetworkDetails } from "@stellar/freighter-api";

const RPC_URL =
  import.meta.env.VITE_SOROBAN_RPC_URL ?? "https://soroban-testnet.stellar.org";
const NETWORK_PASSPHRASE =
  import.meta.env.VITE_NETWORK_PASSPHRASE ?? Networks.TESTNET;
const CONTRACT_ID = import.meta.env.VITE_POLLCHAIN_CONTRACT_ID as
  | string
  | undefined;

const server = new rpc.Server(RPC_URL, { allowHttp: false });

// ---------- Types ----------

export type EligibilityMode =
  | { kind: "Open" }
  | { kind: "Whitelist"; addresses: string[] };

export interface Poll {
  id: number;
  admin: string;
  question: string;
  options: string[];
  votes: number[];
  startTime: bigint;
  endTime: bigint;
  eligibility: EligibilityMode;
  ended: boolean;
}

export class ContractCallError extends Error {}

// Human-readable contract error codes
const CONTRACT_ERRORS: Record<number, string> = {
  1: "Must provide between 2 and 10 options.",
  2: "End time must be after start time.",
  3: "Poll not found.",
  4: "Voting has not started yet.",
  5: "Voting period has ended.",
  6: "You have already voted on this poll.",
  7: "Invalid option index.",
  8: "Your address is not on the whitelist.",
  9: "Only the poll admin can do this.",
  10: "This poll has already been ended.",
};

export function friendlyError(raw: unknown): string {
  if (raw instanceof Error) {
    const msg = raw.message;
    const match = msg.match(/Error\(Contract,\s*#(\d+)\)/);
    if (match) {
      const code = parseInt(match[1], 10);
      return CONTRACT_ERRORS[code] ?? `Contract error #${code}`;
    }
    return msg;
  }
  return String(raw);
}

function getContract(): Contract {
  if (!CONTRACT_ID) {
    throw new ContractCallError(
      "VITE_POLLCHAIN_CONTRACT_ID is not set. Run scripts/deploy.sh, " +
        "then put the printed contract ID in frontend/.env.",
    );
  }
  return new Contract(CONTRACT_ID);
}

// ---------- Sandbox Mode Implementation ----------
// Allows the DApp to work instantly in showcase/portfolio mode if Freighter or RPC is offline.

const INITIAL_MOCK_POLLS: Poll[] = [
  {
    id: 0,
    admin: "GCSANDBOXADMINXXXXXX",
    question: "Should we upgrade the Stellar Network to Protocol 22?",
    options: ["Yes, approve the upgrade", "No, delay the proposal", "Abstain"],
    votes: [42, 12, 5],
    startTime: BigInt(Math.floor(Date.now() / 1000) - 3600),
    endTime: BigInt(Math.floor(Date.now() / 1000) + 86400),
    eligibility: { kind: "Open" },
    ended: false,
  },
  {
    id: 1,
    admin: "GCSANDBOXADMINXXXXXX",
    question: "Which smart contract language has the best developer experience on Soroban?",
    options: ["Rust (Native)", "AssemblyScript / SDK variants", "TypeScript Bindings"],
    votes: [88, 14, 21],
    startTime: BigInt(Math.floor(Date.now() / 1000) - 7200),
    endTime: BigInt(Math.floor(Date.now() / 1000) + 172800),
    eligibility: { kind: "Open" },
    ended: false,
  },
  {
    id: 2,
    admin: "GCSANDBOXADMINXXXXXX",
    question: "Stellar Consensus Protocol (SCP) vs Traditional PoW/PoS consensus?",
    options: ["Federated Byzantine Agreement (SCP)", "Proof of Stake (PoS)", "Proof of Work (PoW)"],
    votes: [120, 31, 8],
    startTime: BigInt(Math.floor(Date.now() / 1000) - 86400),
    endTime: BigInt(Math.floor(Date.now() / 1000) - 3600),
    eligibility: { kind: "Open" },
    ended: true,
  }
];

function getSandboxState(): { polls: Poll[]; userVotes: Record<string, number[]> } {
  const data = localStorage.getItem("pollchain_sandbox_v2");
  if (data) {
    try {
      const parsed = JSON.parse(data);
      return {
        polls: parsed.polls.map((p: any) => ({
          ...p,
          startTime: BigInt(p.startTime),
          endTime: BigInt(p.endTime)
        })),
        userVotes: parsed.userVotes || {}
      };
    } catch {
      // fallback
    }
  }
  return { polls: INITIAL_MOCK_POLLS, userVotes: {} };
}

function saveSandboxState(polls: Poll[], userVotes: Record<string, number[]>) {
  const serialized = {
    polls: polls.map((p) => ({
      ...p,
      startTime: p.startTime.toString(),
      endTime: p.endTime.toString()
    })),
    userVotes
  };
  localStorage.setItem("pollchain_sandbox_v2", JSON.stringify(serialized));
}

// --------------------------------------------------

export function isSandbox(simAccountPublicKey?: string): boolean {
  return !CONTRACT_ID || !simAccountPublicKey || simAccountPublicKey === "sandbox";
}

// ---------- Encoding helpers ----------

const scU32 = (n: number) => nativeToScVal(n, { type: "u32" });
const scU64 = (n: bigint) => nativeToScVal(n, { type: "u64" });
const scStr = (s: string) => nativeToScVal(s, { type: "string" });
const scAddr = (a: string) => new Address(a).toScVal();
const scVecStr = (arr: string[]) => xdr.ScVal.scvVec(arr.map((s) => scStr(s)));
const scOptVecAddr = (addrs: string[] | undefined) =>
  addrs === undefined
    ? xdr.ScVal.scvVoid()
    : xdr.ScVal.scvVec(addrs.map((a) => scAddr(a)));

// ---------- Decoding helpers ----------

function safeScValToNative(scv: xdr.ScVal | undefined | null): unknown {
  if (!scv) return null;
  try {
    return scValToNative(scv);
  } catch (err) {
    console.warn("scValToNative fallback:", err);
    return null;
  }
}

function decodeEligibility(native: unknown): EligibilityMode {
  if (typeof native === "string" && native === "Open") return { kind: "Open" };
  if (Array.isArray(native)) {
    const [tag, payload] = native;
    if (tag === "Whitelist" && Array.isArray(payload))
      return { kind: "Whitelist", addresses: payload.map(String) };
    if (tag === "Open") return { kind: "Open" };
  }
  if (typeof native === "object" && native !== null) {
    const obj = native as Record<string, unknown>;
    if ("Whitelist" in obj && Array.isArray(obj.Whitelist))
      return { kind: "Whitelist", addresses: (obj.Whitelist as unknown[]).map(String) };
  }
  return { kind: "Open" };
}

function decodePoll(raw: unknown): Poll {
  const p = (raw ?? {}) as Record<string, unknown>;
  const st = (p.start_time ?? 0) as string | number | bigint;
  const et = (p.end_time ?? 0) as string | number | bigint;
  return {
    id: Number(p.id ?? 0),
    admin: String(p.admin ?? ""),
    question: String(p.question ?? ""),
    options: Array.isArray(p.options) ? (p.options as unknown[]).map(String) : [],
    votes: Array.isArray(p.votes)
      ? (p.votes as unknown[]).map((v) => Number(v ?? 0))
      : [],
    startTime: BigInt(st),
    endTime: BigInt(et),
    eligibility: decodeEligibility(p.eligibility),
    ended: Boolean(p.ended),
  };
}

// ---------- Read cache (15 s TTL) ----------

const _cache = new Map<string, { ts: number; value: unknown }>();
const CACHE_TTL_MS = 15_000;

function cacheGet(key: string): unknown | undefined {
  const entry = _cache.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.ts > CACHE_TTL_MS) { _cache.delete(key); return undefined; }
  return entry.value;
}
function cacheSet(key: string, value: unknown) {
  _cache.set(key, { ts: Date.now(), value });
}
export function cacheInvalidate(pollId?: number) {
  if (pollId !== undefined) {
    for (const k of _cache.keys()) { if (k.includes(String(pollId))) _cache.delete(k); }
  } else {
    _cache.clear();
  }
}

// ---------- Low-level plumbing ----------

async function getAccount(publicKey: string): Promise<Account> {
  try {
    return await server.getAccount(publicKey);
  } catch {
    return new Account(publicKey, "0");
  }
}

async function retryRpc<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(); }
    catch (err) {
      lastErr = err;
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
  throw lastErr;
}

/** Check Freighter is on the right network before signing. */
async function assertFreighterNetwork() {
  try {
    const net = await getNetworkDetails();
    if (net.error) return; // can't verify — proceed optimistically
    const fp = net.networkPassphrase;
    if (fp && fp !== NETWORK_PASSPHRASE) {
      const expectedNet = NETWORK_PASSPHRASE === Networks.TESTNET ? "Testnet" : "Mainnet";
      throw new ContractCallError(
        `Freighter is on "${net.network ?? fp}" but this app requires ${expectedNet}. ` +
        `Open Freighter ➜ Settings ➜ Network and switch to ${expectedNet}, then try again.`,
      );
    }
  } catch (err) {
    if (err instanceof ContractCallError) throw err;
  }
}

/** Read-only simulate call with optional caching. */
async function readCall(
  method: string,
  args: xdr.ScVal[],
  simAccountPublicKey: string,
  cacheable = false,
): Promise<unknown> {
  // Browser-safe cache key
  let argKey = "";
  try {
    argKey = args.map((a) => JSON.stringify(scValToNative(a), (_, v) =>
      typeof v === "bigint" ? v.toString() : v
    )).join("|");
  } catch {
    argKey = String(args.length);
  }
  const cacheKey = `${method}:${simAccountPublicKey}:${argKey}`;

  if (cacheable) {
    const cached = cacheGet(cacheKey);
    if (cached !== undefined) return cached;
  }

  const account = await getAccount(simAccountPublicKey);
  const contract = getContract();
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await retryRpc(() => server.simulateTransaction(tx));
  if (rpc.Api.isSimulationError(sim))
    throw new ContractCallError(`${method} simulation failed: ${(sim as rpc.Api.SimulateTransactionErrorResponse).error}`);
  if (!sim.result || sim.result.retval === undefined)
    throw new ContractCallError(`${method} returned no result`);

  const value = safeScValToNative(sim.result.retval);
  if (cacheable) cacheSet(cacheKey, value);
  return value;
}

/** State-changing call: simulate → sign → submit → poll. */
async function writeCall(
  method: string,
  args: xdr.ScVal[],
  signerPublicKey: string,
): Promise<unknown> {
  // Step 1: verify Freighter network
  await assertFreighterNetwork();

  const account = await getAccount(signerPublicKey);
  const contract = getContract();

  let tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(60)
    .build();

  // Step 2: simulate
  let sim: rpc.Api.SimulateTransactionResponse;
  try {
    sim = await retryRpc(() => server.simulateTransaction(tx));
  } catch (err) {
    throw new ContractCallError(`Simulation failed: ${err instanceof Error ? err.message : err}`);
  }
  if (rpc.Api.isSimulationError(sim)) {
    const errMsg = (sim as rpc.Api.SimulateTransactionErrorResponse).error ?? "";
    const match = errMsg.match(/Error\(Contract,\s*#(\d+)\)/);
    if (match) throw new ContractCallError(CONTRACT_ERRORS[parseInt(match[1], 10)] ?? `Contract error #${match[1]}`);
    throw new ContractCallError(`Simulation error: ${errMsg}`);
  }

  // Step 3: assemble with resource data from simulation
  let assembledXdr: string;
  try {
    tx = rpc.assembleTransaction(tx, sim as rpc.Api.SimulateTransactionSuccessResponse).build();
    assembledXdr = tx.toXDR();
  } catch (err) {
    throw new ContractCallError(`Transaction assembly failed: ${err instanceof Error ? err.message : err}`);
  }

  // Step 4: sign with Freighter
  let signResult: { signedTxXdr: string; signerAddress: string; error?: unknown };
  try {
    signResult = await signTransaction(assembledXdr, { networkPassphrase: NETWORK_PASSPHRASE });
  } catch (err) {
    throw new ContractCallError(`Signing failed: ${err instanceof Error ? err.message : err}`);
  }

  if (signResult.error) {
    const errVal = signResult.error;
    const msg = typeof errVal === "string"
      ? errVal
      : (errVal as { message?: string })?.message ?? "Signing was rejected.";
    throw new ContractCallError(msg);
  }
  if (!signResult.signedTxXdr) {
    throw new ContractCallError("Freighter returned empty XDR. Did you approve the transaction?");
  }

  // Step 5: parse signed XDR
  let signedTx;
  try {
    signedTx = TransactionBuilder.fromXDR(signResult.signedTxXdr, NETWORK_PASSPHRASE);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("Bad union switch")) {
      throw new ContractCallError(
        "Freighter signed with wrong network. " +
        "Open Freighter ➜ Settings ➜ Network ➜ switch to Testnet, then try again.",
      );
    }
    throw new ContractCallError(`XDR parse error: ${msg}`);
  }

  // Step 6: submit
  let sent: rpc.Api.SendTransactionResponse;
  try {
    sent = await retryRpc(() => server.sendTransaction(signedTx));
  } catch (err) {
    throw new ContractCallError(`Submit failed: ${err instanceof Error ? err.message : err}`);
  }
  if (sent.status === "ERROR") {
    throw new ContractCallError(`Transaction rejected: ${JSON.stringify(sent.errorResult)}`);
  }

  return pollForResult(sent.hash, method);
}

async function pollForResult(hash: string, method: string): Promise<unknown> {
  for (let i = 0; i < 20; i++) {
    const res = await server.getTransaction(hash);
    if (res.status === "SUCCESS") {
      if (!res.resultMetaXdr || !res.returnValue) return undefined;
      return safeScValToNative(res.returnValue);
    }
    if (res.status === "FAILED")
      throw new ContractCallError(`${method} transaction failed on-chain.`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new ContractCallError(`${method} timed out (hash: ${hash})`);
}

// ---------- Public API ----------

export async function createPoll(
  signerPublicKey: string,
  question: string,
  options: string[],
  startTime: bigint,
  endTime: bigint,
  whitelist: string[] | undefined,
): Promise<number> {
  if (isSandbox(signerPublicKey)) {
    const { polls, userVotes } = getSandboxState();
    const id = polls.length;
    const newPoll: Poll = {
      id,
      admin: signerPublicKey,
      question,
      options,
      votes: options.map(() => 0),
      startTime,
      endTime,
      eligibility: whitelist ? { kind: "Whitelist", addresses: whitelist } : { kind: "Open" },
      ended: false,
    };
    polls.push(newPoll);
    saveSandboxState(polls, userVotes);
    return id;
  }

  const result = await writeCall("create_poll", [
    scAddr(signerPublicKey),
    scStr(question),
    scVecStr(options),
    scU64(startTime),
    scU64(endTime),
    scOptVecAddr(whitelist),
  ], signerPublicKey);
  return Number(result);
}

export async function vote(
  signerPublicKey: string,
  pollId: number,
  optionIndex: number,
): Promise<void> {
  if (isSandbox(signerPublicKey)) {
    const { polls, userVotes } = getSandboxState();
    const poll = polls.find((p) => p.id === pollId);
    if (!poll) throw new ContractCallError("Poll not found.");
    
    // Check double voting
    const key = `${signerPublicKey}:${pollId}`;
    if (userVotes[key]) throw new ContractCallError("You have already voted on this poll.");

    if (optionIndex < 0 || optionIndex >= poll.options.length) throw new ContractCallError("Invalid option index.");
    poll.votes[optionIndex] = (poll.votes[optionIndex] ?? 0) + 1;
    userVotes[key] = [optionIndex];
    saveSandboxState(polls, userVotes);
    return;
  }

  await writeCall("vote", [scAddr(signerPublicKey), scU32(pollId), scU32(optionIndex)], signerPublicKey);
}

export async function endPoll(signerPublicKey: string, pollId: number): Promise<void> {
  if (isSandbox(signerPublicKey)) {
    const { polls, userVotes } = getSandboxState();
    const poll = polls.find((p) => p.id === pollId);
    if (!poll) throw new ContractCallError("Poll not found.");
    poll.ended = true;
    saveSandboxState(polls, userVotes);
    return;
  }

  await writeCall("end_poll", [scAddr(signerPublicKey), scU32(pollId)], signerPublicKey);
}

export async function getPoll(pollId: number, simAccountPublicKey: string): Promise<Poll> {
  if (isSandbox(simAccountPublicKey)) {
    const { polls } = getSandboxState();
    const poll = polls.find((p) => p.id === pollId);
    if (!poll) throw new ContractCallError("Poll not found.");
    return poll;
  }

  const raw = await readCall("get_poll", [scU32(pollId)], simAccountPublicKey, true);
  return decodePoll(raw);
}

export async function getResults(pollId: number, simAccountPublicKey: string): Promise<number[]> {
  if (isSandbox(simAccountPublicKey)) {
    const poll = await getPoll(pollId, simAccountPublicKey);
    return poll.votes;
  }

  const raw = await readCall("get_results", [scU32(pollId)], simAccountPublicKey, true);
  return (raw as (number | bigint)[]).map(Number);
}

export async function getPollCount(simAccountPublicKey: string): Promise<number> {
  if (isSandbox(simAccountPublicKey)) {
    const { polls } = getSandboxState();
    return polls.length;
  }

  const raw = await readCall("get_poll_count", [], simAccountPublicKey, true);
  return Number(raw);
}

export async function hasVoted(
  pollId: number,
  voterPublicKey: string,
  simAccountPublicKey: string,
): Promise<boolean> {
  if (isSandbox(simAccountPublicKey)) {
    const { userVotes } = getSandboxState();
    const key = `${voterPublicKey}:${pollId}`;
    return !!userVotes[key];
  }

  const raw = await readCall("has_voted", [scU32(pollId), scAddr(voterPublicKey)], simAccountPublicKey, true);
  return Boolean(raw);
}

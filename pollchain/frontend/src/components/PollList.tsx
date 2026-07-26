import { useEffect, useState } from "react";
import { getPoll, getPollCount, Poll, friendlyError } from "../lib/contract";

interface Props {
  simAccountPublicKey: string;
  selectedId: number | null;
  onSelect: (id: number) => void;
  refreshKey: number;
  filter?: "all" | "live" | "ended";
}

function getStatus(poll: Poll): "live" | "ended" | "upcoming" {
  const now = BigInt(Math.floor(Date.now() / 1000));
  if (poll.ended || now > poll.endTime) return "ended";
  if (now < poll.startTime) return "upcoming";
  return "live";
}

function StatusBadge({ status }: { status: "live" | "ended" | "upcoming" }) {
  if (status === "live") return (
    <span className="inline-flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded-full bg-gold/10 text-gold border border-gold/30 live-badge">
      <span className="w-1.5 h-1.5 rounded-full bg-gold inline-block animate-pulse" />
      Live
    </span>
  );
  if (status === "ended") return (
    <span className="inline-flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded-full bg-red-900/40 text-red-300 border border-red-800/40">
      <span className="w-1.5 h-1.5 rounded-full bg-red-400 inline-block" />
      Ended
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded-full bg-starlight/10 text-starlight border border-starlight/20">
      <span className="w-1.5 h-1.5 rounded-full bg-starlight inline-block" />
      Upcoming
    </span>
  );
}

function SkeletonCard() {
  return (
    <div className="rounded-xl px-4 py-3 border border-ink-line bg-ink-soft/50">
      <div className="skeleton h-4 rounded w-3/4 mb-3" />
      <div className="skeleton h-3 rounded w-1/2" />
    </div>
  );
}

export function PollList({
  simAccountPublicKey,
  selectedId,
  onSelect,
  refreshKey,
  filter = "all",
}: Props) {
  const [polls, setPolls] = useState<Poll[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const count = await getPollCount(simAccountPublicKey);
        const ids = Array.from({ length: count }, (_, i) => i).reverse();
        const fetched = await Promise.all(
          ids.map((id) => getPoll(id, simAccountPublicKey)),
        );
        if (!cancelled) setPolls(fetched);
      } catch (err) {
        if (!cancelled) setError(friendlyError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [simAccountPublicKey, refreshKey]);

  if (loading) {
    return (
      <div className="flex flex-col gap-2">
        <SkeletonCard />
        <SkeletonCard />
        <SkeletonCard />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-900/40 bg-red-900/10 px-4 py-3">
        <p className="text-red-300 text-xs font-mono mb-1">{error}</p>
        <p className="text-starlight/60 text-xs">
          Make sure Freighter is on <strong>Testnet</strong>.
        </p>
      </div>
    );
  }

  // Apply status filter
  const filtered = polls.filter((p) => {
    const status = getStatus(p);
    if (filter === "live" && status !== "live") return false;
    if (filter === "ended" && status !== "ended") return false;
    if (search && !p.question.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div>
      {/* Search */}
      {polls.length > 3 && (
        <div className="mb-3 relative">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ballots…"
            className="w-full text-xs font-mono bg-ink-soft border border-ink-line rounded-lg px-3 py-2 text-starlight placeholder-starlight/40 focus:outline-none focus:border-starlight/50"
          />
          {search && (
            <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-starlight/40 hover:text-starlight">
              ×
            </button>
          )}
        </div>
      )}

      {filtered.length === 0 && (
        <div className="rounded-xl border border-ink-line px-4 py-6 text-center">
          {polls.length === 0 ? (
            <>
              <p className="text-3xl mb-2">🗳️</p>
              <p className="text-starlight text-sm">No ballots yet. Create the first one!</p>
            </>
          ) : (
            <p className="text-starlight/60 text-sm">No ballots match this filter.</p>
          )}
        </div>
      )}

      <ul className="flex flex-col gap-2">
        {filtered.map((poll) => {
          const status = getStatus(poll);
          const totalVotes = poll.votes.reduce((a, b) => a + b, 0);
          const isSelected = poll.id === selectedId;
          return (
            <li key={poll.id}>
              <button
                id={`poll-btn-${poll.id}`}
                onClick={() => onSelect(poll.id)}
                className={`w-full text-left rounded-xl px-4 py-3 border transition-all duration-200 ${
                  isSelected
                    ? "border-gold bg-ink-glow shadow-glow-gold"
                    : "border-ink-line bg-ink-soft/50 hover:border-starlight/50 hover:bg-ink-soft"
                }`}
              >
                <p className="font-display text-sm leading-snug line-clamp-2 text-ink-text mb-2">
                  {poll.question}
                </p>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-starlight/50">
                    {totalVotes} vote{totalVotes !== 1 ? "s" : ""} · #{poll.id}
                  </span>
                  <StatusBadge status={status} />
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

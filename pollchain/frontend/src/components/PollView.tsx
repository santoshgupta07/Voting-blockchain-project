import { useEffect, useRef, useState } from "react";
import { endPoll, getPoll, hasVoted, Poll, vote, friendlyError, cacheInvalidate } from "../lib/contract";
import { CountdownTimer } from "./CountdownTimer";
import { ShareModal } from "./ShareModal";
import { launchConfetti } from "./Confetti";
import { useToast } from "./Toast";

interface Props {
  pollId: number;
  publicKey: string;
  onChanged: () => void;
}

function VoteBar({ pct, isWinner }: { pct: number; isWinner: boolean }) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const id = setTimeout(() => setWidth(pct), 80);
    return () => clearTimeout(id);
  }, [pct]);

  return (
    <span
      aria-hidden
      className={`absolute inset-y-0 left-0 rounded-l vote-bar ${
        isWinner ? "bg-gold/30" : "bg-starlight/15"
      }`}
      style={{ width: `${width}%` }}
    />
  );
}

export function PollView({ pollId, publicKey, onChanged }: Props) {
  const { toast } = useToast();
  const [poll, setPoll] = useState<Poll | null>(null);
  const [voted, setVoted] = useState(false);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [p, v] = await Promise.all([
        getPoll(pollId, publicKey),
        hasVoted(pollId, publicKey, publicKey),
      ]);
      setPoll(p);
      setVoted(v);
    } catch (err) {
      toast(friendlyError(err), "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSelectedOption(null);
    setPoll(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollId]);

  const handleVote = async () => {
    if (selectedOption === null) return;
    setBusy(true);
    try {
      await vote(publicKey, pollId, selectedOption);
      cacheInvalidate(pollId);
      await load();
      onChanged();
      launchConfetti();
      toast("🗳️ Vote cast on-chain! Your voice is recorded forever.", "success");
    } catch (err) {
      toast(friendlyError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const handleEnd = async () => {
    setShowEndConfirm(false);
    setBusy(true);
    try {
      await endPoll(publicKey, pollId);
      cacheInvalidate(pollId);
      await load();
      onChanged();
      toast("Ballot closed on-chain.", "success");
    } catch (err) {
      toast(friendlyError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="glass-card p-6 space-y-4 fade-up">
        <div className="skeleton h-4 rounded w-1/4 mb-1" />
        <div className="skeleton h-7 rounded w-3/4" />
        {[1,2,3].map((i) => (
          <div key={i} className="skeleton h-12 rounded-lg" />
        ))}
      </div>
    );
  }

  if (!poll) return null;

  const now = BigInt(Math.floor(Date.now() / 1000));
  const isOpen = !poll.ended && now >= poll.startTime && now <= poll.endTime;
  const isClosed = poll.ended || now > poll.endTime;
  const totalVotes = poll.votes.reduce((a, b) => a + b, 0);
  const maxVotes = Math.max(...poll.votes, 1);
  const isAdmin = poll.admin === publicKey;
  const winnerIdx = isClosed
    ? poll.votes.indexOf(maxVotes)
    : -1;

  return (
    <div ref={cardRef} className="glass-card p-6 fade-up">
      {/* Header */}
      <div className="flex items-start justify-between mb-1 gap-3">
        <p className="text-xs font-mono text-starlight/60">Ballot #{poll.id}</p>
        <div className="flex items-center gap-2">
          {isOpen && (
            <span className="flex items-center gap-1.5 text-xs font-mono px-2 py-0.5 rounded-full bg-gold/10 text-gold border border-gold/30 live-badge">
              <span className="w-1.5 h-1.5 rounded-full bg-gold inline-block animate-pulse" />
              Live
            </span>
          )}
          {isClosed && (
            <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-red-900/30 text-red-300 border border-red-800/30">
              Closed
            </span>
          )}
          <ShareModal pollId={poll.id} question={poll.question} />
        </div>
      </div>

      <h2 className="font-display text-2xl font-semibold mb-1 text-ink-text">{poll.question}</h2>

      {/* Countdown */}
      {isOpen && (
        <p className="text-xs text-starlight/70 mb-4 flex items-center gap-1.5">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
          </svg>
          Closes in <CountdownTimer endTime={poll.endTime} compact />
        </p>
      )}
      {!isOpen && <div className="mb-4" />}

      {/* Options */}
      <div className="flex flex-col gap-2.5 mb-5">
        {poll.options.map((opt, i) => {
          const count = poll.votes[i] ?? 0;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
          const canPick = isOpen && !voted;
          const isWinner = i === winnerIdx;
          const isSelected = selectedOption === i;

          return (
            <label
              key={i}
              id={`option-${pollId}-${i}`}
              className={`relative overflow-hidden rounded-xl border px-4 py-3 flex items-center justify-between cursor-pointer transition-all duration-200 ${
                canPick
                  ? isSelected
                    ? "border-gold bg-gold/10 shadow-glow-gold"
                    : "border-ink-line hover:border-starlight/50 hover:bg-ink-glow"
                  : isWinner
                  ? "border-gold/50 bg-gold/10"
                  : "border-ink-line"
              }`}
            >
              <VoteBar pct={pct} isWinner={isWinner} />
              <span className="relative flex items-center gap-2.5 text-sm">
                {canPick && (
                  <input
                    type="radio"
                    name={`poll-${pollId}`}
                    checked={isSelected}
                    onChange={() => setSelectedOption(i)}
                    className="accent-gold"
                  />
                )}
                {isWinner && !canPick && (
                  <span title="Winner" className="text-base">👑</span>
                )}
                <span className={isWinner ? "text-gold font-medium" : "text-ink-text"}>
                  {opt}
                </span>
              </span>
              <span className="relative font-mono text-xs text-starlight/70">
                {count} · {pct}%
              </span>
            </label>
          );
        })}
      </div>

      {/* Meta */}
      <p className="text-xs font-mono text-starlight/50 mb-5">
        {totalVotes} vote{totalVotes === 1 ? "" : "s"} ·{" "}
        {poll.eligibility.kind === "Whitelist"
          ? `whitelist (${poll.eligibility.addresses.length} addresses)`
          : "open to anyone"}{" "}
        · admin {poll.admin.slice(0, 6)}…{poll.admin.slice(-4)}
      </p>

      {/* Status messages */}
      {voted && (
        <div className="flex items-center gap-2 text-sm text-gold mb-3 font-medium">
          <span>✓</span> You've voted on this ballot — recorded on-chain.
        </div>
      )}
      {!isOpen && !voted && isClosed && (
        <p className="text-sm text-starlight/60 mb-3">Voting has closed.</p>
      )}
      {!isOpen && !voted && !isClosed && (
        <p className="text-sm text-starlight/60 mb-3">Voting hasn't opened yet.</p>
      )}

      {/* Actions */}
      <div className="flex gap-2">
        {isOpen && !voted && (
          <button
            id={`vote-btn-${pollId}`}
            onClick={handleVote}
            disabled={busy || selectedOption === null}
            className="seal-button flex-1 py-3 rounded-xl bg-gradient-to-r from-gold to-gold-deep text-ink font-semibold text-sm hover:from-gold-light hover:to-gold transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-glow-gold"
          >
            {busy ? "Sealing on-chain…" : "Cast Vote"}
          </button>
        )}
        {isAdmin && !poll.ended && (
          <button
            id={`end-btn-${pollId}`}
            onClick={() => setShowEndConfirm(true)}
            disabled={busy}
            className="px-4 py-3 rounded-xl border border-red-900/50 text-red-300/80 text-sm hover:border-red-700 hover:text-red-300 transition-colors disabled:opacity-40"
          >
            End early
          </button>
        )}
      </div>

      {/* End poll confirmation modal */}
      {showEndConfirm && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4" onClick={() => setShowEndConfirm(false)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative glass-card p-6 max-w-sm w-full fade-up" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-display text-lg text-ink-text mb-2">End this ballot?</h3>
            <p className="text-starlight text-sm mb-5">
              This action is permanent and cannot be undone. The ballot will be closed on-chain and voting will stop immediately.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowEndConfirm(false)}
                className="flex-1 py-2.5 rounded-lg border border-ink-line text-starlight text-sm hover:border-starlight transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleEnd}
                className="flex-1 py-2.5 rounded-lg bg-red-900/80 text-red-200 text-sm font-medium hover:bg-red-800 transition-colors border border-red-800/50"
              >
                Yes, end it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

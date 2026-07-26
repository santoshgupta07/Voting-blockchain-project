import { useEffect, useState } from "react";

interface Props {
  endTime: bigint; // unix seconds
  compact?: boolean;
}

function pad(n: number) { return String(n).padStart(2, "0"); }

export function CountdownTimer({ endTime, compact = false }: Props) {
  const [diff, setDiff] = useState(0);

  useEffect(() => {
    const tick = () => {
      const now = Math.floor(Date.now() / 1000);
      setDiff(Math.max(0, Number(endTime) - now));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [endTime]);

  if (diff <= 0) {
    return (
      <span className={`font-mono ${compact ? "text-xs" : "text-sm"} text-red-400`}>
        Voting closed
      </span>
    );
  }

  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  const isUrgent = diff < 3600; // < 1 hour

  return (
    <span
      className={`font-mono ${compact ? "text-xs" : "text-sm"} ${isUrgent ? "text-red-400 animate-pulse" : "text-starlight"}`}
      title="Time remaining to vote"
    >
      {h > 0 ? `${pad(h)}h ` : ""}{pad(m)}m {pad(s)}s
    </span>
  );
}

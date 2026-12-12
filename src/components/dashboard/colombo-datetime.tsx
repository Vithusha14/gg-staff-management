"use client";

import { useEffect, useState } from "react";

function formatColomboNow() {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date());
}

/** Live Asia/Colombo date + time for shell header. */
export function ColomboDateTime({ className }: { className?: string }) {
  const [label, setLabel] = useState(() => formatColomboNow());

  useEffect(() => {
    const tick = () => setLabel(formatColomboNow());
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <time dateTime={new Date().toISOString()} className={className}>
      {label}
    </time>
  );
}

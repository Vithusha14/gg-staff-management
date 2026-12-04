"use client";

import { useEffect, useState } from "react";

function getColomboTime() {
  return new Intl.DateTimeFormat("en-LK", {
    timeZone: "Asia/Colombo",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date());
}

export function ColomboClock() {
  const [time, setTime] = useState("--:--:--");
  useEffect(() => {
    const timer = window.setInterval(() => setTime(getColomboTime()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <time aria-label="Current time in Sri Lanka" className="font-semibold tabular-nums text-slate-800">
      {time}
      <span className="ml-1.5 text-xs font-medium text-slate-500">Asia/Colombo</span>
    </time>
  );
}

"use client";
import { useEffect, useState } from "react";
export function useClock() {
  const [time, set] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return time;
}
export function remaining(until: string, now: number) {
  const s = Math.max(0, Math.ceil((Date.parse(until) - now) / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

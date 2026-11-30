"use client";

import { useEffect, useState } from "react";
import * as analyticsService from "@/services/analyticsService";

// Polls every 15s while the widget is mounted — frequent enough to feel
// "live" without hammering the API; stops the moment the admin navigates
// away (see the cleanup below), same ignore-flag convention as every other
// fetch-on-mount hook in this app.
const POLL_INTERVAL_MS = 15_000;

export function useActiveVisitors() {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let ignore = false;

    const poll = () => {
      analyticsService
        .getActiveVisitors()
        .then((c) => {
          if (!ignore) setCount(c);
        })
        .catch(() => {
          // Silent — a missed poll tick just leaves the last known count
          // showing, not worth a toast every 15s on a flaky connection.
        });
    };

    poll();
    const interval = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      ignore = true;
      clearInterval(interval);
    };
  }, []);

  return { count };
}

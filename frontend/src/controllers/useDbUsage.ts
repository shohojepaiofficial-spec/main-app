"use client";

import { useEffect, useState } from "react";
import * as dbStatsService from "@/services/dbStatsService";
import { DbUsage } from "@/models";

// MongoDB storage in use for the admin dashboard. `enabled` is the caller's
// permission check; a failed lookup just shows as unavailable.
export function useDbUsage(enabled: boolean) {
  const [dbUsage, setDbUsage] = useState<DbUsage | null>(null);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let ignore = false;
    dbStatsService
      .getDbUsage()
      .then((data) => {
        if (!ignore) setDbUsage(data);
      })
      .catch(() => {
        if (!ignore) setHasError(true);
      });
    return () => {
      ignore = true;
    };
  }, [enabled]);

  return { dbUsage, hasError };
}

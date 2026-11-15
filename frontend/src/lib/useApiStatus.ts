import { useEffect, useState } from "react";
import { api } from "./api";

/** online = API and database answer; degraded = API answers but the database does not; offline = no answer. */
export type ApiStatus = "checking" | "online" | "degraded" | "offline";

const RECHECK_MS = 30_000;

async function check(): Promise<ApiStatus> {
  try {
    await api("/health");
  } catch {
    return "offline";
  }
  try {
    await api("/health/db");
    return "online";
  } catch {
    return "degraded";
  }
}

export function useApiStatus(): ApiStatus {
  const [status, setStatus] = useState<ApiStatus>("checking");
  useEffect(() => {
    let alive = true;
    const run = () => void check().then((s) => alive && setStatus(s));
    run();
    const id = window.setInterval(run, RECHECK_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);
  return status;
}

export const STATUS_LABEL: Record<ApiStatus, string> = {
  checking: "Checking",
  online: "Online",
  degraded: "Database down",
  offline: "Offline",
};

import { useEffect, useState } from "react";
import { apiBaseUrl } from "./authUtil";

/** Public settings served by GET /config (defaults come from backend env vars). */
export interface AppConfig {
  survey: {
    defaultPairsPerSurvey: number;
    defaultClasses: number;
    minClasses: number;
    maxClasses: number;
    minPairs: number;
    maxPairs: number;
  };
  ranking: { defaultAlgorithm: string; algorithms: string[] };
  emailEnabled: boolean;
  uploadMaxMb: number;
}

export const FALLBACK_CONFIG: AppConfig = {
  survey: {
    defaultPairsPerSurvey: 20,
    defaultClasses: 3,
    minClasses: 2,
    maxClasses: 10,
    minPairs: 1,
    maxPairs: 1000,
  },
  ranking: { defaultAlgorithm: "bradley_terry_ranking.py", algorithms: [] },
  emailEnabled: false,
  uploadMaxMb: 5,
};

let cached: Promise<AppConfig> | null = null;

export function fetchConfig(): Promise<AppConfig> {
  if (!cached) {
    cached = fetch(`${apiBaseUrl}/config`)
      .then((r) => (r.ok ? r.json() : FALLBACK_CONFIG))
      .catch(() => {
        cached = null; // retry next time
        return FALLBACK_CONFIG;
      });
  }
  return cached;
}

/** React hook returning the server config (fallback values until loaded). */
export function useAppConfig(): AppConfig {
  const [config, setConfig] = useState<AppConfig>(FALLBACK_CONFIG);
  useEffect(() => {
    let active = true;
    fetchConfig().then((c) => active && setConfig(c));
    return () => {
      active = false;
    };
  }, []);
  return config;
}

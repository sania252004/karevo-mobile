import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { DEFAULT_API_BASE, api, normalizeBaseUrl } from "../services/api";
import type { Emirate, ServiceCategory, SitePage } from "../types/api";

const STORAGE_API_URL = "karevo_garage_api_url";

interface AppContextValue {
  apiBaseUrl: string;
  setApiBaseUrl: (url: string) => Promise<void>;
  home: SitePage | null;
  labels: Record<string, string | boolean>;
  services: ServiceCategory[];
  emirates: Emirate[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  label: (key: string, fallback?: string) => string;
  categoryName: (code: string | null | undefined) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [apiBaseUrl, setApiBaseUrlState] = useState(DEFAULT_API_BASE);
  const [home, setHome] = useState<SitePage | null>(null);
  const [services, setServices] = useState<ServiceCategory[]>([]);
  const [emirates, setEmirates] = useState<Emirate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (baseUrl: string) => {
    setLoading(true);
    setError(null);
    try {
      const [homeData, servicesData, emiratesData] = await Promise.all([
        api.getHome(baseUrl).catch(() => null),
        api.getServices(baseUrl).catch(() => []),
        api.getEmirates(baseUrl).catch(() => []),
      ]);
      setHome(homeData);
      setServices(Array.isArray(servicesData) ? servicesData : []);
      setEmirates(Array.isArray(emiratesData) ? emiratesData : []);
      if (!homeData && !servicesData.length && !emiratesData.length) {
        setError("Unable to connect to the server. Please try again.");
      }
    } catch {
      setError("Unable to connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const initialUrl = DEFAULT_API_BASE;
      if (!active) return;
      setApiBaseUrlState(initialUrl);
      await loadAll(initialUrl);
    })();
    return () => {
      active = false;
    };
  }, [loadAll]);

  const setApiBaseUrl = useCallback(
    async (nextUrl: string) => {
      const clean = normalizeBaseUrl(nextUrl);
      setApiBaseUrlState(clean);
      await AsyncStorage.setItem(STORAGE_API_URL, clean).catch(() => undefined);
      await loadAll(clean);
    },
    [loadAll],
  );

  const labels = useMemo(() => home?.labels ?? {}, [home]);
  const label = useCallback(
    (key: string, fallback = "") => {
      const val = labels[key];
      if (typeof val === "string" && val.trim()) return val.trim();
      return fallback;
    },
    [labels],
  );

  const categoryName = useCallback(
    (code: string | null | undefined) => {
      if (!code) return "";
      const found = services.find((s) => s.code === code);
      return found?.nameEn || code.replace(/_/g, " ");
    },
    [services],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      apiBaseUrl,
      setApiBaseUrl,
      home,
      labels,
      services,
      emirates,
      loading,
      error,
      reload: () => loadAll(apiBaseUrl),
      label,
      categoryName,
    }),
    [apiBaseUrl, setApiBaseUrl, home, labels, services, emirates, loading, error, loadAll, label, categoryName],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

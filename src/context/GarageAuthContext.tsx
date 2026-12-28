import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { type ApiError, api } from "../services/api";
import {
  type GarageRole,
  type OtpChallengeResponse,
  ROLE_RANK,
  type StaffProfile,
  allowedRolesFor,
  highestGarageRole,
} from "../types/api";
import { useApp } from "./AppContext";

const STORAGE_SESSION = "karevo_garage_role_session";
const STORAGE_BRANCHES = "karevo_garage_branches";

export interface StoredGarageSession {
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: number;
  user: StaffProfile;
  activeRole: GarageRole;
  /** Highest role this session was authorized to view (prevents bypassing own-tab OTP via downward login). */
  maxViewRole: GarageRole;
  branchName?: string;
}

export interface BranchSummary {
  key: string;
  name: string;
  userName: string;
  active: boolean;
}

export type SignInResult =
  | { otpRequired: true; challenge: OtpChallengeResponse }
  | { otpRequired: false; user: StaffProfile };

function branchKeyFor(user: StaffProfile): string {
  return user.garageId || user.id;
}

export interface ViewingMember {
  id: string;
  fullName: string;
  role: GarageRole;
}

interface GarageAuthContextValue {
  status: "loading" | "signedOut" | "ready";
  token: string | null;
  user: StaffProfile | null;
  /** The user's real highest role from the backend (cannot be escalated). */
  actualRole: GarageRole | null;
  /** The role view currently active (always <= actualRole). */
  activeRole: GarageRole | null;
  /** Specific Manager or Technician being previewed by a Partner/Manager. */
  viewingMember: ViewingMember | null;
  setViewingMember: (member: ViewingMember | null) => void;
  /** Roles this user is permitted to switch between (Partner: P/M/Tech; Manager: M/Tech; Technician: Tech). */
  allowedRoles: GarageRole[];
  /** True when activeRole is GARAGE_OWNER or GARAGE_MANAGER. */
  managesGarage: boolean;
  /** True when actualRole is GARAGE_OWNER. */
  isOwner: boolean;
  /** Saved garage branch sessions for quick switching. */
  branches: BranchSummary[];
  activeBranchKey: string | null;
  setCurrentBranchName: (name: string) => void;
  switchBranch: (branchKey: string) => Promise<void>;
  removeBranch: (branchKey: string) => Promise<void>;
  signIn: (selectedRole: GarageRole, email: string, password: string) => Promise<SignInResult>;
  verifyOwnerOtp: (challengeId: string, code: string, selectedRole?: GarageRole) => Promise<StaffProfile>;
  resendOwnerOtp: (challengeId: string) => Promise<{ resendCooldownSeconds: number }>;
  cancelOwnerOtp: (challengeId: string) => Promise<void>;
  switchRole: (role: GarageRole) => void;
  signOut: () => Promise<void>;
  handleUnauthorized: (err: unknown) => void;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

const GarageAuthContext = createContext<GarageAuthContextValue | null>(null);

export function GarageAuthProvider({ children }: { children: React.ReactNode }) {
  const { apiBaseUrl } = useApp();
  const [status, setStatus] = useState<"loading" | "signedOut" | "ready">("loading");
  const [session, setSession] = useState<StoredGarageSession | null>(null);
  const [savedBranches, setSavedBranches] = useState<StoredGarageSession[]>([]);
  const [viewingMember, setViewingMember] = useState<ViewingMember | null>(null);
  const refreshInFlightRef = useRef<Promise<StoredGarageSession | null> | null>(null);
  const sessionRef = useRef<StoredGarageSession | null>(null);
  const savedBranchesRef = useRef<StoredGarageSession[]>([]);
  const startupRanRef = useRef(false);

  sessionRef.current = session;
  savedBranchesRef.current = savedBranches;

  const persistBranches = useCallback(async (list: StoredGarageSession[]) => {
    savedBranchesRef.current = list;
    setSavedBranches(list);
    await AsyncStorage.setItem(STORAGE_BRANCHES, JSON.stringify(list)).catch(() => undefined);
  }, []);

  const upsertBranch = useCallback(
    async (entry: StoredGarageSession, currentList?: StoredGarageSession[]) => {
      const key = branchKeyFor(entry.user);
      const base = currentList ?? savedBranchesRef.current;
      const existing = base.find((b) => branchKeyFor(b.user) === key);
      const merged: StoredGarageSession = {
        ...entry,
        branchName: entry.branchName ?? existing?.branchName,
      };
      const next = [...base.filter((b) => branchKeyFor(b.user) !== key), merged];
      await persistBranches(next);
    },
    [persistBranches],
  );

  const clearCurrentSession = useCallback(async () => {
    setSession(null);
    setViewingMember(null);
    setStatus("signedOut");
    await AsyncStorage.removeItem(STORAGE_SESSION).catch(() => undefined);
  }, []);

  const finalizeSession = useCallback(
    async (
      accessToken: string,
      providedUser: StaffProfile | undefined,
      selectedRole: GarageRole,
      meta?: { refreshToken?: string; expiresIn?: number },
    ) => {
      let me = providedUser;
      if (!me) {
        try {
          me = await api.getStaffMe(apiBaseUrl, accessToken);
        } catch (err) {
          await api.garageLogout(apiBaseUrl, accessToken, meta?.refreshToken).catch(() => undefined);
          throw err;
        }
      }

      const tokenExpiresAt = meta?.expiresIn ? Date.now() + meta.expiresIn * 1000 : undefined;
      const mustChange = Boolean(me.mustChangePassword);
      const real = highestGarageRole(me.roles);
      if (mustChange && !real) {
        const next: StoredGarageSession = {
          accessToken,
          tokenExpiresAt,
          user: { ...me, mustChangePassword: true },
          activeRole: selectedRole,
          maxViewRole: selectedRole,
        };
        setSession(next);
        setStatus("ready");
        await AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
        return next.user;
      }
      if (!real || ROLE_RANK[selectedRole] > ROLE_RANK[real]) {
        await api.garageLogout(apiBaseUrl, accessToken, meta?.refreshToken).catch(() => undefined);
        throw new Error("Login prohibited");
      }

      const next: StoredGarageSession = {
        accessToken,
        refreshToken: meta?.refreshToken,
        tokenExpiresAt,
        user: me,
        activeRole: selectedRole,
        maxViewRole: selectedRole,
      };
      setSession(next);
      setStatus("ready");
      await AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
      await upsertBranch(next);
      return me;
    },
    [apiBaseUrl, upsertBranch],
  );

  const tryRefreshSession = useCallback(
    async (current: StoredGarageSession): Promise<StoredGarageSession | null> => {
      if (!current.refreshToken) return null;
      if (refreshInFlightRef.current) return refreshInFlightRef.current;

      const task = (async () => {
        try {
          const res = await api.refreshGarageSession(apiBaseUrl, current.refreshToken!);
          const me = res.user;
          if (!me) return null;
          const real = highestGarageRole(me.roles);
          if (!real) return null;
          const maxAllowed =
            current.maxViewRole && ROLE_RANK[current.maxViewRole] <= ROLE_RANK[real]
              ? current.maxViewRole
              : real;
          const safeActive =
            current.activeRole && ROLE_RANK[current.activeRole] <= ROLE_RANK[maxAllowed]
              ? current.activeRole
              : maxAllowed;
          const next: StoredGarageSession = {
            accessToken: res.accessToken,
            refreshToken: res.refreshToken || current.refreshToken,
            tokenExpiresAt: res.expiresIn ? Date.now() + res.expiresIn * 1000 : undefined,
            user: me,
            activeRole: safeActive,
            maxViewRole: maxAllowed,
            branchName: current.branchName,
          };
          setSession(next);
          setStatus("ready");
          await AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
          await upsertBranch(next);
          return next;
        } catch (err) {
          const apiErr = err as ApiError;
          if (apiErr?.status === 401 || apiErr?.status === 403) return null;
          return current;
        } finally {
          refreshInFlightRef.current = null;
        }
      })();

      refreshInFlightRef.current = task;
      return task;
    },
    [apiBaseUrl, upsertBranch],
  );

  useEffect(() => {
    if (startupRanRef.current) return;
    startupRanRef.current = true;
    let active = true;
    (async () => {
      const [rawSession, rawBranches] = await Promise.all([
        AsyncStorage.getItem(STORAGE_SESSION).catch(() => null),
        AsyncStorage.getItem(STORAGE_BRANCHES).catch(() => null),
      ]);
      if (!active) return;

      let loadedBranches: StoredGarageSession[] = [];
      if (rawBranches) {
        try {
          const parsedList = JSON.parse(rawBranches);
          if (Array.isArray(parsedList)) {
            loadedBranches = parsedList.filter((b) => b && b.accessToken && b.user);
          }
        } catch {
          loadedBranches = [];
        }
      }

      if (!rawSession) {
        setSavedBranches(loadedBranches);
        setStatus("signedOut");
        return;
      }

      let parsed: StoredGarageSession;
      try {
        parsed = JSON.parse(rawSession) as StoredGarageSession;
      } catch {
        setSavedBranches(loadedBranches);
        await clearCurrentSession();
        return;
      }

      if (!parsed?.accessToken) {
        setSavedBranches(loadedBranches);
        setStatus("signedOut");
        return;
      }

      // Restore cached session immediately so reopening the app never flashes the login screen.
      setSession(parsed);
      setSavedBranches(loadedBranches);
      const expiringSoon =
        Boolean(parsed.tokenExpiresAt) && (parsed.tokenExpiresAt as number) - Date.now() < 5 * 60 * 1000;
      if (parsed.user && !expiringSoon) {
        setStatus("ready");
      }

      const applyValidMe = async (accessToken: string, me: StaffProfile, refreshToken?: string, tokenExpiresAt?: number) => {
        const real = highestGarageRole(me.roles);
        if (!real && me.mustChangePassword) {
          const next: StoredGarageSession = {
            accessToken,
            tokenExpiresAt,
            user: { ...me, mustChangePassword: true },
            activeRole: parsed.activeRole || "MECHANIC",
            maxViewRole: parsed.maxViewRole || parsed.activeRole || "MECHANIC",
            branchName: parsed.branchName,
          };
          setSession(next);
          setStatus("ready");
          await AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
          return;
        }
        if (!real) {
          await clearCurrentSession();
          return;
        }
        const maxAllowed =
          parsed.maxViewRole && ROLE_RANK[parsed.maxViewRole] <= ROLE_RANK[real]
            ? parsed.maxViewRole
            : real;
        const safeActive =
          parsed.activeRole && ROLE_RANK[parsed.activeRole] <= ROLE_RANK[maxAllowed]
            ? parsed.activeRole
            : maxAllowed;
        const next: StoredGarageSession = {
          accessToken,
          refreshToken,
          tokenExpiresAt,
          user: me,
          activeRole: safeActive,
          maxViewRole: maxAllowed,
          branchName: parsed.branchName,
        };
        setSession(next);
        setStatus("ready");
        await AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
        const key = branchKeyFor(next.user);
        const existing = loadedBranches.find((b) => branchKeyFor(b.user) === key);
        const updatedBranches = [
          ...loadedBranches.filter((b) => branchKeyFor(b.user) !== key),
          { ...next, branchName: next.branchName ?? existing?.branchName },
        ];
        await persistBranches(updatedBranches);
      };

      try {
        if (expiringSoon && parsed.refreshToken) {
          const refreshed = await tryRefreshSession(parsed);
          if (!active) return;
          if (refreshed) return;
        }
        const me = await api.getStaffMe(apiBaseUrl, parsed.accessToken);
        if (!active) return;
        await applyValidMe(parsed.accessToken, me, parsed.refreshToken, parsed.tokenExpiresAt);
      } catch (err) {
        if (!active) return;
        const apiErr = err as ApiError;
        if (apiErr?.status === 401 || apiErr?.status === 403) {
          if (parsed.refreshToken) {
            const refreshed = await tryRefreshSession(parsed);
            if (!active) return;
            if (refreshed) return;
          }
          await clearCurrentSession();
        } else {
          setStatus("ready");
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [apiBaseUrl, clearCurrentSession, persistBranches, tryRefreshSession]);

  const setCurrentBranchName = useCallback(
    (name: string) => {
      const clean = name.trim();
      if (!clean) return;
      setSession((prev) => {
        if (!prev || prev.branchName === clean) return prev;
        const next: StoredGarageSession = { ...prev, branchName: clean };
        void AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
        const key = branchKeyFor(prev.user);
        setSavedBranches((list) => {
          const updated = list.map((b) => (branchKeyFor(b.user) === key ? { ...b, branchName: clean } : b));
          void AsyncStorage.setItem(STORAGE_BRANCHES, JSON.stringify(updated)).catch(() => undefined);
          return updated;
        });
        return next;
      });
    },
    [],
  );

  const switchBranch = useCallback(
    async (branchKey: string) => {
      const target = savedBranches.find((b) => branchKeyFor(b.user) === branchKey);
      if (!target) return;
      try {
        const me = await api.getStaffMe(apiBaseUrl, target.accessToken);
        const real = highestGarageRole(me.roles);
        if (!real) throw new Error("Branch session expired. Please sign in again.");
        const maxAllowed =
          target.maxViewRole && ROLE_RANK[target.maxViewRole] <= ROLE_RANK[real]
            ? target.maxViewRole
            : real;
        const safeActive =
          target.activeRole && ROLE_RANK[target.activeRole] <= ROLE_RANK[maxAllowed]
            ? target.activeRole
            : maxAllowed;
        const next: StoredGarageSession = {
          accessToken: target.accessToken,
          user: me,
          activeRole: safeActive,
          maxViewRole: maxAllowed,
          branchName: target.branchName,
        };
        setSession(next);
        setStatus("ready");
        await AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
        await upsertBranch(next);
      } catch (err) {
        const apiErr = err as ApiError;
        if (apiErr?.status === 401 || apiErr?.status === 403) {
          const remaining = savedBranches.filter((b) => branchKeyFor(b.user) !== branchKey);
          await persistBranches(remaining);
          throw new Error("That branch session expired. Please add it again.");
        }
        throw err;
      }
    },
    [apiBaseUrl, savedBranches, upsertBranch, persistBranches],
  );

  const removeBranch = useCallback(
    async (branchKey: string) => {
      const target = savedBranches.find((b) => branchKeyFor(b.user) === branchKey);
      if (target) {
        await api.garageLogout(apiBaseUrl, target.accessToken).catch(() => undefined);
      }
      const remaining = savedBranches.filter((b) => branchKeyFor(b.user) !== branchKey);
      await persistBranches(remaining);

      const currentKey = session ? branchKeyFor(session.user) : null;
      if (currentKey === branchKey) {
        if (remaining.length > 0) {
          const fallback = remaining[0];
          setSession(fallback);
          setStatus("ready");
          await AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(fallback)).catch(() => undefined);
        } else {
          await clearCurrentSession();
        }
      }
    },
    [apiBaseUrl, savedBranches, persistBranches, session, clearCurrentSession],
  );

  const signIn = useCallback(
    async (selectedRole: GarageRole, email: string, password: string): Promise<SignInResult> => {
      const res = await api.garageLogin(apiBaseUrl, email.trim(), password, selectedRole);
      if (res.otpRequired) {
        return { otpRequired: true, challenge: res };
      }
      const user = await finalizeSession(res.accessToken, res.user, selectedRole, {
        refreshToken: res.refreshToken,
        expiresIn: res.expiresIn,
      });
      return { otpRequired: false, user };
    },
    [apiBaseUrl, finalizeSession],
  );

  const verifyOwnerOtp = useCallback(
    async (challengeId: string, code: string, selectedRole: GarageRole = "GARAGE_OWNER") => {
      const res = await api.verifyOwnerOtp(apiBaseUrl, challengeId, code);
      return finalizeSession(res.accessToken, res.user, selectedRole, {
        refreshToken: res.refreshToken,
        expiresIn: res.expiresIn,
      });
    },
    [apiBaseUrl, finalizeSession],
  );

  const resendOwnerOtp = useCallback(
    async (challengeId: string) => {
      const res = await api.resendOwnerOtp(apiBaseUrl, challengeId);
      return { resendCooldownSeconds: res.resendCooldownSeconds ?? 30 };
    },
    [apiBaseUrl],
  );

  const cancelOwnerOtp = useCallback(
    async (challengeId: string) => {
      await api.cancelOwnerOtp(apiBaseUrl, challengeId).catch(() => undefined);
    },
    [apiBaseUrl],
  );

  const switchRole = useCallback(
    (target: GarageRole) => {
      setViewingMember(null);
      setSession((prev) => {
        if (!prev) return prev;
        const real = highestGarageRole(prev.user.roles);
        if (!real) return prev;
        const maxAllowed =
          prev.maxViewRole && ROLE_RANK[prev.maxViewRole] <= ROLE_RANK[real]
            ? prev.maxViewRole
            : real;
        if (ROLE_RANK[target] > ROLE_RANK[maxAllowed]) return prev;
        const next: StoredGarageSession = { ...prev, activeRole: target };
        void AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
        return next;
      });
    },
    [],
  );

  const signOut = useCallback(async () => {
    const tok = session?.accessToken;
    const refreshTok = session?.refreshToken;
    const currentKey = session ? branchKeyFor(session.user) : null;
    if (tok || refreshTok) {
      await api.garageLogout(apiBaseUrl, tok || "", refreshTok).catch(() => undefined);
    }
    const remaining = currentKey ? savedBranches.filter((b) => branchKeyFor(b.user) !== currentKey) : [];
    await persistBranches(remaining);
    if (remaining.length > 0) {
      const next = remaining[0];
      setSession(next);
      setStatus("ready");
      await AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
    } else {
      await clearCurrentSession();
    }
  }, [apiBaseUrl, session, savedBranches, persistBranches, clearCurrentSession]);

  const handleUnauthorized = useCallback(
    (err: unknown) => {
      const apiErr = err as ApiError;
      if (apiErr?.status !== 401) return;
      const cur = sessionRef.current;
      const branchesList = savedBranchesRef.current;
      if (cur?.refreshToken) {
        void tryRefreshSession(cur).then((refreshed) => {
          if (refreshed) return;
          const currentKey = branchKeyFor(cur.user);
          const remaining = branchesList.filter((b) => branchKeyFor(b.user) !== currentKey);
          void persistBranches(remaining);
          if (remaining.length > 0) {
            const next = remaining[0];
            setSession(next);
            setStatus("ready");
            void AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
            return;
          }
          void clearCurrentSession();
        });
        return;
      }
      const currentKey = cur ? branchKeyFor(cur.user) : null;
      if (currentKey) {
        const remaining = branchesList.filter((b) => branchKeyFor(b.user) !== currentKey);
        void persistBranches(remaining);
        if (remaining.length > 0) {
          const next = remaining[0];
          setSession(next);
          setStatus("ready");
          void AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
          return;
        }
      }
      void clearCurrentSession();
    },
    [persistBranches, clearCurrentSession, tryRefreshSession],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!session?.accessToken) throw new Error("Not signed in");
      const currentKey = branchKeyFor(session.user);
      await api.changePassword(apiBaseUrl, session.accessToken, currentPassword, newPassword);
      const remaining = savedBranches.filter((b) => branchKeyFor(b.user) !== currentKey);
      await persistBranches(remaining);
      if (remaining.length > 0) {
        const next = remaining[0];
        setSession(next);
        setStatus("ready");
        await AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
      } else {
        await clearCurrentSession();
      }
    },
    [apiBaseUrl, session, savedBranches, persistBranches, clearCurrentSession],
  );

  const actualRole = useMemo(() => highestGarageRole(session?.user?.roles), [session]);
  const maxViewRole = useMemo(() => {
    if (!actualRole) return null;
    const stored = session?.maxViewRole;
    return stored && ROLE_RANK[stored] <= ROLE_RANK[actualRole] ? stored : actualRole;
  }, [actualRole, session]);
  const allowedRoles = useMemo(() => allowedRolesFor(maxViewRole), [maxViewRole]);
  const activeRole = useMemo(() => {
    if (!maxViewRole) return null;
    const stored = session?.activeRole;
    return stored && ROLE_RANK[stored] <= ROLE_RANK[maxViewRole] ? stored : maxViewRole;
  }, [maxViewRole, session]);

  const activeBranchKey = session ? branchKeyFor(session.user) : null;
  const branches = useMemo<BranchSummary[]>(
    () =>
      savedBranches.map((b) => {
        const key = branchKeyFor(b.user);
        return {
          key,
          name: b.branchName || b.user.fullName || "Branch",
          userName: b.user.fullName || "",
          active: key === activeBranchKey,
        };
      }),
    [savedBranches, activeBranchKey],
  );

  const managesGarage = activeRole === "GARAGE_OWNER" || activeRole === "GARAGE_MANAGER";
  const isOwner = actualRole === "GARAGE_OWNER";

  const value = useMemo<GarageAuthContextValue>(
    () => ({
      status,
      token: session?.accessToken ?? null,
      user: session?.user ?? null,
      actualRole,
      activeRole,
      viewingMember,
      setViewingMember,
      allowedRoles,
      managesGarage,
      isOwner,
      branches,
      activeBranchKey,
      setCurrentBranchName,
      switchBranch,
      removeBranch,
      signIn,
      verifyOwnerOtp,
      resendOwnerOtp,
      cancelOwnerOtp,
      switchRole,
      signOut,
      handleUnauthorized,
      changePassword,
    }),
    [
      status,
      session,
      actualRole,
      activeRole,
      viewingMember,
      allowedRoles,
      managesGarage,
      isOwner,
      branches,
      activeBranchKey,
      setCurrentBranchName,
      switchBranch,
      removeBranch,
      signIn,
      verifyOwnerOtp,
      resendOwnerOtp,
      cancelOwnerOtp,
      switchRole,
      signOut,
      handleUnauthorized,
      changePassword,
    ],
  );

  return <GarageAuthContext.Provider value={value}>{children}</GarageAuthContext.Provider>;
}

export function useGarageAuth() {
  const ctx = useContext(GarageAuthContext);
  if (!ctx) throw new Error("useGarageAuth must be used inside GarageAuthProvider");
  return ctx;
}

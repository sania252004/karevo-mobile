import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { type ApiError, api } from "../services/api";
import {
  type GarageRole,
  type OtpChallengeResponse,
  ROLE_META,
  ROLE_RANK,
  type StaffProfile,
  allowedRolesFor,
  highestGarageRole,
} from "../types/api";
import { useApp } from "./AppContext";

const STORAGE_SESSION = "karevo_garage_role_session";

interface StoredGarageSession {
  accessToken: string;
  user: StaffProfile;
  activeRole: GarageRole;
  /** Highest role this session was authorized to view (prevents bypassing own-tab OTP via downward login). */
  maxViewRole: GarageRole;
}

export type SignInResult =
  | { otpRequired: true; challenge: OtpChallengeResponse }
  | { otpRequired: false; user: StaffProfile };

interface GarageAuthContextValue {
  status: "loading" | "signedOut" | "ready";
  token: string | null;
  user: StaffProfile | null;
  /** The user's real highest role from the backend (cannot be escalated). */
  actualRole: GarageRole | null;
  /** The role view currently active (always <= actualRole). */
  activeRole: GarageRole | null;
  /** Roles this user is permitted to switch between (Owner: O/M/Mech; Manager: M/Mech; Mechanic: Mech). */
  allowedRoles: GarageRole[];
  /** True when activeRole is OWNER or MANAGER. */
  managesGarage: boolean;
  /** True when actualRole is GARAGE_OWNER. */
  isOwner: boolean;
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

  const clearSession = useCallback(async () => {
    setSession(null);
    setStatus("signedOut");
    await AsyncStorage.removeItem(STORAGE_SESSION).catch(() => undefined);
  }, []);

  const finalizeSession = useCallback(
    async (accessToken: string, providedUser: StaffProfile | undefined, selectedRole: GarageRole) => {
      let me = providedUser;
      if (!me) {
        try {
          me = await api.getStaffMe(apiBaseUrl, accessToken);
        } catch (err) {
          await api.garageLogout(apiBaseUrl, accessToken).catch(() => undefined);
          throw err;
        }
      }

      const real = highestGarageRole(me.roles);
      if (!real || ROLE_RANK[selectedRole] > ROLE_RANK[real]) {
        await api.garageLogout(apiBaseUrl, accessToken).catch(() => undefined);
        throw new Error("Login prohibited");
      }

      const next: StoredGarageSession = {
        accessToken,
        user: me,
        activeRole: selectedRole,
        maxViewRole: selectedRole,
      };
      setSession(next);
      setStatus("ready");
      await AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
      return me;
    },
    [apiBaseUrl],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      const raw = await AsyncStorage.getItem(STORAGE_SESSION).catch(() => null);
      if (!active) return;
      if (!raw) {
        setStatus("signedOut");
        return;
      }
      try {
        const parsed = JSON.parse(raw) as StoredGarageSession;
        if (!parsed?.accessToken) {
          setStatus("signedOut");
          return;
        }
        setSession(parsed);
        const me = await api.getStaffMe(apiBaseUrl, parsed.accessToken);
        if (!active) return;
        const real = highestGarageRole(me.roles);
        if (!real) {
          await clearSession();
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
          accessToken: parsed.accessToken,
          user: me,
          activeRole: safeActive,
          maxViewRole: maxAllowed,
        };
        setSession(next);
        setStatus("ready");
        await AsyncStorage.setItem(STORAGE_SESSION, JSON.stringify(next)).catch(() => undefined);
      } catch (err) {
        if (!active) return;
        const apiErr = err as ApiError;
        if (apiErr?.status === 401 || apiErr?.status === 403) {
          await clearSession();
        } else {
          setStatus("ready");
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [apiBaseUrl, clearSession]);

  const signIn = useCallback(
    async (selectedRole: GarageRole, email: string, password: string): Promise<SignInResult> => {
      const res = await api.garageLogin(apiBaseUrl, email.trim(), password, selectedRole);
      if (res.otpRequired) {
        return { otpRequired: true, challenge: res };
      }
      const user = await finalizeSession(res.accessToken, res.user, selectedRole);
      return { otpRequired: false, user };
    },
    [apiBaseUrl, finalizeSession],
  );

  const verifyOwnerOtp = useCallback(
    async (challengeId: string, code: string, selectedRole: GarageRole = "GARAGE_OWNER") => {
      const res = await api.verifyOwnerOtp(apiBaseUrl, challengeId, code);
      return finalizeSession(res.accessToken, res.user, selectedRole);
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

  const switchRole = useCallback((target: GarageRole) => {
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
  }, []);

  const signOut = useCallback(async () => {
    const tok = session?.accessToken;
    if (tok) {
      await api.garageLogout(apiBaseUrl, tok).catch(() => undefined);
    }
    await clearSession();
  }, [apiBaseUrl, session, clearSession]);

  const handleUnauthorized = useCallback(
    (err: unknown) => {
      const apiErr = err as ApiError;
      if (apiErr?.status === 401) {
        void clearSession();
      }
    },
    [clearSession],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!session?.accessToken) throw new Error("Not signed in");
      await api.changePassword(apiBaseUrl, session.accessToken, currentPassword, newPassword);
      await clearSession();
    },
    [apiBaseUrl, session, clearSession],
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

  const managesGarage = activeRole === "GARAGE_OWNER" || activeRole === "GARAGE_MANAGER";
  const isOwner = actualRole === "GARAGE_OWNER";

  const value = useMemo<GarageAuthContextValue>(
    () => ({
      status,
      token: session?.accessToken ?? null,
      user: session?.user ?? null,
      actualRole,
      activeRole,
      allowedRoles,
      managesGarage,
      isOwner,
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
      allowedRoles,
      managesGarage,
      isOwner,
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

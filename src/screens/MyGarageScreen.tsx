import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { AppHeader } from "../components/AppHeader";
import { useApp } from "../context/AppContext";
import { useGarageAuth } from "../context/GarageAuthContext";
import { api, resolveMediaUrl } from "../services/api";
import { COLORS } from "../theme/colors";
import {
  GARAGE_ROLES,
  type GarageBooking,
  type GarageProfile,
  type HoursResponse,
  ROLE_META,
  type SlaSummary,
  type TeamMember,
  highestGarageRole,
} from "../types/api";
import { formatDateTime, formatTimeOnly, humanize } from "../utils/format";

export function MyGarageScreen() {
  const { apiBaseUrl, categoryName } = useApp();
  const {
    token,
    user,
    actualRole,
    activeRole,
    allowedRoles,
    managesGarage,
    switchRole,
    signOut,
    handleUnauthorized,
    changePassword,
  } = useGarageAuth();

  const [garage, setGarage] = useState<GarageProfile | null>(null);
  const [hours, setHours] = useState<HoursResponse | null>(null);
  const [sla, setSla] = useState<SlaSummary | null>(null);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [myBookings, setMyBookings] = useState<GarageBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [pwOpen, setPwOpen] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwErr, setPwErr] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setError("");
    try {
      const [g, h, s, t, b] = await Promise.all([
        api.getMyGarage(apiBaseUrl, token),
        api.getHours(apiBaseUrl, token).catch(() => null),
        api.getSlaSummary(apiBaseUrl, token).catch(() => null),
        managesGarage ? api.getTeam(apiBaseUrl, token).catch(() => []) : Promise.resolve([]),
        api.getBookings(apiBaseUrl, token).catch(() => []),
      ]);
      setGarage(g);
      setHours(h);
      setSla(s);
      setTeam(Array.isArray(t) ? t : []);
      setMyBookings(Array.isArray(b) ? b : []);
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not load garage details.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiBaseUrl, token, managesGarage, handleUnauthorized]);

  const hasLoadedRef = useRef(false);

  useEffect(() => {
    void load().then(() => {
      hasLoadedRef.current = true;
    });
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      if (hasLoadedRef.current) void load();
    }, [load]),
  );

  const handlePasswordChange = async () => {
    if (!curPw || newPw.length < 8) {
      setPwErr("Enter current password and a new password (min 8 characters).");
      return;
    }
    setPwBusy(true);
    setPwErr("");
    try {
      await changePassword(curPw, newPw);
      setPwOpen(false);
    } catch (err) {
      setPwErr(err instanceof Error ? err.message : "Password change failed.");
    } finally {
      setPwBusy(false);
    }
  };

  const openStatus = hours?.status;
  const openText = !openStatus
    ? null
    : !openStatus.hoursSet
      ? "Hours not set (shown as always open)"
      : openStatus.openNow
        ? `Open now · closes ${formatTimeOnly(openStatus.closesAt)}`
        : openStatus.nextOpensAt
          ? `Closed now · opens ${formatDateTime(openStatus.nextOpensAt)}`
          : "Closed now";

  const logoUrl = resolveMediaUrl(garage?.logoUrl, apiBaseUrl);

  return (
    <View style={styles.screen}>
      <AppHeader />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            tintColor={COLORS.teal}
          />
        }
      >
        {user?.mustChangePassword ? (
          <TouchableOpacity style={styles.warnBanner} onPress={() => setPwOpen(true)}>
            <Ionicons name="warning-outline" size={18} color="#fcd34d" />
            <Text style={styles.warnText}>Temporary password active — tap here to change it.</Text>
          </TouchableOpacity>
        ) : null}

        {/* Strict role view switcher: Owner -> O/M/Mech; Manager -> M/Mech (Owner locked); Mechanic -> Mech only */}
        {actualRole ? (
          <View style={styles.switchCard}>
            <View style={styles.switchHeader}>
              <Text style={styles.switchTitle}>Profile View</Text>
              <Text style={styles.switchAccount}>Account: {ROLE_META[actualRole].label}</Text>
            </View>
            <View style={styles.switchRow}>
              {GARAGE_ROLES.map((code) => {
                const permitted = allowedRoles.includes(code);
                const selected = activeRole === code;
                return (
                  <TouchableOpacity
                    key={code}
                    style={[
                      styles.switchChip,
                      selected && styles.switchChipActive,
                      !permitted && styles.switchChipLocked,
                    ]}
                    disabled={!permitted}
                    onPress={() => switchRole(code)}
                  >
                    {!permitted ? (
                      <Ionicons name="lock-closed" size={12} color={COLORS.muted} />
                    ) : null}
                    <Text
                      style={[
                        styles.switchChipText,
                        selected && styles.switchChipTextActive,
                        !permitted && styles.switchChipTextLocked,
                      ]}
                    >
                      {ROLE_META[code].label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : null}

        {loading ? (
          <ActivityIndicator color={COLORS.teal} style={{ marginTop: 40 }} />
        ) : error ? (
          <View style={styles.card}>
            <Text style={styles.error}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={load}>
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : garage ? (
          <>
            <View style={styles.card}>
              <View style={styles.topRow}>
                {logoUrl ? (
                  <Image source={{ uri: logoUrl }} style={styles.logo} resizeMode="cover" />
                ) : (
                  <View style={styles.logoPlaceholder}>
                    <Ionicons name="car-sport" size={26} color={COLORS.teal} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{garage.name}</Text>
                  <Text style={styles.meta}>
                    {[garage.area, garage.address].filter(Boolean).join(" · ") || "Address not set"}
                  </Text>
                  <View style={styles.pills}>
                    <Pill label={humanize(garage.status)} tone={garage.status === "VERIFIED" ? "green" : "amber"} />
                    <Pill
                      label={garage.acceptingBookings ? "Accepting Bookings" : "Paused"}
                      tone={garage.acceptingBookings ? "teal" : "slate"}
                    />
                    {openStatus ? (
                      <Pill label={openStatus.openNow ? "Open" : "Closed"} tone={openStatus.openNow ? "green" : "amber"} />
                    ) : null}
                  </View>
                </View>
              </View>
              {openText ? <Text style={styles.openText}>{openText}</Text> : null}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Live SLA Summary</Text>
              <View style={styles.slaGrid}>
                <SlaTile label="Awaiting Acceptance" count={sla?.awaitingAcceptance} late={sla?.acceptanceBreached} />
                <SlaTile label="In Progress" count={sla?.inProgress} late={sla?.completionBreached} />
                <SlaTile label="Awaiting Reply" count={sla?.awaitingReply} late={sla?.replyBreached} />
              </View>
            </View>

            {managesGarage ? (() => {
              const managerCount = team.filter((m) => highestGarageRole(m.roles) === "GARAGE_MANAGER").length;
              const managerMeta = managerCount === 0 ? "No manager" : managerCount === 1 ? "Manager assigned" : "Managers assigned";
              return (
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Garage Team Breakdown</Text>
                  <View style={styles.slaGrid}>
                    <CountTile
                      label="Managers"
                      count={managerCount}
                      meta={managerMeta}
                    />
                    <CountTile
                      label="Mechanics"
                      count={team.filter((m) => highestGarageRole(m.roles) === "MECHANIC").length}
                      meta="Active & off"
                    />
                    <CountTile
                      label="Unassigned"
                      count={myBookings.filter((b) => !b.assignedMechanicId && b.status !== "COMPLETED" && b.status !== "CANCELLED").length}
                      meta="Open jobs"
                      warn
                    />
                  </View>
                </View>
              );
            })() : (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>My Tasks Summary</Text>
                <View style={styles.slaGrid}>
                  <CountTile
                    label="Assigned"
                    count={myBookings.length}
                    meta="Total jobs"
                  />
                  <CountTile
                    label="Active"
                    count={myBookings.filter((b) => b.status !== "COMPLETED" && b.status !== "CANCELLED").length}
                    meta="In workshop"
                  />
                  <CountTile
                    label="Completed"
                    count={myBookings.filter((b) => b.status === "COMPLETED").length}
                    meta="Finished"
                  />
                </View>
              </View>
            )}

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Workshop Details</Text>
              <DetailRow
                icon="finger-print-outline"
                label="Garage ID"
                value={garage.id}
              />
              <DetailRow
                icon="person-outline"
                label="Signed in as"
                value={`${user?.fullName ?? ""} · ${actualRole ? ROLE_META[actualRole].label : ""}`}
              />
              <DetailRow
                icon="mail-outline"
                label="Contact"
                value={[garage.contactName, garage.phone, garage.email].filter(Boolean).join(" · ") || "—"}
              />
              <DetailRow icon="document-text-outline" label="Trade Licence" value={garage.tradeLicenseNumber || "—"} />
              <DetailRow
                icon="pie-chart-outline"
                label="Commission"
                value={garage.commissionPercent != null ? `${garage.commissionPercent}%` : "—"}
              />
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Services Offered</Text>
              <View style={styles.pills}>
                {garage.categoryCodes?.length ? (
                  garage.categoryCodes.map((code) => <Pill key={code} label={categoryName(code)} tone="teal" />)
                ) : (
                  <Text style={styles.meta}>No services configured yet.</Text>
                )}
              </View>
            </View>

            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => {
                  setPwErr("");
                  setCurPw("");
                  setNewPw("");
                  setPwOpen(true);
                }}
              >
                <Ionicons name="key-outline" size={18} color={COLORS.teal} />
                <Text style={styles.secondaryText}>Change Password</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.logoutBtn} onPress={signOut}>
                <Ionicons name="log-out-outline" size={18} color="#fca5a5" />
                <Text style={styles.logoutText}>Sign Out</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}
      </ScrollView>

      <Modal visible={pwOpen} transparent animationType="fade" onRequestClose={() => setPwOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setPwOpen(false)}>
          <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.dialogTitle}>Change Password</Text>
            <Text style={styles.dialogSub}>Changing your password signs you out on all devices.</Text>
            <TextInput
              style={styles.input}
              value={curPw}
              onChangeText={setCurPw}
              secureTextEntry
              placeholder="Current password"
              placeholderTextColor={COLORS.muted}
            />
            <TextInput
              style={styles.input}
              value={newPw}
              onChangeText={setNewPw}
              secureTextEntry
              placeholder="New password"
              placeholderTextColor={COLORS.muted}
            />
            {pwErr ? <Text style={styles.error}>{pwErr}</Text> : null}
            <View style={styles.dialogActions}>
              <TouchableOpacity onPress={() => setPwOpen(false)} style={styles.cancelBtn}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handlePasswordChange} style={styles.saveBtn} disabled={pwBusy}>
                {pwBusy ? <ActivityIndicator color={COLORS.navy} /> : <Text style={styles.saveText}>Update</Text>}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function Pill({ label, tone }: { label: string; tone: "teal" | "green" | "amber" | "slate" }) {
  const palette = {
    teal: { bg: "rgba(0,245,233,0.14)", fg: COLORS.teal, border: "rgba(0,245,233,0.35)" },
    green: { bg: "rgba(16,185,129,0.18)", fg: "#6ee7b7", border: "rgba(52,211,153,0.35)" },
    amber: { bg: "rgba(245,158,11,0.18)", fg: "#fcd34d", border: "rgba(251,191,36,0.35)" },
    slate: { bg: COLORS.cardDark, fg: COLORS.slate, border: COLORS.borderDark },
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Text style={[styles.pillText, { color: palette.fg }]}>{label}</Text>
    </View>
  );
}

function SlaTile({ label, count, late }: { label: string; count?: number; late?: number }) {
  return (
    <View style={styles.slaTile}>
      <Text style={styles.slaLabel}>{label}</Text>
      <Text style={styles.slaCount}>{count ?? "–"}</Text>
      <Text style={[styles.slaMeta, late ? { color: "#fca5a5" } : null]}>{late ? `${late} late` : "On time"}</Text>
    </View>
  );
}

function CountTile({ label, count, meta, warn }: { label: string; count: number; meta: string; warn?: boolean }) {
  return (
    <View style={styles.slaTile}>
      <Text style={styles.slaLabel}>{label}</Text>
      <Text style={[styles.slaCount, warn && count > 0 ? { color: "#fcd34d" } : null]}>{count}</Text>
      <Text style={[styles.slaMeta, { color: warn && count > 0 ? "#fcd34d" : COLORS.slate }]}>{meta}</Text>
    </View>
  );
}

function DetailRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon} size={17} color={COLORS.teal} />
      <View style={{ flex: 1 }}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.navy },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  warnBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(245,158,11,0.18)",
    borderWidth: 1,
    borderColor: "rgba(251,191,36,0.45)",
    borderRadius: 12,
    padding: 12,
  },
  warnText: { color: "#fde68a", fontSize: 12.5, fontWeight: "700", flex: 1 },
  switchCard: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.22)",
    padding: 14,
    gap: 10,
  },
  switchHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  switchTitle: { color: COLORS.white, fontSize: 13.5, fontWeight: "800" },
  switchAccount: { color: COLORS.teal, fontSize: 11.5, fontWeight: "700" },
  switchRow: { flexDirection: "row", gap: 8 },
  switchChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.3)",
    backgroundColor: COLORS.inputDark,
    borderRadius: 10,
    paddingVertical: 9,
  },
  switchChipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  switchChipLocked: { borderColor: COLORS.borderDark, opacity: 0.45 },
  switchChipText: { color: COLORS.white, fontSize: 12.5, fontWeight: "700" },
  switchChipTextActive: { color: COLORS.navy },
  switchChipTextLocked: { color: COLORS.muted },
  card: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 16,
    gap: 12,
  },
  topRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  logo: { width: 58, height: 58, borderRadius: 12, backgroundColor: COLORS.cardDark },
  logoPlaceholder: {
    width: 58,
    height: 58,
    borderRadius: 12,
    backgroundColor: "rgba(0,245,233,0.1)",
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  name: { color: COLORS.white, fontSize: 18, fontWeight: "800" },
  meta: { color: COLORS.slate, fontSize: 12.5, marginTop: 2 },
  openText: {
    color: COLORS.tealSoft,
    fontSize: 12.5,
    fontWeight: "600",
    borderTopWidth: 1,
    borderTopColor: COLORS.borderDark,
    paddingTop: 10,
  },
  sectionTitle: { color: COLORS.white, fontSize: 15.5, fontWeight: "800" },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  pillText: { fontSize: 11, fontWeight: "700" },
  slaGrid: { flexDirection: "row", gap: 8 },
  slaTile: {
    flex: 1,
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 12,
    padding: 10,
    gap: 4,
  },
  slaLabel: { color: COLORS.slate, fontSize: 10.5, fontWeight: "600" },
  slaCount: { color: COLORS.white, fontSize: 22, fontWeight: "800" },
  slaMeta: { color: "#6ee7b7", fontSize: 11, fontWeight: "700" },
  detailRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  detailLabel: { color: COLORS.muted, fontSize: 11.5, fontWeight: "600" },
  detailValue: { color: COLORS.white, fontSize: 13.5, marginTop: 1 },
  actions: { gap: 10, marginTop: 4 },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.4)",
    borderRadius: 12,
    height: 46,
  },
  secondaryText: { color: COLORS.teal, fontSize: 14.5, fontWeight: "700" },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "rgba(220,38,38,0.16)",
    borderWidth: 1,
    borderColor: "rgba(248,113,113,0.4)",
    borderRadius: 12,
    height: 46,
  },
  logoutText: { color: "#fca5a5", fontSize: 14.5, fontWeight: "800" },
  error: { color: "#fca5a5", fontSize: 13 },
  retryBtn: { backgroundColor: COLORS.teal, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  retryText: { color: COLORS.navy, fontWeight: "800" },
  overlay: { flex: 1, backgroundColor: "rgba(1,12,28,0.75)", justifyContent: "center", padding: 20 },
  dialog: { backgroundColor: COLORS.navy2, borderRadius: 16, borderWidth: 1, borderColor: COLORS.borderDark, padding: 20, gap: 10 },
  dialogTitle: { color: COLORS.white, fontSize: 18, fontWeight: "800" },
  dialogSub: { color: COLORS.slate, fontSize: 12.5, lineHeight: 18 },
  input: {
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    color: COLORS.white,
    fontSize: 14,
  },
  dialogActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 6 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  cancelText: { color: COLORS.slate, fontWeight: "600" },
  saveBtn: { backgroundColor: COLORS.teal, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10, minWidth: 84, alignItems: "center" },
  saveText: { color: COLORS.navy, fontWeight: "800" },
});

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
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
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { AppHeader } from "../components/AppHeader";
import { GaragePhotosCard } from "../components/GaragePhotosCard";
import { PartnerKpiCard } from "../components/PartnerKpiCard";
import { SelectModal } from "../components/SelectModal";
import { TechnicianCalendarCard } from "../components/TechnicianCalendarCard";
import { useApp } from "../context/AppContext";
import { useGarageAuth } from "../context/GarageAuthContext";
import { api, resolveMediaUrl } from "../services/api";
import { COLORS } from "../theme/colors";
import {
  DAYS,
  type Day,
  type DayHours,
  GARAGE_ROLES,
  type GarageBooking,
  type GarageProfile,
  type HoursResponse,
  ROLE_META,
  type SlaSummary,
  type TeamMember,
  highestGarageRole,
} from "../types/api";
import { DAY_LABELS, formatDateTime, formatTimeOnly, humanize, normalizePhoneDigits } from "../utils/format";

const hhmm = (v?: string | null) => (v ? v.slice(0, 5) : "");
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function toWeek(days: DayHours[]): DayHours[] {
  return DAYS.map((day) => {
    const found = days.find((d) => d.day === day);
    return found?.open
      ? { day, open: true, opensAt: hhmm(found.opensAt) || "08:00", closesAt: hhmm(found.closesAt) || "20:00" }
      : { day, open: false, opensAt: "08:00", closesAt: "20:00" };
  });
}

function getTodayDay(): Day {
  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  return DAYS[(jsDay + 6) % 7];
}

interface LocalBranch {
  id: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  days: DayHours[];
  hoursSet: boolean;
}

const localBranchStorageKey = (ownerId: string) => `karevo_local_branches_${ownerId}`;

function isOpenNowLocal(days: DayHours[], hoursSet: boolean, today: Day): boolean {
  if (!hoursSet) return true;
  const entry = days.find((d) => d.day === today);
  if (!entry?.open || !entry.opensAt || !entry.closesAt) return false;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const cur = `${hh}:${mm}`;
  return cur >= entry.opensAt && cur < entry.closesAt;
}

function getNextAvailableLocal(days: DayHours[], hoursSet: boolean, today: Day): string {
  if (!hoursSet) return "Available now (24/7)";
  const now = new Date();
  const cur = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const todayIdx = DAYS.indexOf(today);
  for (let offset = 0; offset < 7; offset += 1) {
    const day = DAYS[(todayIdx + offset) % 7];
    const entry = days.find((d) => d.day === day);
    if (!entry?.open || !entry.opensAt || !entry.closesAt) continue;
    if (offset === 0) {
      if (cur >= entry.opensAt && cur < entry.closesAt) return `Available now (until ${entry.closesAt})`;
      if (cur < entry.opensAt) return `Today, ${entry.opensAt}`;
    } else if (offset === 1) {
      return `Tomorrow, ${entry.opensAt}`;
    } else {
      return `${DAY_LABELS[day]}, ${entry.opensAt}`;
    }
  }
  return "Closed all week";
}

export function MyGarageScreen() {
  const navigation = useNavigation<any>();
  const { apiBaseUrl, categoryName } = useApp();
  const {
    token,
    user,
    actualRole,
    activeRole,
    viewingMember,
    setViewingMember,
    allowedRoles,
    managesGarage,
    isOwner,
    branches,
    setCurrentBranchName,
    switchBranch,
    removeBranch,
    switchRole,
    signOut,
    handleUnauthorized,
    changePassword,
  } = useGarageAuth();

  const [garage, setGarage] = useState<GarageProfile | null>(null);
  const [hours, setHours] = useState<HoursResponse | null>(null);
  const [firstAvailable, setFirstAvailable] = useState<string | null>(null);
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

  const [hoursOpen, setHoursOpen] = useState(false);
  const [editWeek, setEditWeek] = useState<DayHours[]>(() => toWeek([]));
  const [hoursSaving, setHoursSaving] = useState(false);
  const [hoursErr, setHoursErr] = useState("");
  const [hoursNotice, setHoursNotice] = useState("");

  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [branchName, setBranchName] = useState("");
  const [branchAddress, setBranchAddress] = useState("");
  const [branchPhone, setBranchPhone] = useState("");
  const [branchContactEmail, setBranchContactEmail] = useState("");
  const [branchErr, setBranchErr] = useState("");
  const [memberPickerOpen, setMemberPickerOpen] = useState(false);

  const [localBranches, setLocalBranches] = useState<LocalBranch[]>([]);
  const [activeLocalBranchId, setActiveLocalBranchId] = useState<string | null>(null);

  const ownerStorageId = user?.id || garage?.id || "";

  useEffect(() => {
    let alive = true;
    if (!ownerStorageId) {
      setLocalBranches([]);
      return;
    }
    AsyncStorage.getItem(localBranchStorageKey(ownerStorageId))
      .then((raw) => {
        if (!alive) return;
        if (!raw) {
          setLocalBranches([]);
          return;
        }
        try {
          const parsed = JSON.parse(raw);
          setLocalBranches(Array.isArray(parsed) ? parsed.filter((b) => b && b.id && b.name) : []);
        } catch {
          setLocalBranches([]);
        }
      })
      .catch(() => {
        if (alive) setLocalBranches([]);
      });
    return () => {
      alive = false;
    };
  }, [ownerStorageId]);

  const saveLocalBranches = useCallback(
    async (next: LocalBranch[]) => {
      setLocalBranches(next);
      if (ownerStorageId) {
        await AsyncStorage.setItem(localBranchStorageKey(ownerStorageId), JSON.stringify(next)).catch(() => undefined);
      }
    },
    [ownerStorageId],
  );

  const actualManagesGarage = actualRole === "GARAGE_OWNER" || actualRole === "GARAGE_MANAGER";

  const load = useCallback(async () => {
    if (!token) return;
    setError("");
    try {
      const [g, h, s, t, b] = await Promise.all([
        api.getMyGarage(apiBaseUrl, token),
        api.getHours(apiBaseUrl, token).catch(() => null),
        api.getSlaSummary(apiBaseUrl, token).catch(() => null),
        actualManagesGarage ? api.getTeam(apiBaseUrl, token).catch(() => []) : Promise.resolve([]),
        api.getBookings(apiBaseUrl, token).catch(() => []),
      ]);
      setGarage(g);
      setCurrentBranchName(g.name);
      setHours(h);
      setSla(s);
      setTeam(Array.isArray(t) ? t : []);
      setMyBookings(Array.isArray(b) ? b : []);
      api
        .getTimeSlots(apiBaseUrl, g.id)
        .then((slots) => setFirstAvailable(slots?.firstAvailable ?? null))
        .catch(() => setFirstAvailable(null));
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not load garage details.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiBaseUrl, token, actualManagesGarage, handleUnauthorized, setCurrentBranchName]);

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

  const activeLocalBranch = activeLocalBranchId
    ? localBranches.find((b) => b.id === activeLocalBranchId) ?? null
    : null;

  const openHoursEditor = () => {
    setEditWeek(activeLocalBranch ? toWeek(activeLocalBranch.days) : toWeek(hours?.days ?? []));
    setHoursErr("");
    setHoursNotice("");
    setHoursOpen(true);
  };

  const updateEditDay = (index: number, patch: Partial<DayHours>) => {
    setEditWeek((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
    setHoursErr("");
  };

  const hoursInvalid = editWeek.some(
    (d) =>
      d.open &&
      (!TIME_RE.test(d.opensAt || "") || !TIME_RE.test(d.closesAt || "") || (d.opensAt || "") >= (d.closesAt || "")),
  );

  const handleSaveHours = async (daysToSave: DayHours[]) => {
    if (activeLocalBranch) {
      const hoursSet = daysToSave.length > 0;
      const updatedDays = hoursSet
        ? daysToSave.map((d) => (d.open ? d : { day: d.day, open: false, opensAt: "08:00", closesAt: "20:00" }))
        : toWeek([]);
      const nextList = localBranches.map((b) =>
        b.id === activeLocalBranch.id ? { ...b, days: updatedDays, hoursSet } : b,
      );
      await saveLocalBranches(nextList);
      setHoursOpen(false);
      setHoursNotice(hoursSet ? "Branch timetable updated." : "Branch timetable cleared (always open).");
      return;
    }
    if (!token) return;
    setHoursSaving(true);
    setHoursErr("");
    setHoursNotice("");
    try {
      const payload = daysToSave.map((d) => (d.open ? d : { day: d.day, open: false }));
      const res = await api.saveHours(apiBaseUrl, token, payload);
      setHours(res);
      setHoursOpen(false);
      setHoursNotice(daysToSave.length ? "Timetable updated." : "Timetable cleared (always open).");
    } catch (err) {
      handleUnauthorized(err);
      setHoursErr(err instanceof Error ? err.message : "Could not save timetable.");
    } finally {
      setHoursSaving(false);
    }
  };

  const todayDay = getTodayDay();
  const displayHoursSet = activeLocalBranch ? activeLocalBranch.hoursSet : Boolean(hours?.status?.hoursSet);
  const weekSchedule = activeLocalBranch ? toWeek(activeLocalBranch.days) : toWeek(hours?.days ?? []);
  const displayOpenNow = activeLocalBranch
    ? isOpenNowLocal(weekSchedule, displayHoursSet, todayDay)
    : Boolean(hours?.status?.openNow);
  const openStatus = activeLocalBranch
    ? { hoursSet: displayHoursSet, openNow: displayOpenNow }
    : hours?.status;
  const openText = activeLocalBranch
    ? !displayHoursSet
      ? "Hours not set (always open)"
      : displayOpenNow
        ? "Open now"
        : "Closed now"
    : !openStatus
      ? null
      : !openStatus.hoursSet
        ? "Hours not set (always open)"
        : openStatus.openNow
          ? `Open now · closes ${formatTimeOnly(openStatus.closesAt)}`
          : openStatus.nextOpensAt
            ? `Closed now · opens ${formatDateTime(openStatus.nextOpensAt)}`
            : "Closed now";

  const todayEntry = weekSchedule.find((d) => d.day === todayDay);
  const todayHoursText = !displayHoursSet
    ? "Always open (24/7)"
    : todayEntry?.open
      ? `Today (${DAY_LABELS[todayDay]}): ${todayEntry.opensAt} – ${todayEntry.closesAt}`
      : `Today (${DAY_LABELS[todayDay]}): Closed`;

  const nextAvailableText = activeLocalBranch
    ? getNextAvailableLocal(weekSchedule, displayHoursSet, todayDay)
    : firstAvailable
      ? formatDateTime(firstAvailable)
      : hours?.status?.nextOpensAt
        ? formatDateTime(hours.status.nextOpensAt)
        : !displayHoursSet
          ? "Available now (24/7)"
          : hours?.status?.openNow
            ? `Available now (until ${formatTimeOnly(hours.status.closesAt)})`
            : "No slots in next 7 days";

  const displayName = activeLocalBranch ? activeLocalBranch.name : garage?.name || "";
  const displayAddress = activeLocalBranch
    ? activeLocalBranch.address || "Address not set"
    : [garage?.area, garage?.address].filter(Boolean).join(" · ") || "Address not set";
  const displayPhone = activeLocalBranch ? activeLocalBranch.phone || "—" : garage?.phone || "—";
  const displayEmail = activeLocalBranch ? activeLocalBranch.email || "—" : garage?.email || "—";
  const activePhotoKey = activeLocalBranch ? activeLocalBranch.id : garage?.id || "";

  const partnerNames = team
    .filter((m) => highestGarageRole(m.roles) === "GARAGE_OWNER")
    .map((m) => m.fullName)
    .filter(Boolean)
    .join(", ");
  const partnerName =
    partnerNames ||
    (actualRole === "GARAGE_OWNER" ? user?.fullName : "") ||
    garage?.contactName ||
    "—";

  const logoUrl = resolveMediaUrl(garage?.logoUrl, apiBaseUrl);

  return (
    <View style={styles.screen}>
      <AppHeader />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        overScrollMode="never"
        scrollEventThrottle={16}
        showsVerticalScrollIndicator
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            tintColor={COLORS.teal}
            colors={[COLORS.teal]}
            progressBackgroundColor={COLORS.navy2}
          />
        }
      >
        {user?.mustChangePassword ? (
          <TouchableOpacity style={styles.warnBanner} onPress={() => setPwOpen(true)}>
            <Ionicons name="warning-outline" size={18} color="#fcd34d" />
            <Text style={styles.warnText}>Temporary password active — tap here to change it.</Text>
          </TouchableOpacity>
        ) : null}

        {/* Quick branch switcher (chips shown only when multiple branches exist) + view switcher for multi-role accounts */}
        {(() => {
          const totalBranches = branches.length + localBranches.length;
          const showBranchRow = totalBranches > 1;
          const showSwitchRow = allowedRoles.length > 1;
          if (!isOwner && !showBranchRow && !showSwitchRow) return null;
          return (
            <View style={styles.switchCard}>
              {(showBranchRow || isOwner) ? (
                <View style={[styles.switchHeader, { justifyContent: "flex-start", gap: 10 }]}>
                  {isOwner ? (
                    <TouchableOpacity
                      style={styles.addBranchBtn}
                      onPress={() => {
                        setBranchName("");
                        setBranchAddress("");
                        setBranchPhone("");
                        setBranchContactEmail("");
                        setBranchErr("");
                        setBranchModalOpen(true);
                      }}
                    >
                      <Ionicons name="add" size={14} color={COLORS.teal} />
                      <Text style={styles.addBranchText}>Add Branch</Text>
                    </TouchableOpacity>
                  ) : null}
                  {showBranchRow ? (
                    <Text style={styles.switchTitle} numberOfLines={1}>
                      Branches
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {showBranchRow ? (
              <ScrollView
                horizontal
                nestedScrollEnabled
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.branchRow}
                overScrollMode="never"
              >
                {branches.map((br) => {
                  const isActiveChip = br.active && !activeLocalBranch;
                  return (
                    <View key={br.key} style={[styles.branchChip, isActiveChip && styles.branchChipActive]}>
                      <TouchableOpacity
                        style={styles.branchChipTap}
                        onPress={() => {
                          setActiveLocalBranchId(null);
                          setHoursNotice("");
                          if (br.active) return;
                          setLoading(true);
                          void switchBranch(br.key).catch((err) => {
                            setLoading(false);
                            setError(err instanceof Error ? err.message : "Could not switch branch.");
                          });
                        }}
                      >
                        <Ionicons
                          name={isActiveChip ? "business" : "business-outline"}
                          size={13}
                          color={isActiveChip ? COLORS.navy : COLORS.teal}
                        />
                        <Text
                          style={[styles.branchChipText, isActiveChip && styles.branchChipTextActive]}
                          numberOfLines={1}
                        >
                          {br.name}
                        </Text>
                      </TouchableOpacity>
                      {!br.active ? (
                        <TouchableOpacity
                          style={styles.branchRemoveBtn}
                          onPress={() => void removeBranch(br.key)}
                          accessibilityLabel={`Remove ${br.name}`}
                        >
                          <Ionicons name="close" size={13} color={COLORS.slate} />
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  );
                })}
                {localBranches.map((lb) => {
                  const isActiveChip = activeLocalBranch?.id === lb.id;
                  return (
                    <View key={lb.id} style={[styles.branchChip, isActiveChip && styles.branchChipActive]}>
                      <TouchableOpacity
                        style={styles.branchChipTap}
                        onPress={() => {
                          setActiveLocalBranchId(lb.id);
                          setHoursNotice("");
                        }}
                      >
                        <Ionicons
                          name={isActiveChip ? "location" : "location-outline"}
                          size={13}
                          color={isActiveChip ? COLORS.navy : COLORS.teal}
                        />
                        <Text
                          style={[styles.branchChipText, isActiveChip && styles.branchChipTextActive]}
                          numberOfLines={1}
                        >
                          {lb.name}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.branchRemoveBtn}
                        onPress={() => {
                          const nextList = localBranches.filter((b) => b.id !== lb.id);
                          void saveLocalBranches(nextList);
                          if (activeLocalBranchId === lb.id) setActiveLocalBranchId(null);
                        }}
                        accessibilityLabel={`Remove ${lb.name}`}
                      >
                        <Ionicons name="close" size={13} color={isActiveChip ? COLORS.navy : COLORS.slate} />
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </ScrollView>
            ) : null}

            {allowedRoles.length > 1 ? (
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
            ) : null}

            {activeRole && actualRole && activeRole !== actualRole ? (() => {
              const candidates = team.filter((m) => highestGarageRole(m.roles) === activeRole);
              const selected =
                viewingMember && viewingMember.role === activeRole ? viewingMember : null;
              const roleLabel = ROLE_META[activeRole].label;
              return candidates.length > 0 ? (
                <TouchableOpacity
                  style={styles.memberPickerBtn}
                  onPress={() => setMemberPickerOpen(true)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="person-circle-outline" size={18} color={COLORS.teal} />
                  {selected ? (
                    <Text style={styles.memberPickerText} numberOfLines={1}>
                      Viewing:{" "}
                      <Text style={styles.memberPickerName}>{selected.fullName}</Text>
                    </Text>
                  ) : (
                    <Text style={styles.memberPickerText} numberOfLines={1}>
                      <Text style={styles.memberPickerName}>{`Select ${roleLabel}`}</Text>
                    </Text>
                  )}
                  <Ionicons name="chevron-down" size={16} color={COLORS.slate} />
                </TouchableOpacity>
              ) : (
                <Text style={styles.noMembersHint}>
                  No {roleLabel.toLowerCase()}s added yet — add one in the Team tab.
                </Text>
              );
            })() : null}
          </View>
          );
        })()}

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
                  <Text style={styles.name}>{displayName}</Text>
                  <Text style={styles.meta}>{displayAddress}</Text>
                  <View style={styles.pills}>
                    {activeLocalBranch ? (
                      <Pill label="Same Login Branch" tone="teal" />
                    ) : (
                      <>
                        <Pill label={humanize(garage.status)} tone={garage.status === "VERIFIED" ? "green" : "amber"} />
                        <Pill
                          label={garage.acceptingBookings ? "Accepting Bookings" : "Paused"}
                          tone={garage.acceptingBookings ? "teal" : "slate"}
                        />
                      </>
                    )}
                    {openStatus ? (
                      <Pill label={openStatus.openNow ? "Open" : "Closed"} tone={openStatus.openNow ? "green" : "amber"} />
                    ) : null}
                  </View>
                </View>
              </View>
              {openText ? <Text style={styles.openText}>{openText}</Text> : null}
              <View style={styles.nextAvailRow}>
                <Ionicons name="calendar-outline" size={14} color={COLORS.teal} />
                <Text style={styles.nextAvailText}>
                  Next available: <Text style={styles.nextAvailValue}>{nextAvailableText}</Text>
                </Text>
              </View>
              {activeLocalBranch ? (
                <Text style={styles.branchNote}>
                  Same login — bookings, requests & team sync with your primary garage.
                </Text>
              ) : null}
            </View>

            {managesGarage ? (
              <GaragePhotosCard garageId={activePhotoKey} canEdit={isOwner} />
            ) : null}

            {managesGarage ? (
              <PartnerKpiCard
                garage={garage}
                bookings={myBookings}
                onOpenBookings={() => navigation.navigate("Bookings")}
              />
            ) : null}

            {managesGarage ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Live SLA Summary</Text>
                <View style={styles.slaGrid}>
                  <SlaTile label="Awaiting Acceptance" count={sla?.awaitingAcceptance} late={sla?.acceptanceBreached} />
                  <SlaTile label="In Progress" count={sla?.inProgress} late={sla?.completionBreached} />
                  <SlaTile label="Awaiting Reply" count={sla?.awaitingReply} late={sla?.replyBreached} />
                </View>
              </View>
            ) : null}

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
                      label="Technicians"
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
            })() : (() => {
              const techBookings =
                viewingMember?.role === "MECHANIC"
                  ? myBookings.filter((b) => b.assignedMechanicId === viewingMember.id)
                  : myBookings;
              return (
              <>
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>
                    {viewingMember?.role === "MECHANIC"
                      ? `${viewingMember.fullName}'s Tasks`
                      : "My Tasks Summary"}
                  </Text>
                  <View style={styles.slaGrid}>
                    <CountTile
                      label="Assigned"
                      count={techBookings.length}
                      meta="Total jobs"
                    />
                    <CountTile
                      label="Active"
                      count={techBookings.filter((b) => b.status !== "COMPLETED" && b.status !== "CANCELLED").length}
                      meta="In workshop"
                    />
                    <CountTile
                      label="Completed"
                      count={techBookings.filter((b) => b.status === "COMPLETED").length}
                      meta="Finished"
                    />
                  </View>
                </View>

                <TechnicianCalendarCard
                  bookings={techBookings}
                  label={viewingMember?.role === "MECHANIC" ? viewingMember.fullName : undefined}
                  onSelectBooking={(booking) =>
                    navigation.navigate("Bookings", {
                      screen: "BookingDetail",
                      params: { bookingId: booking.id, initialBooking: booking },
                    })
                  }
                />
              </>
              );
            })()}

            {managesGarage ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Workshop Details</Text>
                <DetailRow icon="business-outline" label="Garage Name" value={displayName || "—"} />
                <DetailRow
                  icon="time-outline"
                  label="Garage Timings"
                  value={openText ? `${openText} · ${todayHoursText}` : todayHoursText}
                />
                <DetailRow
                  icon="calendar-outline"
                  label="Next Available"
                  value={nextAvailableText}
                />
                <DetailRow icon="person-circle-outline" label="Partner Name" value={partnerName} />
                <DetailRow icon="call-outline" label="Contact Number" value={displayPhone} />
                <DetailRow icon="mail-outline" label="Email" value={displayEmail} />
                <DetailRow
                  icon="location-outline"
                  label="Address"
                  value={displayAddress}
                />
                <DetailRow
                  icon="document-text-outline"
                  label="Trade Licence"
                  value={garage.tradeLicenseNumber || "—"}
                />
                <DetailRow
                  icon="person-outline"
                  label="Signed in as"
                  value={user?.fullName?.trim() || "—"}
                />
              </View>
            ) : null}

            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sectionTitle}>Garage Timetable</Text>
                  <Text style={styles.timetableSub}>
                    UAE time (24h). {openStatus?.hoursSet ? (openStatus.openNow ? "Currently Open." : "Currently Closed.") : "Not set (always open)."}
                  </Text>
                </View>
                {managesGarage ? (
                  <TouchableOpacity style={styles.editHoursBtn} onPress={openHoursEditor}>
                    <Ionicons name="create-outline" size={15} color={COLORS.teal} />
                    <Text style={styles.editHoursText}>Edit</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {hoursNotice ? <Text style={styles.notice}>{hoursNotice}</Text> : null}
              {!managesGarage ? (
                <Text style={styles.readOnlyHint}>Read-only — only partners and managers can edit hours.</Text>
              ) : null}
              <View style={styles.timetableList}>
                {weekSchedule.map((day, idx) => {
                  const isToday = day.day === todayDay;
                  const isClosed = openStatus?.hoursSet ? !day.open : false;
                  const hoursLabel = !openStatus?.hoursSet
                    ? "Open 24h"
                    : day.open
                      ? `${day.opensAt} – ${day.closesAt}`
                      : "Closed";
                  return (
                    <View
                      key={day.day}
                      style={[
                        styles.timetableRow,
                        idx > 0 && styles.timetableRowBorder,
                        isToday && styles.timetableRowToday,
                      ]}
                    >
                      <Text style={[styles.timetableDay, isToday && styles.timetableDayToday]}>
                        {DAY_LABELS[day.day]}
                        {isToday ? "  •  Today" : ""}
                      </Text>
                      <Text
                        style={[
                          styles.timetableTime,
                          isClosed ? styles.timetableClosed : styles.timetableOpen,
                        ]}
                      >
                        {hoursLabel}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {managesGarage ? (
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
            ) : null}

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

      <Modal visible={hoursOpen} transparent animationType="slide" onRequestClose={() => setHoursOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setHoursOpen(false)}>
          <Pressable style={[styles.dialog, styles.hoursDialog]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.cardHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.dialogTitle}>Edit Garage Timetable</Text>
                <Text style={styles.dialogSub}>UAE time (24h format, e.g. 08:00 to 20:00).</Text>
              </View>
              <TouchableOpacity onPress={() => setHoursOpen(false)} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color={COLORS.slate} />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.hoursScroll}
              contentContainerStyle={styles.hoursScrollContent}
              overScrollMode="never"
              showsVerticalScrollIndicator
              keyboardShouldPersistTaps="handled"
            >
              {editWeek.map((day, index) => (
                <View key={day.day} style={[styles.editDayRow, index > 0 && styles.timetableRowBorder]}>
                  <View style={styles.cardHeaderRow}>
                    <Text style={styles.editDayName}>{DAY_LABELS[day.day]}</Text>
                    <View style={styles.switchWrap}>
                      <Text style={[styles.switchLabel, { color: day.open ? COLORS.teal : COLORS.slate }]}>
                        {day.open ? "Open" : "Closed"}
                      </Text>
                      <Switch
                        value={day.open}
                        onValueChange={(v) => updateEditDay(index, { open: v })}
                        trackColor={{ false: COLORS.borderDark, true: COLORS.tealDark }}
                        thumbColor={day.open ? COLORS.teal : COLORS.slate}
                      />
                    </View>
                  </View>
                  {day.open ? (
                    <View style={styles.timesRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.timeLabel}>Opens</Text>
                        <TextInput
                          style={styles.timeInput}
                          value={day.opensAt || ""}
                          onChangeText={(t) => updateEditDay(index, { opensAt: t })}
                          placeholder="08:00"
                          placeholderTextColor={COLORS.muted}
                          maxLength={5}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.timeLabel}>Closes</Text>
                        <TextInput
                          style={styles.timeInput}
                          value={day.closesAt || ""}
                          onChangeText={(t) => updateEditDay(index, { closesAt: t })}
                          placeholder="20:00"
                          placeholderTextColor={COLORS.muted}
                          maxLength={5}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              ))}
            </ScrollView>

            {hoursInvalid ? (
              <Text style={styles.error}>Use HH:mm format and ensure opening time is before closing time.</Text>
            ) : null}
            {hoursErr ? <Text style={styles.error}>{hoursErr}</Text> : null}

            <View style={styles.hoursModalActions}>
              <TouchableOpacity
                style={styles.clearHoursBtn}
                onPress={() => handleSaveHours([])}
                disabled={hoursSaving}
              >
                <Text style={styles.clearHoursText}>Clear (24/7)</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, (hoursSaving || hoursInvalid) && { opacity: 0.55 }]}
                onPress={() => handleSaveHours(editWeek)}
                disabled={hoursSaving || hoursInvalid}
              >
                {hoursSaving ? <ActivityIndicator color={COLORS.navy} /> : <Text style={styles.saveText}>Save</Text>}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={branchModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setBranchModalOpen(false)}
      >
        <Pressable
          style={styles.overlay}
          onPress={() => setBranchModalOpen(false)}
        >
          <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.dialogTitle}>Add Garage Branch</Text>
            <Text style={styles.dialogSub}>
              Add another branch with its own details, photos, and timetable.
            </Text>

            <TextInput
              style={styles.input}
              value={branchName}
              onChangeText={setBranchName}
              placeholder="Branch name *"
              placeholderTextColor={COLORS.muted}
            />
            <TextInput
              style={styles.input}
              value={branchAddress}
              onChangeText={setBranchAddress}
              placeholder="Branch address *"
              placeholderTextColor={COLORS.muted}
            />
            <TextInput
              style={styles.input}
              value={branchPhone}
              onChangeText={setBranchPhone}
              keyboardType="phone-pad"
              placeholder="Phone number *"
              placeholderTextColor={COLORS.muted}
            />
            <TextInput
              style={styles.input}
              value={branchContactEmail}
              onChangeText={setBranchContactEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholder="Email (optional)"
              placeholderTextColor={COLORS.muted}
            />

            {branchErr ? <Text style={styles.error}>{branchErr}</Text> : null}

            <View style={styles.dialogActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setBranchModalOpen(false)}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={async () => {
                  setBranchErr("");
                  if (!branchName.trim()) {
                    setBranchErr("Branch name is required.");
                    return;
                  }
                  if (!branchAddress.trim()) {
                    setBranchErr("Branch address is required.");
                    return;
                  }
                  if (normalizePhoneDigits(branchPhone).length < 7) {
                    setBranchErr("Enter a valid phone number.");
                    return;
                  }
                  const newBranch: LocalBranch = {
                    id: `branch_${Date.now()}`,
                    name: branchName.trim(),
                    address: branchAddress.trim(),
                    phone: branchPhone.trim(),
                    email: branchContactEmail.trim(),
                    days: toWeek(hours?.days ?? []),
                    hoursSet: Boolean(hours?.status?.hoursSet),
                  };
                  await saveLocalBranches([...localBranches, newBranch]);
                  setActiveLocalBranchId(newBranch.id);
                  setBranchModalOpen(false);
                  setHoursNotice("");
                }}
              >
                <Text style={styles.saveText}>Add</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
      <SelectModal
        visible={memberPickerOpen}
        title={activeRole ? `Select ${ROLE_META[activeRole].label}` : "Select Member"}
        value={viewingMember && viewingMember.role === activeRole ? viewingMember.id : ""}
        options={
          activeRole
            ? team
                .filter((m) => highestGarageRole(m.roles) === activeRole)
                .map((m) => ({ value: m.id, label: m.fullName }))
            : []
        }
        onSelect={(id) => {
          setMemberPickerOpen(false);
          if (!activeRole || !id) return;
          const found = team.find((m) => m.id === id);
          if (found) {
            setViewingMember({ id: found.id, fullName: found.fullName, role: activeRole });
          }
        }}
        onClose={() => setMemberPickerOpen(false)}
      />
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
  content: { flexGrow: 1, padding: 16, gap: 14, paddingBottom: 36 },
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
  cardHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  timetableSub: { color: COLORS.slate, fontSize: 12, marginTop: 2 },
  notice: { color: "#6ee7b7", fontSize: 12.5, fontWeight: "700" },
  readOnlyHint: { color: "#fcd34d", fontSize: 12, fontWeight: "600" },
  editHoursBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.4)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  editHoursText: { color: COLORS.teal, fontSize: 12.5, fontWeight: "700" },
  timetableList: {
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 12,
    overflow: "hidden",
  },
  timetableRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  timetableRowBorder: { borderTopWidth: 1, borderTopColor: COLORS.borderDark },
  timetableRowToday: { backgroundColor: "rgba(0,245,233,0.08)" },
  timetableDay: { color: COLORS.white, fontSize: 13.5, fontWeight: "600" },
  timetableDayToday: { color: COLORS.teal, fontWeight: "800" },
  timetableTime: { fontSize: 13, fontWeight: "700" },
  timetableOpen: { color: "#6ee7b7" },
  timetableClosed: { color: COLORS.slate },
  hoursDialog: { maxHeight: "82%" },
  hoursScroll: { maxHeight: 380 },
  hoursScrollContent: { paddingBottom: 6 },
  editDayRow: { paddingVertical: 10, gap: 6 },
  editDayName: { color: COLORS.white, fontSize: 14, fontWeight: "700" },
  switchWrap: { flexDirection: "row", alignItems: "center", gap: 8 },
  switchLabel: { fontSize: 12, fontWeight: "700" },
  timesRow: { flexDirection: "row", gap: 10 },
  timeLabel: { color: COLORS.slate, fontSize: 11, fontWeight: "600", marginBottom: 4 },
  timeInput: {
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 9,
    paddingHorizontal: 10,
    height: 38,
    color: COLORS.white,
    fontSize: 13.5,
  },
  hoursModalActions: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 4 },
  clearHoursBtn: {
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  clearHoursText: { color: COLORS.slate, fontSize: 12.5, fontWeight: "700" },
  addBranchBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.4)",
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  addBranchText: { color: COLORS.teal, fontSize: 11.5, fontWeight: "700" },
  branchRow: { gap: 8, paddingVertical: 2 },
  branchChip: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.inputDark,
    borderRadius: 999,
    maxWidth: 210,
  },
  branchChipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  branchChipTap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  branchChipText: { color: COLORS.white, fontSize: 12, fontWeight: "700", flexShrink: 1 },
  branchChipTextActive: { color: COLORS.navy },
  branchRemoveBtn: { paddingRight: 8, paddingVertical: 6 },
  branchNote: {
    color: COLORS.slate,
    fontSize: 11.5,
    fontStyle: "italic",
  },
  nextAvailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(0,245,233,0.08)",
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.22)",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  nextAvailText: { color: COLORS.slate, fontSize: 12.5, fontWeight: "600" },
  nextAvailValue: { color: COLORS.teal, fontWeight: "800" },
  memberPickerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.35)",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  memberPickerText: { color: COLORS.slate, fontSize: 12.5, fontWeight: "600", flex: 1 },
  memberPickerName: { color: COLORS.teal, fontWeight: "800" },
  noMembersHint: { color: COLORS.slate, fontSize: 12, fontStyle: "italic" },
});

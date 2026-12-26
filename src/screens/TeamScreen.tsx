import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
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
import { useApp } from "../context/AppContext";
import { useGarageAuth } from "../context/GarageAuthContext";
import { api } from "../services/api";
import { COLORS } from "../theme/colors";
import { type GarageRole, ROLE_META, type TeamMember, highestGarageRole } from "../types/api";

type RoleFilter = "ALL" | GarageRole;

export function TeamScreen() {
  const { apiBaseUrl } = useApp();
  const { token, user, actualRole, activeRole, isOwner, managesGarage, handleUnauthorized } = useGarageAuth();

  const [members, setMembers] = useState<TeamMember[]>([]);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("ALL");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"GARAGE_MANAGER" | "MECHANIC">("MECHANIC");
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState("");

  const [tempPwInfo, setTempPwInfo] = useState<{ email: string; password: string } | null>(null);

  const canManageOwnerView = activeRole === "GARAGE_OWNER" && isOwner;

  const canEditMember = (member: TeamMember): boolean => {
    if (!managesGarage || member.id === user?.id) return false;
    const mRole = highestGarageRole(member.roles);
    if (mRole === "GARAGE_OWNER") return false;
    if (mRole === "GARAGE_MANAGER") return canManageOwnerView;
    return mRole === "MECHANIC";
  };

  const load = useCallback(async () => {
    if (!token || !managesGarage) {
      setLoading(false);
      return;
    }
    setError("");
    try {
      const list = await api.getTeam(apiBaseUrl, token);
      setMembers(Array.isArray(list) ? list : []);
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not load team members.");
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

  const visibleMembers = useMemo(
    () => (isOwner ? members : members.filter((m) => highestGarageRole(m.roles) !== "GARAGE_OWNER")),
    [isOwner, members],
  );

  const counts = useMemo(() => {
    let owners = 0;
    let managers = 0;
    let mechanics = 0;
    for (const m of visibleMembers) {
      const r = highestGarageRole(m.roles);
      if (r === "GARAGE_OWNER") owners += 1;
      else if (r === "GARAGE_MANAGER") managers += 1;
      else if (r === "MECHANIC") mechanics += 1;
    }
    return { all: visibleMembers.length, owners, managers, mechanics };
  }, [visibleMembers]);

  const filteredMembers = useMemo(
    () =>
      roleFilter === "ALL"
        ? visibleMembers
        : visibleMembers.filter((m) => highestGarageRole(m.roles) === roleFilter),
    [visibleMembers, roleFilter],
  );

  const openAdd = () => {
    setEditing(null);
    setFullName("");
    setEmail("");
    setRole("MECHANIC");
    setActive(true);
    setFormErr("");
    setModalOpen(true);
  };

  const openEdit = (m: TeamMember) => {
    const mRole = highestGarageRole(m.roles);
    setEditing(m);
    setFullName(m.fullName);
    setEmail(m.email);
    setRole(mRole === "GARAGE_MANAGER" ? "GARAGE_MANAGER" : "MECHANIC");
    setActive(m.active);
    setFormErr("");
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!token) return;
    if (!fullName.trim() || (!editing && !email.includes("@"))) {
      setFormErr("Enter a valid name" + (editing ? "." : " and email."));
      return;
    }
    setBusy(true);
    setFormErr("");
    try {
      if (editing) {
        await api.updateTeamMember(apiBaseUrl, token, editing.id, {
          fullName: fullName.trim(),
          role,
          active,
        });
        setModalOpen(false);
        setNotice("Team member updated.");
      } else {
        const res = await api.addTeamMember(apiBaseUrl, token, {
          fullName: fullName.trim(),
          email: email.trim(),
          role,
          active: true,
        });
        setModalOpen(false);
        setTempPwInfo({ email: res.staff.email, password: res.temporaryPassword });
        setNotice(`${res.staff.fullName} added.`);
      }
      await load();
    } catch (err) {
      handleUnauthorized(err);
      setFormErr(err instanceof Error ? err.message : "Could not save team member.");
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (m: TeamMember) => {
    if (!token) return;
    setError("");
    try {
      const res = await api.resetTeamPassword(apiBaseUrl, token, m.id);
      setTempPwInfo({ email: res.staff.email, password: res.temporaryPassword });
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not reset password.");
    }
  };

  if (!managesGarage) {
    return (
      <View style={styles.screen}>
        <AppHeader />
        <View style={styles.emptyBox}>
          <Ionicons name="lock-closed-outline" size={44} color={COLORS.teal} />
          <Text style={styles.title}>Team Management</Text>
          <Text style={styles.emptyText}>
            Only Owners and Managers can view and manage workshop staff.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <AppHeader />
      <ScrollView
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
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Team ({visibleMembers.length})</Text>
            <Text style={styles.sub}>
              {canManageOwnerView
                ? "Manage Managers (0, 1, or more) and N Mechanics."
                : "Manage Mechanics for this garage."}
            </Text>
            {user?.garageId ? (
              <Text style={styles.garageIdLine} numberOfLines={1}>Garage ID: {user.garageId}</Text>
            ) : null}
          </View>
          <TouchableOpacity style={styles.addBtn} onPress={openAdd}>
            <Ionicons name="add" size={18} color={COLORS.navy} />
            <Text style={styles.addText}>Add</Text>
          </TouchableOpacity>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {([
            { key: "ALL", label: `All (${counts.all})` },
            ...(isOwner ? [{ key: "GARAGE_OWNER" as RoleFilter, label: `Owners (${counts.owners})` }] : []),
            { key: "GARAGE_MANAGER", label: `Managers (${counts.managers})` },
            { key: "MECHANIC", label: `Mechanics (${counts.mechanics})` },
          ] as { key: RoleFilter; label: string }[]).map((opt) => {
            const activeChip = roleFilter === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                style={[styles.filterChip, activeChip && styles.filterChipActive]}
                onPress={() => setRoleFilter(opt.key)}
              >
                <Text style={[styles.filterChipText, activeChip && styles.filterChipTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {loading ? <ActivityIndicator color={COLORS.teal} style={{ marginTop: 28 }} /> : null}

        {!loading && filteredMembers.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>
              {roleFilter === "GARAGE_MANAGER"
                ? "No managers added — a garage can operate with 0, 1, or multiple managers."
                : roleFilter === "MECHANIC"
                  ? "No mechanics added yet. Tap Add to assign mechanics to this garage."
                  : "No team members found."}
            </Text>
          </View>
        ) : null}

        {filteredMembers.map((m) => {
          const mRole = highestGarageRole(m.roles);
          const editable = canEditMember(m);
          return (
            <View key={m.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{m.fullName}</Text>
                  <Text style={styles.meta}>{m.email}</Text>
                </View>
                <View style={[styles.badge, !m.active && styles.badgeOff]}>
                  <Text style={[styles.badgeText, !m.active && { color: "#fca5a5" }]}>
                    {mRole ? ROLE_META[mRole].label : "Staff"}
                    {!m.active ? " · Off" : ""}
                  </Text>
                </View>
              </View>

              {editable ? (
                <View style={styles.actionRow}>
                  <TouchableOpacity style={styles.smallBtn} onPress={() => openEdit(m)}>
                    <Ionicons name="create-outline" size={15} color={COLORS.teal} />
                    <Text style={styles.smallBtnText}>Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.smallBtn} onPress={() => handleResetPassword(m)}>
                    <Ionicons name="key-outline" size={15} color={COLORS.teal} />
                    <Text style={styles.smallBtnText}>Reset Password</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <Text style={styles.lockNote}>
                  {m.id === user?.id
                    ? `You (${actualRole ? ROLE_META[actualRole].label : ""})`
                    : mRole === "GARAGE_OWNER"
                      ? "Owner account (protected)"
                      : "Only Owner can manage Managers"}
                </Text>
              )}
            </View>
          );
        })}
      </ScrollView>

      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={() => setModalOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setModalOpen(false)}>
          <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.dialogTitle}>{editing ? "Edit Team Member" : "Add Team Member"}</Text>
            <TextInput
              style={styles.input}
              value={fullName}
              onChangeText={setFullName}
              placeholder="Full name"
              placeholderTextColor={COLORS.muted}
            />
            {!editing ? (
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholder="Email address"
                placeholderTextColor={COLORS.muted}
              />
            ) : null}

            <View style={styles.roleRow}>
              {canManageOwnerView ? (
                <TouchableOpacity
                  style={[styles.roleChip, role === "GARAGE_MANAGER" && styles.roleChipActive]}
                  onPress={() => setRole("GARAGE_MANAGER")}
                >
                  <Text style={[styles.roleChipText, role === "GARAGE_MANAGER" && styles.roleChipTextActive]}>
                    Manager
                  </Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity
                style={[styles.roleChip, role === "MECHANIC" && styles.roleChipActive]}
                onPress={() => setRole("MECHANIC")}
              >
                <Text style={[styles.roleChipText, role === "MECHANIC" && styles.roleChipTextActive]}>
                  Mechanic
                </Text>
              </TouchableOpacity>
            </View>

            {editing ? (
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Account active</Text>
                <Switch
                  value={active}
                  onValueChange={setActive}
                  trackColor={{ false: COLORS.borderDark, true: COLORS.tealDark }}
                  thumbColor={active ? COLORS.teal : COLORS.slate}
                />
              </View>
            ) : null}

            {formErr ? <Text style={styles.error}>{formErr}</Text> : null}
            <View style={styles.dialogActions}>
              <TouchableOpacity onPress={() => setModalOpen(false)} style={styles.cancelBtn}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSave} style={styles.saveBtn} disabled={busy}>
                {busy ? <ActivityIndicator color={COLORS.navy} /> : <Text style={styles.saveText}>Save</Text>}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={Boolean(tempPwInfo)} transparent animationType="fade" onRequestClose={() => setTempPwInfo(null)}>
        <Pressable style={styles.overlay} onPress={() => setTempPwInfo(null)}>
          <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.dialogTitle}>Temporary Password</Text>
            <Text style={styles.sub}>
              Share this once with {tempPwInfo?.email}. They will be asked to change it after signing in.
            </Text>
            <View style={styles.pwBox}>
              <Text style={styles.pwText} selectable>{tempPwInfo?.password}</Text>
            </View>
            <TouchableOpacity style={styles.saveBtn} onPress={() => setTempPwInfo(null)}>
              <Text style={styles.saveText}>Done</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.navy },
  content: { padding: 16, gap: 12, paddingBottom: 36 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { color: COLORS.white, fontSize: 22, fontWeight: "800" },
  sub: { color: COLORS.slate, fontSize: 12.5, lineHeight: 18, marginTop: 2 },
  garageIdLine: { color: COLORS.teal, fontSize: 11, fontWeight: "700", marginTop: 3 },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.navy2,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  filterChipText: { color: COLORS.slate, fontSize: 12, fontWeight: "700" },
  filterChipTextActive: { color: COLORS.navy },
  notice: { color: "#6ee7b7", fontSize: 13, fontWeight: "700" },
  error: { color: "#fca5a5", fontSize: 13 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.teal,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  addText: { color: COLORS.navy, fontSize: 13.5, fontWeight: "800" },
  card: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 15,
    gap: 8,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  name: { color: COLORS.white, fontSize: 15.5, fontWeight: "800" },
  meta: { color: COLORS.slate, fontSize: 12.5, marginTop: 2 },
  badge: {
    backgroundColor: "rgba(0,245,233,0.14)",
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.35)",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  badgeOff: { backgroundColor: "rgba(220,38,38,0.18)", borderColor: "rgba(248,113,113,0.4)" },
  badgeText: { color: COLORS.teal, fontSize: 11, fontWeight: "700" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 2 },
  smallBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.38)",
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  smallBtnText: { color: COLORS.teal, fontSize: 12, fontWeight: "700" },
  lockNote: { color: COLORS.muted, fontSize: 11.5, fontStyle: "italic" },
  emptyBox: { alignItems: "center", justifyContent: "center", padding: 36, gap: 10 },
  emptyText: { color: COLORS.slate, fontSize: 13.5, textAlign: "center", lineHeight: 20 },
  overlay: { flex: 1, backgroundColor: "rgba(1,12,28,0.75)", justifyContent: "center", padding: 20 },
  dialog: { backgroundColor: COLORS.navy2, borderRadius: 16, borderWidth: 1, borderColor: COLORS.borderDark, padding: 20, gap: 10 },
  dialogTitle: { color: COLORS.white, fontSize: 18, fontWeight: "800" },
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
  roleRow: { flexDirection: "row", gap: 8 },
  roleChip: {
    flex: 1,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.32)",
    backgroundColor: COLORS.inputDark,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  roleChipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  roleChipText: { color: COLORS.white, fontSize: 13, fontWeight: "700" },
  roleChipTextActive: { color: COLORS.navy },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 4 },
  switchLabel: { color: COLORS.white, fontSize: 13.5, fontWeight: "600" },
  dialogActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 4 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  cancelText: { color: COLORS.slate, fontWeight: "600" },
  saveBtn: { backgroundColor: COLORS.teal, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10, alignItems: "center", minWidth: 80 },
  saveText: { color: COLORS.navy, fontWeight: "800" },
  pwBox: {
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.teal,
    borderRadius: 10,
    padding: 14,
    alignItems: "center",
  },
  pwText: { color: COLORS.teal, fontSize: 18, fontWeight: "800", letterSpacing: 1 },
});

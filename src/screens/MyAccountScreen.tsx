import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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
import { api } from "../services/api";
import { COLORS } from "../theme/colors";
import type { GarageProfile } from "../types/api";
import { formatStaffContact } from "../utils/format";

export function MyAccountScreen() {
  const { apiBaseUrl, categoryName } = useApp();
  const { token, user, managesGarage, signOut, handleUnauthorized, changePassword } = useGarageAuth();

  const [garage, setGarage] = useState<GarageProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [pwOpen, setPwOpen] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwErr, setPwErr] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setError("");
    try {
      const g = await api.getMyGarage(apiBaseUrl, token);
      setGarage(g);
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not load account details.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiBaseUrl, token, handleUnauthorized]);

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

  const displayName = user?.fullName?.trim() || "—";
  const displayContact = formatStaffContact(user?.email);
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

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
        <Text style={styles.pageTitle}>My Account</Text>

        {user?.mustChangePassword ? (
          <TouchableOpacity style={styles.warnBanner} onPress={() => setPwOpen(true)}>
            <Ionicons name="warning-outline" size={18} color="#fcd34d" />
            <Text style={styles.warnText}>Temporary password active — tap here to change it.</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.heroCard}>
          <View style={styles.avatar}>
            {initials ? (
              <Text style={styles.avatarText}>{initials}</Text>
            ) : (
              <Ionicons name="person" size={26} color={COLORS.teal} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroName}>{displayName}</Text>
            {displayContact ? <Text style={styles.heroSub}>{displayContact}</Text> : null}
          </View>
        </View>

        {loading ? (
          <ActivityIndicator color={COLORS.teal} style={{ marginTop: 28 }} />
        ) : error ? (
          <View style={styles.card}>
            <Text style={styles.error}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={load}>
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>{managesGarage ? "Partner Details" : "My Details"}</Text>
              <InfoRow icon="person-outline" label="Full Name" value={displayName} />
              <InfoRow
                icon={displayContact.startsWith("+") ? "call-outline" : "mail-outline"}
                label={displayContact.startsWith("+") ? "Mobile Number" : "Login Email"}
                value={displayContact || "—"}
              />
              <InfoRow
                icon="business-outline"
                label={managesGarage ? "Primary Garage" : "Garage"}
                value={garage?.name || "—"}
              />
              <InfoRow
                icon="location-outline"
                label="Address"
                value={[garage?.area, garage?.address].filter(Boolean).join(" · ") || "—"}
              />
              {managesGarage ? (
                <>
                  {garage?.contactName ? (
                    <InfoRow icon="person-circle-outline" label="Contact Person" value={garage.contactName} />
                  ) : null}
                  <InfoRow icon="call-outline" label="Garage Phone" value={garage?.phone || "—"} />
                  <InfoRow icon="mail-outline" label="Garage Email" value={garage?.email || "—"} />
                  <InfoRow
                    icon="document-text-outline"
                    label="Trade Licence"
                    value={garage?.tradeLicenseNumber || "—"}
                  />
                </>
              ) : null}
            </View>

            {managesGarage && garage?.categoryCodes?.length ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Services Offered</Text>
                <View style={styles.pills}>
                  {garage.categoryCodes.map((code) => (
                    <View key={code} style={styles.pill}>
                      <Text style={styles.pillText}>{categoryName(code)}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            <View style={styles.card}>
              <TouchableOpacity
                style={styles.guideHeader}
                onPress={() => setGuideOpen((v) => !v)}
                activeOpacity={0.8}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                  <Ionicons name="book-outline" size={18} color={COLORS.teal} />
                  <Text style={styles.sectionTitle}>
                    {managesGarage ? "Partner Do's & Don'ts" : "Service Guidelines"}
                  </Text>
                </View>
                <Ionicons
                  name={guideOpen ? "chevron-up" : "chevron-down"}
                  size={18}
                  color={COLORS.slate}
                />
              </TouchableOpacity>

              {guideOpen ? (
                <View style={styles.guideList}>
                  {(managesGarage
                    ? [
                        { ok: true, text: "Only accept jobs your workshop can deliver on time." },
                        { ok: true, text: "Assign technicians promptly (target 100%)." },
                        { ok: true, text: "Quote materials upfront within 24 hours — no surprises." },
                        { ok: true, text: "Communicate any delays within 15 minutes." },
                        { ok: true, text: "Close completed jobs immediately (same day)." },
                        { ok: false, text: "Don't take direct bookings or share customer info." },
                        { ok: false, text: "Don't change booking dates without contacting the customer first." },
                      ]
                    : [
                        { ok: true, text: "Tap En Route 30 minutes before start to notify the customer." },
                        { ok: true, text: "Wear proper uniform, carry EID, and bring required tools." },
                        { ok: true, text: "Mark jobs completed immediately once finished." },
                        { ok: false, text: "Don't start extra work without customer approval." },
                        { ok: false, text: "Don't share customer details or take direct bookings." },
                      ]
                  ).map((item) => (
                    <View key={item.text} style={styles.guideRow}>
                      <Ionicons
                        name={item.ok ? "checkmark-circle" : "close-circle"}
                        size={16}
                        color={item.ok ? "#6ee7b7" : "#fca5a5"}
                      />
                      <Text style={styles.guideText}>{item.text}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </>
        )}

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
              placeholder="New password (min 8 chars)"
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

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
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
  pageTitle: { color: COLORS.white, fontSize: 22, fontWeight: "800" },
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
  heroCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.22)",
    padding: 16,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(0,245,233,0.14)",
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.38)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: COLORS.teal, fontSize: 20, fontWeight: "800" },
  heroName: { color: COLORS.white, fontSize: 18, fontWeight: "800" },
  heroSub: { color: COLORS.slate, fontSize: 13, marginTop: 2 },
  card: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 16,
    gap: 12,
  },
  sectionTitle: { color: COLORS.white, fontSize: 15.5, fontWeight: "800" },
  detailRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  detailLabel: { color: COLORS.muted, fontSize: 11.5, fontWeight: "600" },
  detailValue: { color: COLORS.white, fontSize: 13.5, marginTop: 1 },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: {
    backgroundColor: "rgba(0,245,233,0.14)",
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.35)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: { color: COLORS.teal, fontSize: 11.5, fontWeight: "700" },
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
  guideHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  guideList: { gap: 9, borderTopWidth: 1, borderTopColor: COLORS.borderDark, paddingTop: 10 },
  guideRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  guideText: { color: "#e2e8f0", fontSize: 13, lineHeight: 18, flex: 1 },
});

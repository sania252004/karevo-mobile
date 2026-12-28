import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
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
import { DAYS, type DayHours } from "../types/api";
import { DAY_LABELS } from "../utils/format";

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

export function HoursScreen() {
  const { apiBaseUrl } = useApp();
  const { token, managesGarage, handleUnauthorized } = useGarageAuth();

  const [week, setWeek] = useState<DayHours[]>(() => toWeek([]));
  const [openNow, setOpenNow] = useState<boolean | null>(null);
  const [hoursSet, setHoursSet] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setError("");
    try {
      const res = await api.getHours(apiBaseUrl, token);
      setWeek(toWeek(res.days ?? []));
      setOpenNow(Boolean(res.status?.openNow));
      setHoursSet(Boolean(res.status?.hoursSet));
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not load opening hours.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiBaseUrl, token, handleUnauthorized]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateDay = (index: number, patch: Partial<DayHours>) => {
    setWeek((prev) => prev.map((d, i) => (i === index ? { ...d, ...patch } : d)));
    setNotice("");
  };

  const invalid = week.some(
    (d) =>
      d.open &&
      (!TIME_RE.test(d.opensAt || "") || !TIME_RE.test(d.closesAt || "") || (d.opensAt || "") >= (d.closesAt || "")),
  );

  const handleSave = async (daysToSave: DayHours[]) => {
    if (!token) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const payload = daysToSave.map((d) => (d.open ? d : { day: d.day, open: false }));
      const res = await api.saveHours(apiBaseUrl, token, payload);
      setWeek(toWeek(res.days ?? []));
      setOpenNow(Boolean(res.status?.openNow));
      setHoursSet(Boolean(res.status?.hoursSet));
      setNotice(daysToSave.length ? "Opening hours saved." : "Hours cleared (shown as always open).");
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not save hours.");
    } finally {
      setSaving(false);
    }
  };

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
        <Text style={styles.title}>Working Hours</Text>
        <Text style={styles.sub}>
          UAE time (24h format, e.g. 08:00 to 20:00).{" "}
          {openNow != null
            ? hoursSet
              ? openNow
                ? "Currently Open."
                : "Currently Closed."
              : "Not set (always open)."
            : ""}
        </Text>

        {!managesGarage ? (
          <Text style={styles.hint}>Read-only — only garage partners and managers can change hours.</Text>
        ) : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {loading ? (
          <ActivityIndicator color={COLORS.teal} style={{ marginTop: 40 }} />
        ) : (
          <View style={styles.card}>
            {week.map((day, index) => (
              <View key={day.day} style={[styles.row, index > 0 && styles.rowBorder]}>
                <View style={styles.dayTop}>
                  <Text style={styles.dayName}>{DAY_LABELS[day.day]}</Text>
                  <View style={styles.switchWrap}>
                    <Text style={[styles.switchLabel, { color: day.open ? COLORS.teal : COLORS.slate }]}>
                      {day.open ? "Open" : "Closed"}
                    </Text>
                    <Switch
                      value={day.open}
                      disabled={!managesGarage}
                      onValueChange={(v) => updateDay(index, { open: v })}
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
                        editable={managesGarage}
                        onChangeText={(t) => updateDay(index, { opensAt: t })}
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
                        editable={managesGarage}
                        onChangeText={(t) => updateDay(index, { closesAt: t })}
                        placeholder="20:00"
                        placeholderTextColor={COLORS.muted}
                        maxLength={5}
                      />
                    </View>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        )}

        {managesGarage && !loading ? (
          <View style={styles.actions}>
            {invalid ? <Text style={styles.error}>Use HH:mm format and ensure opening time is before closing time.</Text> : null}
            <TouchableOpacity
              style={[styles.saveBtn, (saving || invalid) && { opacity: 0.55 }]}
              onPress={() => handleSave(week)}
              disabled={saving || invalid}
            >
              {saving ? <ActivityIndicator color={COLORS.navy} /> : <Text style={styles.saveText}>Save Hours</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={styles.clearBtn} onPress={() => handleSave([])} disabled={saving}>
              <Text style={styles.clearText}>Clear Hours (Always Open)</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.navy },
  content: { flexGrow: 1, padding: 16, gap: 12, paddingBottom: 36 },
  title: { color: COLORS.white, fontSize: 22, fontWeight: "800" },
  sub: { color: COLORS.slate, fontSize: 13, lineHeight: 19 },
  hint: { color: "#fcd34d", fontSize: 12.5, fontWeight: "600" },
  notice: { color: "#6ee7b7", fontSize: 13, fontWeight: "700" },
  error: { color: "#fca5a5", fontSize: 12.5 },
  card: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    paddingHorizontal: 14,
  },
  row: { paddingVertical: 12, gap: 8 },
  rowBorder: { borderTopWidth: 1, borderTopColor: COLORS.borderDark },
  dayTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dayName: { color: COLORS.white, fontSize: 14.5, fontWeight: "700" },
  switchWrap: { flexDirection: "row", alignItems: "center", gap: 8 },
  switchLabel: { fontSize: 12.5, fontWeight: "700" },
  timesRow: { flexDirection: "row", gap: 10 },
  timeLabel: { color: COLORS.slate, fontSize: 11, fontWeight: "600", marginBottom: 4 },
  timeInput: {
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 9,
    paddingHorizontal: 10,
    height: 40,
    color: COLORS.white,
    fontSize: 14,
  },
  actions: { gap: 10, marginTop: 4 },
  saveBtn: { backgroundColor: COLORS.teal, borderRadius: 12, height: 48, alignItems: "center", justifyContent: "center" },
  saveText: { color: COLORS.navy, fontSize: 15, fontWeight: "800" },
  clearBtn: {
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 12,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  clearText: { color: COLORS.slate, fontSize: 13.5, fontWeight: "700" },
});

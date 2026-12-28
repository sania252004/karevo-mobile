import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { AppHeader } from "../components/AppHeader";
import { SlaBadge } from "../components/SlaBadge";
import { useApp } from "../context/AppContext";
import { useGarageAuth } from "../context/GarageAuthContext";
import { api } from "../services/api";
import { COLORS } from "../theme/colors";
import { BOOKING_STATUSES, type BookingStatus, type GarageBooking } from "../types/api";
import { formatDateTime, formatMoney, humanize } from "../utils/format";

type FilterOption = "" | "UNASSIGNED" | BookingStatus;
const FILTER_OPTIONS: FilterOption[] = ["", "UNASSIGNED", ...BOOKING_STATUSES];

export function statusColor(status: BookingStatus) {
  if (status === "COMPLETED") return { bg: "rgba(16,185,129,0.2)", fg: "#6ee7b7" };
  if (status === "CANCELLED") return { bg: "rgba(220,38,38,0.2)", fg: "#fca5a5" };
  if (status === "CONFIRMED") return { bg: "rgba(245,158,11,0.2)", fg: "#fcd34d" };
  return { bg: "rgba(0,245,233,0.16)", fg: COLORS.teal };
}

export function BookingsScreen({ onSelectBooking }: { onSelectBooking: (booking: GarageBooking) => void }) {
  const { apiBaseUrl } = useApp();
  const { token, managesGarage, viewingMember, handleUnauthorized } = useGarageAuth();

  const [statusFilter, setStatusFilter] = useState<FilterOption>("");
  const [bookings, setBookings] = useState<GarageBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setError("");
    try {
      const apiStatus = statusFilter && statusFilter !== "UNASSIGNED" ? statusFilter : undefined;
      const list = await api.getBookings(apiBaseUrl, token, apiStatus);
      setBookings(Array.isArray(list) ? list : []);
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not load bookings.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiBaseUrl, token, statusFilter, handleUnauthorized]);

  const hasLoadedRef = useRef(false);

  useEffect(() => {
    setLoading(true);
    void load().then(() => {
      hasLoadedRef.current = true;
    });
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      if (hasLoadedRef.current) void load();
    }, [load]),
  );

  const visibleBookings = useMemo(() => {
    let list = bookings;
    if (viewingMember?.role === "MECHANIC") {
      list = list.filter((b) => b.assignedMechanicId === viewingMember.id);
    }
    if (statusFilter === "UNASSIGNED") {
      list = list.filter((b) => !b.assignedMechanicId && b.status !== "COMPLETED" && b.status !== "CANCELLED");
    }
    return list;
  }, [bookings, statusFilter, viewingMember]);

  const filterList = managesGarage ? FILTER_OPTIONS : FILTER_OPTIONS.filter((o) => o !== "UNASSIGNED");

  const onRefresh = () => {
    setRefreshing(true);
    void load();
  };

  return (
    <View style={styles.screen}>
      <AppHeader />
      <View style={styles.headerBlock}>
        <Text style={styles.title}>
          {managesGarage
            ? "Bookings"
            : viewingMember?.role === "MECHANIC"
              ? `${viewingMember.fullName}'s Tasks`
              : "My Tasks"}
        </Text>
        <Text style={styles.sub}>
          {managesGarage
            ? "All jobs for your garage. Tap a job to assign a technician."
            : viewingMember?.role === "MECHANIC"
              ? `Viewing jobs assigned to ${viewingMember.fullName}.`
              : "Tasks assigned to you in this garage."}
        </Text>
        <ScrollView
          horizontal
          style={styles.filterScroll}
          nestedScrollEnabled
          showsHorizontalScrollIndicator={Platform.OS === "web"}
          keyboardShouldPersistTaps="handled"
          overScrollMode="never"
          scrollEventThrottle={16}
          contentContainerStyle={styles.filterRow}
        >
          {filterList.map((opt) => {
            const active = statusFilter === opt;
            return (
              <TouchableOpacity
                key={opt || "ALL"}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setStatusFilter(opt)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {opt === "UNASSIGNED" ? "Unassigned" : opt ? humanize(opt) : "All"}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator color={COLORS.teal} style={{ marginTop: 40 }} />
      ) : error ? (
        <View style={styles.emptyBox}>
          <Text style={styles.error}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={load}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          style={styles.flatList}
          data={visibleBookings}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          overScrollMode="never"
          scrollEventThrottle={16}
          showsVerticalScrollIndicator
          keyboardShouldPersistTaps="handled"
          removeClippedSubviews={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={COLORS.teal}
              colors={[COLORS.teal]}
              progressBackgroundColor={COLORS.navy2}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="calendar-outline" size={40} color={COLORS.slate} />
              <Text style={styles.emptyText}>No bookings found for this filter.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const badge = statusColor(item.status);
            const vehicle = [item.vehicle?.year, item.vehicle?.make, item.vehicle?.model, item.vehicle?.plate]
              .filter(Boolean)
              .join(" ");
            return (
              <TouchableOpacity style={styles.card} onPress={() => onSelectBooking(item)} activeOpacity={0.8}>
                <View style={styles.cardTop}>
                  <Text style={styles.ref}>{item.reference}</Text>
                  <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.statusText, { color: badge.fg }]}>{humanize(item.status)}</Text>
                  </View>
                </View>
                <Text style={styles.service}>{item.serviceTitle}</Text>
                <Text style={styles.meta}>
                  {[item.customerName, vehicle].filter(Boolean).join(" · ")}
                </Text>
                <View style={styles.rowBetween}>
                  <Text style={styles.metaSmall}>
                    {item.scheduledAt ? formatDateTime(item.scheduledAt) : "Unscheduled"} ·{" "}
                    <Text style={!item.assignedMechanicName ? { color: "#fcd34d", fontWeight: "700" } : undefined}>
                      {item.assignedMechanicName || "Unassigned"}
                    </Text>
                  </Text>
                  <Text style={styles.price}>{formatMoney(item.total, item.currency)}</Text>
                </View>
                <View style={styles.slaRow}>
                  <SlaBadge label="Accept" clock={item.sla.acceptance} />
                  {item.sla.completion.state !== "NOT_STARTED" ? (
                    <SlaBadge label="Finish" clock={item.sla.completion} />
                  ) : null}
                  <SlaBadge label="Reply" clock={item.sla.reply} />
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.navy },
  headerBlock: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 },
  title: { color: COLORS.white, fontSize: 22, fontWeight: "800" },
  sub: { color: COLORS.slate, fontSize: 13, marginTop: 2 },
  filterScroll: { flexGrow: 0 },
  filterRow: { gap: 8, paddingTop: 12, paddingBottom: 4 },
  chip: {
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    backgroundColor: COLORS.navy2,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  chipText: { color: COLORS.slate, fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: COLORS.navy },
  flatList: { flex: 1 },
  list: { flexGrow: 1, padding: 16, paddingTop: 8, gap: 12, paddingBottom: 32 },
  card: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 15,
    gap: 6,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  ref: { color: COLORS.teal, fontSize: 12.5, fontWeight: "800", letterSpacing: 0.4 },
  statusBadge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  statusText: { fontSize: 11, fontWeight: "800" },
  service: { color: COLORS.white, fontSize: 15.5, fontWeight: "800" },
  meta: { color: "#cbd5e1", fontSize: 12.5 },
  metaSmall: { color: COLORS.slate, fontSize: 11.5, flex: 1 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 2 },
  price: { color: COLORS.white, fontSize: 14, fontWeight: "800" },
  slaRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 4 },
  emptyBox: { alignItems: "center", justifyContent: "center", padding: 36, gap: 10 },
  emptyText: { color: COLORS.slate, fontSize: 13.5, textAlign: "center" },
  error: { color: "#fca5a5", fontSize: 13, textAlign: "center" },
  retryBtn: { backgroundColor: COLORS.teal, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 },
  retryText: { color: COLORS.navy, fontWeight: "800" },
});

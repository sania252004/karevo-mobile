import { Ionicons } from "@expo/vector-icons";
import React, { useMemo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { COLORS } from "../theme/colors";
import type { GarageBooking, GarageProfile } from "../types/api";

interface Props {
  garage: GarageProfile;
  bookings: GarageBooking[];
  onOpenBookings?: () => void;
}

export function PartnerKpiCard({ garage, bookings, onOpenBookings }: Props) {
  const stats = useMemo(() => {
    const activeOrDone = bookings.filter((b) => b.status !== "CANCELLED");
    const assignedCount = activeOrDone.filter((b) => Boolean(b.assignedMechanicId)).length;
    const assignmentRate =
      activeOrDone.length > 0 ? Math.round((assignedCount / activeOrDone.length) * 100) : null;

    const completedCount = bookings.filter((b) => b.status === "COMPLETED").length;
    const closureRate =
      activeOrDone.length > 0 ? Math.round((completedCount / activeOrDone.length) * 100) : null;

    const awaitingAcceptance = bookings.filter(
      (b) => !b.acceptedAt && b.status !== "COMPLETED" && b.status !== "CANCELLED",
    ).length;
    const unassignedOpen = bookings.filter(
      (b) => !b.assignedMechanicId && b.status !== "COMPLETED" && b.status !== "CANCELLED",
    ).length;

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const todayJobs = activeOrDone.filter((b) => {
      if (!b.scheduledAt) return false;
      const d = new Date(b.scheduledAt);
      if (Number.isNaN(d.getTime())) return false;
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return k === todayKey;
    }).length;

    return {
      assignmentRate,
      closureRate,
      awaitingAcceptance,
      unassignedOpen,
      todayJobs,
    };
  }, [bookings]);

  const rating = garage.rating != null ? Number(garage.rating) : null;
  const ratingGood = rating != null && rating >= 4.7;
  const assignGood = stats.assignmentRate == null || stats.assignmentRate >= 100;
  const hasTodo = stats.awaitingAcceptance > 0 || stats.unassignedOpen > 0 || stats.todayJobs > 0;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Performance KPIs</Text>
        <Text style={styles.sub}>Targets</Text>
      </View>

      <View style={styles.grid}>
        <View style={styles.tile}>
          <Text style={styles.tileLabel}>Avg Rating</Text>
          <Text style={styles.tileVal}>{rating != null ? rating.toFixed(1) : "—"}</Text>
          <Text style={[styles.tileTarget, { color: rating == null ? COLORS.slate : ratingGood ? "#6ee7b7" : "#fcd34d" }]}>
            Target 4.7+
          </Text>
        </View>

        <View style={styles.tile}>
          <Text style={styles.tileLabel}>Tech Assigned</Text>
          <Text style={styles.tileVal}>{stats.assignmentRate != null ? `${stats.assignmentRate}%` : "—"}</Text>
          <Text style={[styles.tileTarget, { color: assignGood ? "#6ee7b7" : "#fcd34d" }]}>
            Target 100%
          </Text>
        </View>

        <View style={styles.tile}>
          <Text style={styles.tileLabel}>Jobs Closed</Text>
          <Text style={styles.tileVal}>{stats.closureRate != null ? `${stats.closureRate}%` : "—"}</Text>
          <Text style={styles.tileTarget}>Same day</Text>
        </View>
      </View>

      {hasTodo ? (
        <TouchableOpacity style={styles.todoBanner} onPress={onOpenBookings} activeOpacity={0.85}>
          <Ionicons name="checkmark-done-circle" size={18} color={COLORS.teal} />
          <Text style={styles.todoText} numberOfLines={2}>
            {[
              stats.todayJobs > 0 ? `${stats.todayJobs} today` : "",
              stats.awaitingAcceptance > 0 ? `${stats.awaitingAcceptance} to accept` : "",
              stats.unassignedOpen > 0 ? `${stats.unassignedOpen} unassigned` : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={COLORS.teal} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 16,
    gap: 12,
  },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: COLORS.white, fontSize: 15.5, fontWeight: "800" },
  sub: { color: COLORS.slate, fontSize: 11.5, fontWeight: "600" },
  grid: { flexDirection: "row", gap: 8 },
  tile: {
    flex: 1,
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 12,
    padding: 10,
    gap: 3,
  },
  tileLabel: { color: COLORS.slate, fontSize: 10.5, fontWeight: "600" },
  tileVal: { color: COLORS.white, fontSize: 20, fontWeight: "800" },
  tileTarget: { color: COLORS.tealSoft, fontSize: 10.5, fontWeight: "700" },
  todoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(0,245,233,0.1)",
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.28)",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  todoText: { color: COLORS.white, fontSize: 12.5, fontWeight: "700", flex: 1 },
});

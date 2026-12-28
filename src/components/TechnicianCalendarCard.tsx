import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { COLORS } from "../theme/colors";
import type { BookingStatus, GarageBooking } from "../types/api";
import { formatTimeOnly, humanize } from "../utils/format";

interface Props {
  bookings: GarageBooking[];
  label?: string;
  onSelectBooking?: (booking: GarageBooking) => void;
}

const WEEKDAY_SHORT = ["M", "T", "W", "T", "F", "S", "S"];

function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function startOfWeekMonday(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const jsDay = copy.getDay(); // 0=Sun..6=Sat
  const diff = (jsDay + 6) % 7;
  copy.setDate(copy.getDate() - diff);
  return copy;
}

function addDays(d: Date, n: number): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() + n);
  return copy;
}

function statusAccent(status: BookingStatus): string {
  if (status === "COMPLETED") return "#10b981";
  if (status === "CANCELLED") return "#ef4444";
  if (status === "CONFIRMED") return "#f59e0b";
  return COLORS.teal;
}

function formatMonthYear(d: Date): string {
  return d.toLocaleDateString("en-AE", { month: "long", year: "numeric" });
}

function formatFullDay(d: Date): string {
  return d.toLocaleDateString("en-AE", { weekday: "long", day: "numeric", month: "short" });
}

export function TechnicianCalendarCard({ bookings, label, onSelectBooking }: Props) {
  const [now, setNow] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [weekStart, setWeekStart] = useState(() => startOfWeekMonday(new Date()));

  // Live clock tick every 30s so "Today", alerts, and live status stay up to date.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const todayKey = dateKey(now);
  const selectedKey = dateKey(selectedDate);

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart],
  );

  const { byDate, unscheduled } = useMemo(() => {
    const map: Record<string, GarageBooking[]> = {};
    const noDate: GarageBooking[] = [];
    for (const b of bookings) {
      if (!b.scheduledAt) {
        if (b.status !== "COMPLETED" && b.status !== "CANCELLED") noDate.push(b);
        continue;
      }
      const d = new Date(b.scheduledAt);
      if (Number.isNaN(d.getTime())) {
        if (b.status !== "COMPLETED" && b.status !== "CANCELLED") noDate.push(b);
        continue;
      }
      const k = dateKey(d);
      if (!map[k]) map[k] = [];
      map[k].push(b);
    }
    for (const k of Object.keys(map)) {
      map[k].sort((a, b) => new Date(a.scheduledAt || 0).getTime() - new Date(b.scheduledAt || 0).getTime());
    }
    return { byDate: map, unscheduled: noDate };
  }, [bookings]);

  const tomorrowDate = addDays(now, 1);
  const tomorrowKey = dateKey(tomorrowDate);
  const selectedTasks = byDate[selectedKey] ?? [];
  const todayTasks = (byDate[todayKey] ?? []).filter(
    (b) => b.status !== "COMPLETED" && b.status !== "CANCELLED",
  );
  const tomorrowTasks = (byDate[tomorrowKey] ?? []).filter(
    (b) => b.status !== "COMPLETED" && b.status !== "CANCELLED",
  );
  const nextTodayTask = todayTasks[0] ?? null;

  const isViewingToday = selectedKey === todayKey;

  const jumpToToday = () => {
    const t = new Date();
    setSelectedDate(t);
    setWeekStart(startOfWeekMonday(t));
  };

  const jumpToTomorrow = () => {
    const tm = addDays(new Date(), 1);
    setSelectedDate(tm);
    setWeekStart(startOfWeekMonday(tm));
  };

  const shiftWeek = (deltaWeeks: number) => {
    const nextStart = addDays(weekStart, deltaWeeks * 7);
    setWeekStart(nextStart);
    setSelectedDate(nextStart);
  };

  const liveClockText = now.toLocaleTimeString("en-AE", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <View style={styles.card}>
      {/* Calendar Header */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <View style={styles.liveRow}>
            <View style={styles.liveDot} />
            <Text style={styles.liveLabel}>
              {label ? `${label} · Live · ${liveClockText}` : `Live · ${liveClockText}`}
            </Text>
          </View>
          <Text style={styles.title}>{formatMonthYear(selectedDate)}</Text>
        </View>
        {!isViewingToday ? (
          <TouchableOpacity style={styles.todayBtn} onPress={jumpToToday}>
            <Text style={styles.todayBtnText}>Today</Text>
          </TouchableOpacity>
        ) : null}
        <View style={styles.navArrows}>
          <TouchableOpacity style={styles.arrowBtn} onPress={() => shiftWeek(-1)} accessibilityLabel="Previous week">
            <Ionicons name="chevron-back" size={18} color={COLORS.teal} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.arrowBtn} onPress={() => shiftWeek(1)} accessibilityLabel="Next week">
            <Ionicons name="chevron-forward" size={18} color={COLORS.teal} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Today / Tomorrow Quick Pills */}
      <View style={styles.quickRow}>
        <TouchableOpacity
          style={[styles.quickPill, isViewingToday && styles.quickPillActive]}
          onPress={jumpToToday}
        >
          <Text style={[styles.quickLabel, isViewingToday && styles.quickLabelActive]}>Today</Text>
          <Text style={[styles.quickCount, isViewingToday && styles.quickCountActive]}>
            {todayTasks.length}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.quickPill, selectedKey === tomorrowKey && styles.quickPillActive]}
          onPress={jumpToTomorrow}
        >
          <Text style={[styles.quickLabel, selectedKey === tomorrowKey && styles.quickLabelActive]}>
            Tomorrow
          </Text>
          <Text style={[styles.quickCount, selectedKey === tomorrowKey && styles.quickCountActive]}>
            {tomorrowTasks.length}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Google Calendar-style Week Strip */}
      <View style={styles.weekRow}>
        {weekDays.map((d, idx) => {
          const k = dateKey(d);
          const isToday = k === todayKey;
          const isSelected = k === selectedKey;
          const count = (byDate[k] ?? []).filter(
            (b) => b.status !== "COMPLETED" && b.status !== "CANCELLED",
          ).length;
          const completedCount = (byDate[k] ?? []).filter((b) => b.status === "COMPLETED").length;

          return (
            <TouchableOpacity
              key={k}
              style={styles.dayCell}
              onPress={() => setSelectedDate(d)}
              activeOpacity={0.75}
            >
              <Text style={[styles.weekdayText, isSelected && styles.weekdaySelected]}>
                {WEEKDAY_SHORT[idx]}
              </Text>
              <View
                style={[
                  styles.dayCircle,
                  isToday && !isSelected && styles.dayCircleToday,
                  isSelected && styles.dayCircleSelected,
                ]}
              >
                <Text
                  style={[
                    styles.dayNum,
                    isToday && !isSelected && styles.dayNumToday,
                    isSelected && styles.dayNumSelected,
                  ]}
                >
                  {d.getDate()}
                </Text>
              </View>
              <View style={styles.dotsRow}>
                {count > 0 ? (
                  <View style={[styles.taskDot, isSelected && { backgroundColor: COLORS.teal }]} />
                ) : completedCount > 0 ? (
                  <View style={[styles.taskDot, { backgroundColor: "#10b981" }]} />
                ) : (
                  <View style={styles.taskDotEmpty} />
                )}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Live Daily Notification Banner */}
      {todayTasks.length > 0 ? (
        <TouchableOpacity style={styles.alertBanner} onPress={jumpToToday} activeOpacity={0.85}>
          <Ionicons name="notifications" size={16} color={COLORS.teal} />
          <Text style={styles.alertText}>
            {todayTasks.length === 1
              ? "1 task scheduled for today"
              : `${todayTasks.length} tasks scheduled for today`}
            {nextTodayTask?.scheduledAt ? ` · Next at ${formatTimeOnly(nextTodayTask.scheduledAt)}` : ""}
          </Text>
        </TouchableOpacity>
      ) : null}

      {/* Selected Day Agenda */}
      <View style={styles.agendaHeader}>
        <Text style={styles.agendaTitle}>
          {isViewingToday ? `Today · ${formatFullDay(selectedDate)}` : formatFullDay(selectedDate)}
        </Text>
        <Text style={styles.agendaCount}>
          {selectedTasks.length} {selectedTasks.length === 1 ? "task" : "tasks"}
        </Text>
      </View>

      {selectedTasks.length === 0 ? (
        <View style={styles.emptyDay}>
          <Ionicons name="checkmark-circle-outline" size={24} color={COLORS.slate} />
          <Text style={styles.emptyText}>No tasks scheduled for this day.</Text>
        </View>
      ) : (
        <View style={styles.eventsList}>
          {selectedTasks.map((task) => {
            const accent = statusAccent(task.status);
            const vehicle = [task.vehicle?.year, task.vehicle?.make, task.vehicle?.model, task.vehicle?.plate]
              .filter(Boolean)
              .join(" ");
            return (
              <TouchableOpacity
                key={task.id}
                style={[styles.eventRow, { borderLeftColor: accent }]}
                activeOpacity={0.8}
                onPress={() => onSelectBooking?.(task)}
              >
                <View style={styles.timeCol}>
                  <Text style={styles.eventTime}>
                    {task.scheduledAt ? formatTimeOnly(task.scheduledAt) : "Anytime"}
                  </Text>
                  <Text style={[styles.eventStatus, { color: accent }]}>{humanize(task.status)}</Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.eventTitle} numberOfLines={1}>
                    {task.serviceTitle}
                  </Text>
                  <Text style={styles.eventMeta} numberOfLines={1}>
                    {[task.customerName, vehicle].filter(Boolean).join(" · ") || task.reference}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={COLORS.slate} />
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Anytime / Unscheduled Active Jobs */}
      {unscheduled.length > 0 ? (
        <View style={styles.unscheduledWrap}>
          <Text style={styles.unscheduledTitle}>Unscheduled ({unscheduled.length})</Text>
          {unscheduled.map((task) => {
            const accent = statusAccent(task.status);
            return (
              <TouchableOpacity
                key={task.id}
                style={[styles.eventRow, { borderLeftColor: accent }]}
                activeOpacity={0.8}
                onPress={() => onSelectBooking?.(task)}
              >
                <View style={styles.timeCol}>
                  <Text style={styles.eventTime}>Anytime</Text>
                  <Text style={[styles.eventStatus, { color: accent }]}>{humanize(task.status)}</Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.eventTitle} numberOfLines={1}>
                    {task.serviceTitle}
                  </Text>
                  <Text style={styles.eventMeta} numberOfLines={1}>
                    {task.customerName || task.reference}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={COLORS.slate} />
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.22)",
    padding: 15,
    gap: 12,
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  liveRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 2 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#10b981" },
  liveLabel: { color: "#6ee7b7", fontSize: 11, fontWeight: "700" },
  title: { color: COLORS.white, fontSize: 17, fontWeight: "800" },
  todayBtn: {
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.4)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  todayBtnText: { color: COLORS.teal, fontSize: 11.5, fontWeight: "700" },
  navArrows: { flexDirection: "row", alignItems: "center", gap: 2 },
  arrowBtn: { padding: 5, borderRadius: 8, backgroundColor: COLORS.inputDark },
  quickRow: { flexDirection: "row", gap: 8 },
  quickPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  quickPillActive: {
    borderColor: COLORS.teal,
    backgroundColor: "rgba(0,245,233,0.12)",
  },
  quickLabel: { color: COLORS.slate, fontSize: 12.5, fontWeight: "700" },
  quickLabelActive: { color: COLORS.teal },
  quickCount: { color: COLORS.white, fontSize: 13.5, fontWeight: "800" },
  quickCountActive: { color: COLORS.teal },
  weekRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: COLORS.borderDark,
  },
  dayCell: { flex: 1, alignItems: "center", gap: 5, paddingVertical: 4 },
  weekdayText: { color: COLORS.slate, fontSize: 11, fontWeight: "700" },
  weekdaySelected: { color: COLORS.teal },
  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  dayCircleToday: {
    borderWidth: 1.5,
    borderColor: COLORS.teal,
  },
  dayCircleSelected: {
    backgroundColor: COLORS.teal,
  },
  dayNum: { color: COLORS.white, fontSize: 13.5, fontWeight: "700" },
  dayNumToday: { color: COLORS.teal },
  dayNumSelected: { color: COLORS.navy, fontWeight: "800" },
  dotsRow: { height: 6, alignItems: "center", justifyContent: "center" },
  taskDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: "#fcd34d" },
  taskDotEmpty: { width: 5, height: 5, opacity: 0 },
  alertBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(0,245,233,0.1)",
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.3)",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  alertText: { color: COLORS.tealSoft, fontSize: 12.5, fontWeight: "700", flex: 1 },
  agendaHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  agendaTitle: { color: COLORS.white, fontSize: 13.5, fontWeight: "800" },
  agendaCount: { color: COLORS.slate, fontSize: 12, fontWeight: "600" },
  emptyDay: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: COLORS.inputDark,
    borderRadius: 12,
    paddingVertical: 18,
    paddingHorizontal: 12,
  },
  emptyText: { color: COLORS.slate, fontSize: 13, fontWeight: "600" },
  eventsList: { gap: 8 },
  eventRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderLeftWidth: 4,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  timeCol: { width: 68, gap: 2 },
  eventTime: { color: COLORS.white, fontSize: 12.5, fontWeight: "800" },
  eventStatus: { fontSize: 10.5, fontWeight: "700" },
  eventTitle: { color: COLORS.white, fontSize: 13.5, fontWeight: "700" },
  eventMeta: { color: COLORS.slate, fontSize: 11.5 },
  unscheduledWrap: { gap: 8, borderTopWidth: 1, borderTopColor: COLORS.borderDark, paddingTop: 10 },
  unscheduledTitle: { color: COLORS.slate, fontSize: 12, fontWeight: "700" },
});

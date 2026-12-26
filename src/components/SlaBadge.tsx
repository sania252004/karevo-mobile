import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { COLORS } from "../theme/colors";
import type { SlaClock } from "../types/api";
import { formatDateTime } from "../utils/format";

const FRIENDLY_LABELS: Record<string, Record<string, string>> = {
  Accept: {
    ON_TRACK: "Accept on track",
    DUE_SOON: "Accept due soon",
    BREACHED: "Acceptance overdue",
    MET: "Accepted on time",
    MET_LATE: "Accepted late",
  },
  Finish: {
    ON_TRACK: "Finish on track",
    DUE_SOON: "Finish due soon",
    BREACHED: "Completion overdue",
    MET: "Finished on time",
    MET_LATE: "Finished late",
  },
  Reply: {
    ON_TRACK: "Reply on track",
    DUE_SOON: "Reply due soon",
    BREACHED: "Reply overdue",
    MET: "Replied on time",
    MET_LATE: "Replied late",
  },
};

const FALLBACK_STATE: Record<string, string> = {
  ON_TRACK: "On track",
  DUE_SOON: "Due soon",
  BREACHED: "Overdue",
  MET: "On time",
  MET_LATE: "Done late",
};

export function SlaBadge({ label, clock }: { label: string; clock: SlaClock }) {
  if (!clock || clock.state === "NOT_STARTED" || clock.state === "NONE") return null;

  const isBad = clock.state === "BREACHED" || clock.state === "MET_LATE";
  const isWarn = clock.state === "DUE_SOON";
  const isGood = clock.state === "MET" || clock.state === "ON_TRACK";

  const bg = isBad ? "rgba(220,38,38,0.18)" : isWarn ? "rgba(245,158,11,0.2)" : isGood ? "rgba(16,185,129,0.18)" : COLORS.cardDark;
  const fg = isBad ? "#fca5a5" : isWarn ? "#fcd34d" : isGood ? "#6ee7b7" : COLORS.slate;
  const border = isBad ? "rgba(248,113,113,0.4)" : isWarn ? "rgba(251,191,36,0.4)" : "rgba(52,211,153,0.35)";

  const text = FRIENDLY_LABELS[label]?.[clock.state] ?? `${label}: ${FALLBACK_STATE[clock.state] ?? clock.state}`;
  const detail =
    clock.state === "ON_TRACK" || clock.state === "DUE_SOON" || clock.state === "BREACHED"
      ? clock.dueAt ? ` · by ${formatDateTime(clock.dueAt)}` : ""
      : "";

  return (
    <View style={[styles.badge, { backgroundColor: bg, borderColor: border }]}>
      <Text style={[styles.text, { color: fg }]}>
        {text}{detail}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    alignSelf: "flex-start",
  },
  text: { fontSize: 10.5, fontWeight: "700" },
});

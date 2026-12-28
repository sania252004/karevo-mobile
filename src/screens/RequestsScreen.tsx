import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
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
import type { GarageRequest } from "../types/api";
import { DELIVERY_LABELS, formatDateTime, formatMoney, humanize } from "../utils/format";

export function RequestsScreen() {
  const { apiBaseUrl, categoryName } = useApp();
  const { token, managesGarage, handleUnauthorized } = useGarageAuth();

  const [requests, setRequests] = useState<GarageRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [quoting, setQuoting] = useState<GarageRequest | null>(null);
  const [parts, setParts] = useState("");
  const [labor, setLabor] = useState("");
  const [pickupFee, setPickupFee] = useState("");
  const [hours, setHours] = useState("2");
  const [partsWarranty, setPartsWarranty] = useState("6");
  const [laborWarranty, setLaborWarranty] = useState("3");
  const [terms, setTerms] = useState("");
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState("");

  const load = useCallback(async () => {
    if (!token || !managesGarage) {
      setLoading(false);
      return;
    }
    setError("");
    try {
      const list = await api.getRequests(apiBaseUrl, token);
      setRequests(Array.isArray(list) ? list : []);
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not load quote requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiBaseUrl, token, managesGarage, handleUnauthorized]);

  useEffect(() => {
    void load();
  }, [load]);

  const openQuote = (req: GarageRequest) => {
    setQuoting(req);
    setParts("");
    setLabor("");
    setPickupFee("");
    setHours("2");
    setPartsWarranty("6");
    setLaborWarranty("3");
    setTerms("");
    setFormErr("");
  };

  const handleSendQuote = async () => {
    if (!token || !quoting) return;
    if (parts === "" || labor === "" || Number(parts) < 0 || Number(labor) < 0 || Number(hours) < 1) {
      setFormErr("Enter valid parts, labor, and estimated hours (>= 1).");
      return;
    }
    setBusy(true);
    setFormErr("");
    try {
      await api.sendQuote(apiBaseUrl, token, quoting.id, {
        partsAmount: Number(parts),
        laborAmount: Number(labor),
        pickupFee: pickupFee === "" ? null : Number(pickupFee),
        estimatedHours: Math.round(Number(hours)),
        partsWarrantyMonths: Math.round(Number(partsWarranty) || 0),
        laborWarrantyMonths: Math.round(Number(laborWarranty) || 0),
        warrantyTerms: terms.trim(),
      });
      setQuoting(null);
      setNotice("Quote sent successfully.");
      await load();
    } catch (err) {
      handleUnauthorized(err);
      setFormErr(err instanceof Error ? err.message : "Could not send quote.");
    } finally {
      setBusy(false);
    }
  };

  if (!managesGarage) {
    return (
      <View style={styles.screen}>
        <AppHeader />
        <View style={styles.emptyBox}>
          <Ionicons name="lock-closed-outline" size={44} color={COLORS.teal} />
          <Text style={styles.title}>Quote Requests</Text>
          <Text style={styles.emptyText}>
            Only garage partners and managers can view and respond to customer quote requests.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <AppHeader />
      <View style={styles.headerBlock}>
        <Text style={styles.title}>Quote Requests</Text>
        <Text style={styles.sub}>Customer requests your workshop was invited to quote on.</Text>
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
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
          data={requests}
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
              onRefresh={() => {
                setRefreshing(true);
                void load();
              }}
              tintColor={COLORS.teal}
              colors={[COLORS.teal]}
              progressBackgroundColor={COLORS.navy2}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="document-text-outline" size={40} color={COLORS.slate} />
              <Text style={styles.emptyText}>No quote requests waiting right now.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const vehicle = [item.vehicle?.year, item.vehicle?.make, item.vehicle?.model].filter(Boolean).join(" ");
            const canQuote = item.status === "AWAITING_QUOTES" && !item.myQuote;
            const quoteTotal = item.myQuote
              ? item.myQuote.partsAmount + item.myQuote.laborAmount + item.myQuote.pickupFee
              : 0;
            return (
              <View style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.service} numberOfLines={1}>
                    {item.categoryCode ? categoryName(item.categoryCode) : item.title}
                  </Text>
                  <View
                    style={[
                      styles.badge,
                      item.status === "AWAITING_QUOTES"
                        ? { backgroundColor: "rgba(245,158,11,0.2)" }
                        : item.status === "BOOKED"
                          ? { backgroundColor: "rgba(16,185,129,0.2)" }
                          : { backgroundColor: COLORS.cardDark },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        item.status === "AWAITING_QUOTES"
                          ? { color: "#fcd34d" }
                          : item.status === "BOOKED"
                            ? { color: "#6ee7b7" }
                            : { color: COLORS.slate },
                      ]}
                    >
                      {humanize(item.status)}
                    </Text>
                  </View>
                </View>

                <Text style={styles.desc}>{item.issueDescription}</Text>
                <Text style={styles.meta}>
                  {[vehicle, humanize(item.deliveryMode, DELIVERY_LABELS), item.area].filter(Boolean).join(" · ")}
                </Text>
                <Text style={styles.metaSmall}>
                  {item.preferredStart ? `Wanted ${formatDateTime(item.preferredStart)} · ` : ""}
                  {item.quotesReceived}/{item.maxQuotes} quotes received
                </Text>
                {item.notes ? <Text style={styles.metaSmall}>Notes: {item.notes}</Text> : null}

                {item.myQuote ? (
                  <View style={styles.quotedBox}>
                    <Text style={styles.quotedText}>
                      Your quote: {formatMoney(quoteTotal)} · {item.myQuote.estimatedHours}h ({humanize(item.myQuote.status)})
                    </Text>
                  </View>
                ) : canQuote ? (
                  <TouchableOpacity style={styles.quoteBtn} onPress={() => openQuote(item)}>
                    <Text style={styles.quoteBtnText}>Send Quote</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          }}
        />
      )}

      <Modal visible={Boolean(quoting)} transparent animationType="fade" onRequestClose={() => setQuoting(null)}>
        <Pressable style={styles.overlay} onPress={() => setQuoting(null)}>
          <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.dialogTitle}>Send Quote</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={parts}
                onChangeText={setParts}
                keyboardType="decimal-pad"
                placeholder="Parts (AED)"
                placeholderTextColor={COLORS.muted}
              />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={labor}
                onChangeText={setLabor}
                keyboardType="decimal-pad"
                placeholder="Labor (AED)"
                placeholderTextColor={COLORS.muted}
              />
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={hours}
                onChangeText={setHours}
                keyboardType="number-pad"
                placeholder="Est. hours"
                placeholderTextColor={COLORS.muted}
              />
              {quoting?.deliveryMode === "VALET" ? (
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={pickupFee}
                  onChangeText={setPickupFee}
                  keyboardType="decimal-pad"
                  placeholder="Pickup fee"
                  placeholderTextColor={COLORS.muted}
                />
              ) : null}
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={partsWarranty}
                onChangeText={setPartsWarranty}
                keyboardType="number-pad"
                placeholder="Parts warranty (mo)"
                placeholderTextColor={COLORS.muted}
              />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={laborWarranty}
                onChangeText={setLaborWarranty}
                keyboardType="number-pad"
                placeholder="Labor warranty (mo)"
                placeholderTextColor={COLORS.muted}
              />
            </View>
            <TextInput
              style={styles.input}
              value={terms}
              onChangeText={setTerms}
              placeholder="Warranty terms (optional)"
              placeholderTextColor={COLORS.muted}
            />
            {formErr ? <Text style={styles.error}>{formErr}</Text> : null}
            <View style={styles.dialogActions}>
              <TouchableOpacity onPress={() => setQuoting(null)} style={styles.cancelBtn}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSendQuote} style={styles.saveBtn} disabled={busy}>
                {busy ? <ActivityIndicator color={COLORS.navy} /> : <Text style={styles.saveText}>Send Quote</Text>}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.navy },
  headerBlock: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, gap: 4 },
  title: { color: COLORS.white, fontSize: 22, fontWeight: "800" },
  sub: { color: COLORS.slate, fontSize: 13 },
  notice: { color: "#6ee7b7", fontSize: 12.5, fontWeight: "700", marginTop: 4 },
  flatList: { flex: 1 },
  list: { flexGrow: 1, padding: 16, gap: 12, paddingBottom: 32 },
  card: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 15,
    gap: 6,
  },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  service: { color: COLORS.white, fontSize: 15.5, fontWeight: "800", flex: 1 },
  badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  badgeText: { fontSize: 10.5, fontWeight: "800" },
  desc: { color: "#e2e8f0", fontSize: 13.5, lineHeight: 19 },
  meta: { color: COLORS.tealSoft, fontSize: 12.5, fontWeight: "600" },
  metaSmall: { color: COLORS.slate, fontSize: 11.5 },
  quotedBox: {
    backgroundColor: "rgba(16,185,129,0.14)",
    borderWidth: 1,
    borderColor: "rgba(52,211,153,0.35)",
    borderRadius: 10,
    padding: 10,
    marginTop: 4,
  },
  quotedText: { color: "#6ee7b7", fontSize: 12.5, fontWeight: "700" },
  quoteBtn: { backgroundColor: COLORS.teal, borderRadius: 10, paddingVertical: 11, alignItems: "center", marginTop: 6 },
  quoteBtnText: { color: COLORS.navy, fontSize: 14, fontWeight: "800" },
  emptyBox: { alignItems: "center", justifyContent: "center", padding: 36, gap: 10 },
  emptyText: { color: COLORS.slate, fontSize: 13.5, textAlign: "center", lineHeight: 20 },
  error: { color: "#fca5a5", fontSize: 13, textAlign: "center" },
  retryBtn: { backgroundColor: COLORS.teal, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 },
  retryText: { color: COLORS.navy, fontWeight: "800" },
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
    fontSize: 13.5,
  },
  dialogActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 4 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  cancelText: { color: COLORS.slate, fontWeight: "600" },
  saveBtn: { backgroundColor: COLORS.teal, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10, minWidth: 96, alignItems: "center" },
  saveText: { color: COLORS.navy, fontWeight: "800" },
});

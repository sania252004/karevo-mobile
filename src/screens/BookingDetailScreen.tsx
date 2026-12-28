import { Ionicons } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { InvoiceModal } from "../components/InvoiceModal";
import { SelectModal } from "../components/SelectModal";
import { SlaBadge } from "../components/SlaBadge";
import { useApp } from "../context/AppContext";
import { useGarageAuth } from "../context/GarageAuthContext";
import { api } from "../services/api";
import { COLORS } from "../theme/colors";
import type { ChatMessage, GarageBooking, InvoiceResponse, TeamMember } from "../types/api";
import { DELIVERY_LABELS, formatDateTime, formatMoney, humanize } from "../utils/format";
import { statusColor } from "./BookingsScreen";

const invoiceCache = new Map<string, InvoiceResponse>();

export function BookingDetailScreen({
  bookingId,
  initialBooking,
  onBack,
}: {
  bookingId: string;
  initialBooking?: GarageBooking;
  onBack: () => void;
}) {
  const { apiBaseUrl } = useApp();
  const { token, managesGarage, handleUnauthorized } = useGarageAuth();
  const insets = useSafeAreaInsets();

  const [booking, setBooking] = useState<GarageBooking | null>(initialBooking ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [mechanics, setMechanics] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(!initialBooking);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [advanceNote, setAdvanceNote] = useState("");
  const [mechModalOpen, setMechModalOpen] = useState(false);
  const [chatText, setChatText] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  const [extraOpen, setExtraOpen] = useState(false);
  const [extraDesc, setExtraDesc] = useState("");
  const [extraParts, setExtraParts] = useState("");
  const [extraLabor, setExtraLabor] = useState("");

  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceErr, setInvoiceErr] = useState("");
  const [invoiceData, setInvoiceData] = useState<InvoiceResponse | null>(
    () => invoiceCache.get(bookingId) ?? null,
  );
  const invoiceInFlightRef = useRef<Promise<InvoiceResponse | null> | null>(null);

  const fetchInvoice = useCallback(
    async (id: string, silent: boolean): Promise<InvoiceResponse | null> => {
      if (!token || !managesGarage) return null;
      if (invoiceInFlightRef.current) return invoiceInFlightRef.current;

      const hasCached = invoiceCache.has(id);
      if (!silent && !hasCached) setInvoiceLoading(true);
      if (!silent) setInvoiceErr("");

      const task = api
        .getBookingInvoice(apiBaseUrl, token, id)
        .then((inv) => {
          invoiceCache.set(id, inv);
          setInvoiceData(inv);
          setInvoiceErr("");
          return inv;
        })
        .catch((err) => {
          handleUnauthorized(err);
          if (!silent && !invoiceCache.has(id)) {
            setInvoiceErr(err instanceof Error ? err.message : "Could not load invoice.");
          }
          return null;
        })
        .finally(() => {
          invoiceInFlightRef.current = null;
          if (!silent) setInvoiceLoading(false);
        });

      invoiceInFlightRef.current = task;
      return task;
    },
    [apiBaseUrl, token, managesGarage, handleUnauthorized],
  );

  const openInvoice = async () => {
    const id = booking?.id ?? bookingId;
    if (!token || !id) return;
    const cached = invoiceCache.get(id) ?? null;
    if (cached) {
      setInvoiceData(cached);
      setInvoiceLoading(false);
      setInvoiceErr("");
      setInvoiceOpen(true);
      void fetchInvoice(id, true);
      return;
    }
    setInvoiceOpen(true);
    await fetchInvoice(id, false);
  };
  const [extraWarranty, setExtraWarranty] = useState("3");
  const [extraTerms, setExtraTerms] = useState("");
  const [extraBusy, setExtraBusy] = useState(false);
  const [extraErr, setExtraErr] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setError("");
    if (managesGarage) {
      // Prefetch invoice in parallel so tapping "View Invoice Bill" opens instantaneously.
      void fetchInvoice(bookingId, true);
    }
    try {
      const [b, msgs, team] = await Promise.all([
        api.getBooking(apiBaseUrl, token, bookingId),
        api.getMessages(apiBaseUrl, token, bookingId).catch(() => []),
        managesGarage ? api.getTeam(apiBaseUrl, token).catch(() => []) : Promise.resolve([]),
      ]);
      setBooking(b);
      setMessages(Array.isArray(msgs) ? msgs : []);
      setMechanics((Array.isArray(team) ? team : []).filter((m) => m.active && m.roles.includes("MECHANIC")));
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not load booking.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiBaseUrl, token, bookingId, managesGarage, handleUnauthorized, fetchInvoice]);

  useEffect(() => {
    void load();
  }, [load]);

  const flash = (msg: string) => {
    setNotice(msg);
    setError("");
  };

  const handleAccept = async () => {
    if (!token || !booking) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const next = await api.acceptBooking(apiBaseUrl, token, booking.id);
      setBooking(next);
      void fetchInvoice(next.id, true);
      flash("Booking accepted.");
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not accept booking.");
    } finally {
      setBusy(false);
    }
  };

  const handleAdvance = async () => {
    if (!token || !booking) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const next = await api.advanceBooking(apiBaseUrl, token, booking.id, advanceNote);
      setBooking(next);
      setAdvanceNote("");
      void fetchInvoice(next.id, true);
      flash(`Moved to ${humanize(next.status)}.`);
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not update status.");
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = async (mechanicId: string) => {
    setMechModalOpen(false);
    if (!token || !booking) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const next = await api.assignMechanic(apiBaseUrl, token, booking.id, mechanicId || null);
      setBooking(next);
      flash(mechanicId ? "Technician assigned." : "Technician unassigned.");
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not assign technician.");
    } finally {
      setBusy(false);
    }
  };

  const handleSendMessage = async () => {
    if (!token || !booking || !chatText.trim()) return;
    setSendingMsg(true);
    setError("");
    try {
      await api.sendMessage(apiBaseUrl, token, booking.id, chatText.trim());
      setChatText("");
      await load();
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (err) {
      handleUnauthorized(err);
      setError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setSendingMsg(false);
    }
  };

  const handleProposeExtra = async () => {
    if (!token || !booking) return;
    if (!extraDesc.trim() || extraParts === "" || extraLabor === "") {
      setExtraErr("Fill description, parts amount, and labor amount.");
      return;
    }
    setExtraBusy(true);
    setExtraErr("");
    try {
      await api.proposeAdditionalWork(apiBaseUrl, token, booking.id, {
        description: extraDesc.trim(),
        partsAmount: Number(extraParts),
        laborAmount: Number(extraLabor),
        warrantyMonths: Math.round(Number(extraWarranty) || 0),
        warrantyTerms: extraTerms.trim(),
      });
      setExtraOpen(false);
      setExtraDesc("");
      setExtraParts("");
      setExtraLabor("");
      setExtraTerms("");
      flash("Additional work sent to customer for approval.");
      await load();
    } catch (err) {
      setExtraErr(err instanceof Error ? err.message : "Could not send additional work.");
    } finally {
      setExtraBusy(false);
    }
  };

  const badge = booking ? statusColor(booking.status) : null;
  const finished = booking?.status === "COMPLETED" || booking?.status === "CANCELLED";

  return (
    <View style={styles.screen}>
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 12) + 6 }]}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn} accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={22} color={COLORS.teal} />
        </TouchableOpacity>
        <Text style={styles.topTitle} numberOfLines={1}>Booking Details</Text>
        {booking?.reference ? (
          <View style={styles.refPill}>
            <Text style={styles.refPillText} numberOfLines={1}>{booking.reference}</Text>
          </View>
        ) : null}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}
      >
        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          overScrollMode="never"
          scrollEventThrottle={16}
          showsVerticalScrollIndicator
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
          keyboardShouldPersistTaps="handled"
        >
          {loading ? (
            <ActivityIndicator color={COLORS.teal} style={{ marginTop: 40 }} />
          ) : booking ? (
            <>
              {notice ? <Text style={styles.notice}>{notice}</Text> : null}
              {error ? <Text style={styles.error}>{error}</Text> : null}

              <View style={styles.card}>
                <View style={styles.serviceHeader}>
                  <Text style={styles.serviceTitle}>{booking.serviceTitle}</Text>
                  {badge ? (
                    <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.statusText, { color: badge.fg }]}>{humanize(booking.status)}</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.rowWrap}>
                  <SlaBadge label="Accept" clock={booking.sla.acceptance} />
                  <SlaBadge label="Finish" clock={booking.sla.completion} />
                  <SlaBadge label="Reply" clock={booking.sla.reply} />
                </View>

                <InfoRow label="Customer" value={booking.customerName || "—"} />
                <InfoRow
                  label="Vehicle"
                  value={[booking.vehicle.year, booking.vehicle.make, booking.vehicle.model, booking.vehicle.plate].filter(Boolean).join(" ") || "—"}
                />
                <InfoRow label="Delivery" value={humanize(booking.deliveryMode, DELIVERY_LABELS)} />
                <InfoRow label="Scheduled" value={booking.scheduledAt ? formatDateTime(booking.scheduledAt) : "—"} />
                {booking.addressLine ? <InfoRow label="Address" value={booking.addressLine} /> : null}
                <InfoRow label="Technician" value={booking.assignedMechanicName || "Unassigned"} />
                <InfoRow label="Total" value={formatMoney(booking.total, booking.currency)} highlight />
                {booking.discountAmount > 0 ? (
                  <InfoRow label="Discount" value={`-${formatMoney(booking.discountAmount, booking.currency)}`} />
                ) : null}
                {managesGarage ? (
                  <TouchableOpacity
                    style={[styles.outlineBtn, { marginTop: 6 }]}
                    onPress={() => void openInvoice()}
                  >
                    <Ionicons name="receipt-outline" size={16} color={COLORS.teal} />
                    <Text style={styles.outlineText}>View Invoice Bill</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {!finished ? (
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>Job Actions</Text>
                  {!booking.acceptedAt ? (
                    managesGarage ? (
                      <TouchableOpacity style={styles.primaryBtn} onPress={handleAccept} disabled={busy}>
                        {busy ? <ActivityIndicator color={COLORS.navy} /> : <Text style={styles.primaryText}>Accept Booking</Text>}
                      </TouchableOpacity>
                    ) : (
                      <Text style={styles.mutedText}>A garage manager or partner must accept this booking first.</Text>
                    )
                  ) : booking.nextStatus ? (
                    <View style={{ gap: 8 }}>
                      <TextInput
                        style={styles.input}
                        value={advanceNote}
                        onChangeText={setAdvanceNote}
                        placeholder="Optional status update note"
                        placeholderTextColor={COLORS.muted}
                        maxLength={1000}
                      />
                      {booking.nextStatus === "EN_ROUTE" ? (
                        <Text style={styles.mutedText}>
                          Tip: Move to En Route 30 minutes before the scheduled start to notify the customer.
                        </Text>
                      ) : booking.nextStatus === "COMPLETED" ? (
                        <Text style={styles.mutedText}>
                          Confirm all job details are finished before marking Completed.
                        </Text>
                      ) : null}
                      {booking.additionalWorkPending ? (
                        <Text style={styles.warnText}>Additional work is awaiting customer approval before advancing.</Text>
                      ) : null}
                      <TouchableOpacity
                        style={[styles.primaryBtn, (busy || booking.additionalWorkPending) && { opacity: 0.55 }]}
                        onPress={handleAdvance}
                        disabled={busy || booking.additionalWorkPending}
                      >
                        {busy ? (
                          <ActivityIndicator color={COLORS.navy} />
                        ) : (
                          <Text style={styles.primaryText}>Move to {humanize(booking.nextStatus)}</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  ) : null}

                  <View style={styles.actionRow}>
                    {managesGarage ? (
                      <TouchableOpacity style={styles.outlineBtn} onPress={() => setMechModalOpen(true)} disabled={busy}>
                        <Ionicons name="person-outline" size={16} color={COLORS.teal} />
                        <Text style={styles.outlineText}>
                          {booking.assignedMechanicName ? "Change Technician" : "Assign Technician"}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity style={styles.outlineBtn} onPress={() => { setExtraErr(""); setExtraOpen(true); }}>
                      <Ionicons name="add-circle-outline" size={16} color={COLORS.teal} />
                      <Text style={styles.outlineText}>Additional Work</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              <View style={styles.chatCard}>
                <View style={styles.chatHeader}>
                  <View style={styles.chatHeaderLeft}>
                    <Ionicons name="chatbubbles" size={18} color={COLORS.teal} />
                    <Text style={styles.sectionTitle}>Customer Chat</Text>
                    <View style={styles.chatCountBadge}>
                      <Text style={styles.chatCountText}>{messages.length}</Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    style={styles.chatRefreshBtn}
                    onPress={() => {
                      setRefreshing(true);
                      void load();
                    }}
                    disabled={refreshing}
                    accessibilityLabel="Refresh messages"
                  >
                    <Ionicons name="refresh" size={16} color={COLORS.teal} />
                  </TouchableOpacity>
                </View>

                <View style={styles.chatBody}>
                  {messages.length ? (
                    <View style={styles.chatList}>
                      {messages.map((m) => {
                        const isGarage = m.sender === "PROVIDER";
                        const isSystem = m.sender === "SYSTEM";
                        if (isSystem) {
                          return (
                            <View key={m.id} style={styles.sysRow}>
                              <View style={styles.sysPill}>
                                <Text style={styles.sysText}>
                                  {m.text || "Status update"}
                                  <Text style={styles.sysTime}> · {formatDateTime(m.createdAt)}</Text>
                                </Text>
                              </View>
                            </View>
                          );
                        }
                        return (
                          <View
                            key={m.id}
                            style={[styles.bubbleRow, isGarage ? styles.bubbleRowOut : styles.bubbleRowIn]}
                          >
                            <View style={[styles.bubble, isGarage ? styles.bubbleOut : styles.bubbleIn]}>
                              <Text style={[styles.bubbleSender, !isGarage && { color: COLORS.slate }]}>
                                {isGarage ? "You (Garage)" : booking.customerName || "Customer"}
                              </Text>
                              {m.text ? <Text style={styles.bubbleText}>{m.text}</Text> : null}
                              {m.mediaUrl ? (
                                <View style={styles.mediaChip}>
                                  <Ionicons name="image-outline" size={13} color={COLORS.teal} />
                                  <Text style={styles.mediaChipText} numberOfLines={1}>Attachment</Text>
                                </View>
                              ) : null}
                              <Text style={styles.bubbleTime}>{formatDateTime(m.createdAt)}</Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  ) : (
                    <View style={styles.chatEmpty}>
                      <Ionicons name="chatbubble-ellipses-outline" size={28} color={COLORS.muted} />
                      <Text style={styles.chatEmptyTitle}>No messages yet</Text>
                      <Text style={styles.chatEmptySub}>Send an update or reply to the customer below.</Text>
                    </View>
                  )}
                </View>

                {booking.status !== "CANCELLED" ? (
                  <View style={styles.composerWrap}>
                    <TextInput
                      style={styles.composerInput}
                      value={chatText}
                      onChangeText={setChatText}
                      placeholder="Write a message..."
                      placeholderTextColor={COLORS.muted}
                      multiline
                      maxLength={4000}
                      onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 200)}
                    />
                    <TouchableOpacity
                      style={[styles.sendBtn, (!chatText.trim() || sendingMsg) && styles.sendBtnDisabled]}
                      onPress={handleSendMessage}
                      disabled={!chatText.trim() || sendingMsg}
                      accessibilityLabel="Send message"
                    >
                      {sendingMsg ? (
                        <ActivityIndicator color={COLORS.navy} size="small" />
                      ) : (
                        <Ionicons name="send" size={17} color={COLORS.navy} />
                      )}
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.chatClosedNote}>
                    <Ionicons name="lock-closed-outline" size={14} color={COLORS.muted} />
                    <Text style={styles.chatClosedText}>Chat is closed for cancelled bookings.</Text>
                  </View>
                )}
              </View>
            </>
          ) : (
            <Text style={styles.error}>{error || "Booking not found."}</Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <SelectModal
        visible={mechModalOpen}
        title="Assign Technician"
        value={booking?.assignedMechanicId || ""}
        options={[
          { value: "", label: "Unassigned" },
          ...mechanics.map((m) => ({ value: m.id, label: m.fullName })),
        ]}
        onSelect={handleAssign}
        onClose={() => setMechModalOpen(false)}
      />

      <InvoiceModal
        visible={invoiceOpen}
        loading={invoiceLoading}
        error={invoiceErr}
        invoice={invoiceData}
        onClose={() => setInvoiceOpen(false)}
        onRetry={() => void fetchInvoice(booking?.id ?? bookingId, false)}
      />

      <Modal visible={extraOpen} transparent animationType="fade" onRequestClose={() => setExtraOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setExtraOpen(false)}>
          <Pressable style={styles.dialog} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.dialogTitle}>Propose Additional Work</Text>
            <TextInput
              style={[styles.input, { height: 76, textAlignVertical: "top", paddingTop: 10 }]}
              value={extraDesc}
              onChangeText={setExtraDesc}
              multiline
              placeholder="Describe the additional work needed"
              placeholderTextColor={COLORS.muted}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={extraParts}
                onChangeText={setExtraParts}
                keyboardType="decimal-pad"
                placeholder={`Parts (${booking?.currency || "AED"})`}
                placeholderTextColor={COLORS.muted}
              />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={extraLabor}
                onChangeText={setExtraLabor}
                keyboardType="decimal-pad"
                placeholder={`Labor (${booking?.currency || "AED"})`}
                placeholderTextColor={COLORS.muted}
              />
            </View>
            <TextInput
              style={styles.input}
              value={extraWarranty}
              onChangeText={setExtraWarranty}
              keyboardType="number-pad"
              placeholder="Warranty (months)"
              placeholderTextColor={COLORS.muted}
            />
            <TextInput
              style={styles.input}
              value={extraTerms}
              onChangeText={setExtraTerms}
              placeholder="Warranty terms (optional)"
              placeholderTextColor={COLORS.muted}
            />
            {extraErr ? <Text style={styles.error}>{extraErr}</Text> : null}
            <View style={styles.dialogActions}>
              <TouchableOpacity onPress={() => setExtraOpen(false)} style={styles.cancelBtn}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleProposeExtra} style={styles.saveBtn} disabled={extraBusy}>
                {extraBusy ? <ActivityIndicator color={COLORS.navy} /> : <Text style={styles.saveText}>Send</Text>}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function InfoRow({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, highlight && { color: COLORS.teal, fontWeight: "800" }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.navy },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.navy,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(28, 244, 240, 0.14)",
  },
  backBtn: { padding: 4 },
  topTitle: { color: COLORS.white, fontSize: 17, fontWeight: "800", flex: 1, flexShrink: 1 },
  refPill: {
    flexShrink: 0,
    backgroundColor: "rgba(0,245,233,0.18)",
    borderWidth: 1,
    borderColor: COLORS.teal,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  refPillText: { color: COLORS.teal, fontSize: 11.5, fontWeight: "800", letterSpacing: 0.3 },
  serviceHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderDark,
  },
  serviceTitle: { color: COLORS.white, fontSize: 18, fontWeight: "800", flex: 1 },
  content: { flexGrow: 1, padding: 16, gap: 14, paddingBottom: 40 },
  notice: { color: "#6ee7b7", fontSize: 13, fontWeight: "700" },
  error: { color: "#fca5a5", fontSize: 13 },
  warnText: { color: "#fcd34d", fontSize: 12.5, fontWeight: "600" },
  mutedText: { color: COLORS.slate, fontSize: 13 },
  card: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 16,
    gap: 10,
  },
  sectionTitle: { color: COLORS.white, fontSize: 15.5, fontWeight: "800" },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 4 },
  statusBadge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  statusText: { fontSize: 11, fontWeight: "800" },
  infoRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  infoLabel: { color: COLORS.slate, fontSize: 12.5 },
  infoValue: { color: COLORS.white, fontSize: 13, flex: 1, textAlign: "right" },
  primaryBtn: { backgroundColor: COLORS.teal, borderRadius: 12, height: 46, alignItems: "center", justifyContent: "center" },
  primaryText: { color: COLORS.navy, fontSize: 14.5, fontWeight: "800" },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 2 },
  outlineBtn: {
    flex: 1,
    minWidth: 135,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.4)",
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  outlineText: { color: COLORS.teal, fontSize: 12.5, fontWeight: "700" },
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
  chatCard: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    overflow: "hidden",
  },
  chatHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderDark,
  },
  chatHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  chatCountBadge: {
    backgroundColor: "rgba(0,245,233,0.14)",
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  chatCountText: { color: COLORS.teal, fontSize: 11, fontWeight: "800" },
  chatRefreshBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    alignItems: "center",
    justifyContent: "center",
  },
  chatBody: {
    backgroundColor: "#061933",
    paddingHorizontal: 12,
    paddingVertical: 14,
    minHeight: 140,
  },
  chatList: { gap: 10 },
  sysRow: { alignItems: "center", paddingVertical: 2 },
  sysPill: {
    backgroundColor: "rgba(157,178,201,0.1)",
    borderWidth: 1,
    borderColor: "rgba(157,178,201,0.2)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    maxWidth: "92%",
  },
  sysText: { color: COLORS.slate, fontSize: 11.5, textAlign: "center", lineHeight: 16 },
  sysTime: { color: COLORS.muted, fontSize: 10.5 },
  bubbleRow: { flexDirection: "row" },
  bubbleRowOut: { justifyContent: "flex-end" },
  bubbleRowIn: { justifyContent: "flex-start" },
  bubble: {
    maxWidth: "82%",
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 9,
    gap: 3,
  },
  bubbleOut: {
    backgroundColor: "#0c3d49",
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.38)",
    borderBottomRightRadius: 4,
  },
  bubbleIn: {
    backgroundColor: COLORS.navy2,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderBottomLeftRadius: 4,
  },
  bubbleSender: { color: COLORS.teal, fontSize: 10.5, fontWeight: "800", letterSpacing: 0.2 },
  bubbleText: { color: COLORS.white, fontSize: 14, lineHeight: 20 },
  mediaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 2,
    backgroundColor: "rgba(0,245,233,0.1)",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  mediaChipText: { color: COLORS.teal, fontSize: 11.5, fontWeight: "700" },
  bubbleTime: { color: COLORS.slate, fontSize: 10, alignSelf: "flex-end", marginTop: 2 },
  chatEmpty: { alignItems: "center", justifyContent: "center", paddingVertical: 26, gap: 6 },
  chatEmptyTitle: { color: COLORS.white, fontSize: 14, fontWeight: "700" },
  chatEmptySub: { color: COLORS.muted, fontSize: 12.5, textAlign: "center" },
  composerWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderDark,
    backgroundColor: COLORS.navy2,
  },
  composerInput: {
    flex: 1,
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingTop: 10,
    paddingBottom: 10,
    minHeight: 42,
    maxHeight: 110,
    color: COLORS.white,
    fontSize: 14,
  },
  sendBtn: {
    backgroundColor: COLORS.teal,
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnDisabled: { opacity: 0.45 },
  chatClosedNote: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderDark,
  },
  chatClosedText: { color: COLORS.muted, fontSize: 12.5 },
  overlay: { flex: 1, backgroundColor: "rgba(1,12,28,0.75)", justifyContent: "center", padding: 20 },
  dialog: { backgroundColor: COLORS.navy2, borderRadius: 16, borderWidth: 1, borderColor: COLORS.borderDark, padding: 20, gap: 10 },
  dialogTitle: { color: COLORS.white, fontSize: 18, fontWeight: "800" },
  dialogActions: { flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 6 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 10 },
  cancelText: { color: COLORS.slate, fontWeight: "600" },
  saveBtn: { backgroundColor: COLORS.teal, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10, minWidth: 80, alignItems: "center" },
  saveText: { color: COLORS.navy, fontWeight: "800" },
});

import { Ionicons } from "@expo/vector-icons";
import React from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { COLORS } from "../theme/colors";
import type { InvoiceResponse } from "../types/api";
import { formatDateTime, formatMoney } from "../utils/format";

interface Props {
  visible: boolean;
  loading: boolean;
  error: string;
  invoice: InvoiceResponse | null;
  onClose: () => void;
  onRetry?: () => void;
}

function formatInvoiceShareText(inv: InvoiceResponse): string {
  const cur = inv.currency || "AED";
  const lines = [
    `TAX INVOICE — ${inv.platform?.name || "Karevo"}`,
    inv.invoiceNumber ? `Invoice #: ${inv.invoiceNumber}` : "",
    inv.bookingReference ? `Booking Ref: ${inv.bookingReference}` : "",
    inv.issuedAt ? `Issued: ${formatDateTime(inv.issuedAt)}` : "",
    "",
    inv.issuer?.legalName || inv.providerName || "",
    inv.issuer?.trn ? `TRN: ${inv.issuer.trn}` : "",
    inv.issuer?.address || "",
    [inv.issuer?.phone, inv.issuer?.email].filter(Boolean).join(" · "),
    "",
    `Bill To: ${inv.customer?.name || "Customer"}`,
    inv.customer?.mobile || "",
    inv.customer?.email || "",
    inv.vehicle?.label ? `Vehicle: ${inv.vehicle.label}${inv.vehicle.plate ? ` (${inv.vehicle.plate})` : ""}` : "",
    "",
    "--- ITEMS ---",
    ...(inv.lines ?? []).map((l) => `${l.description}: ${formatMoney(l.amount, cur)}`),
    "-------------",
    `Subtotal: ${formatMoney(inv.subtotal, cur)}`,
    `VAT (${inv.vatPercent ?? 5}%): ${formatMoney(inv.vatAmount, cur)}`,
    `TOTAL: ${formatMoney(inv.total, cur)}`,
    `Paid: ${formatMoney(inv.paid, cur)}`,
    `Balance Due: ${formatMoney(inv.balanceDue, cur)}`,
  ];
  return lines.filter((line) => line !== undefined && line !== null).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function InvoiceModal({ visible, loading, error, invoice, onClose, onRetry }: Props) {
  const insets = useSafeAreaInsets();
  const cur = invoice?.currency || "AED";
  const isCancelled = invoice?.status === "CANCELLED";
  const isSettled = invoice ? Number(invoice.balanceDue ?? 0) <= 0 : false;

  const handleShare = async () => {
    if (!invoice) return;
    try {
      await Share.share({
        title: `Invoice ${invoice.invoiceNumber || invoice.bookingReference}`,
        message: formatInvoiceShareText(invoice),
      });
    } catch {
      // User dismissed share sheet.
    }
  };

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[
          styles.fullScreen,
          { paddingTop: Math.max(insets.top, 12), paddingBottom: Math.max(insets.bottom, 12) },
        ]}
      >
        {/* Top Modal Header */}
        <View style={styles.topHeader}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} accessibilityLabel="Close invoice">
            <Ionicons name="arrow-back" size={22} color={COLORS.teal} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.topTitle}>Tax Invoice</Text>
            {invoice?.invoiceNumber ? (
              <Text style={styles.topSub} numberOfLines={1}>
                {invoice.invoiceNumber}
              </Text>
            ) : null}
          </View>
          {invoice ? (
            <TouchableOpacity style={styles.shareBtn} onPress={() => void handleShare()}>
              <Ionicons name="share-outline" size={16} color={COLORS.navy} />
              <Text style={styles.shareText}>Share</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Body fills the full remaining viewport height */}
        <View style={styles.body}>
          {loading && !invoice ? (
            <View style={styles.stateBox}>
              <ActivityIndicator color={COLORS.teal} size="large" />
              <Text style={styles.stateText}>Loading invoice…</Text>
            </View>
          ) : error && !invoice ? (
            <View style={styles.stateBox}>
              <Ionicons name="alert-circle-outline" size={36} color="#fca5a5" />
              <Text style={styles.errorText}>{error}</Text>
              {onRetry ? (
                <TouchableOpacity style={styles.retryBtn} onPress={onRetry}>
                  <Text style={styles.retryText}>Retry</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : invoice ? (
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.paperWrap}
              overScrollMode="never"
              showsVerticalScrollIndicator
              keyboardShouldPersistTaps="handled"
            >
              {/* White Paper Invoice Sheet */}
              <View style={styles.paper}>
                {/* Invoice Title & Status Stamp */}
                <View style={styles.paperHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.brandName}>{invoice.platform?.name || "KAREVO"}</Text>
                    <Text style={styles.invoiceHeading}>TAX INVOICE</Text>
                    {invoice.issuer?.provisional ? (
                      <Text style={styles.provisionalTag}>Provisional Copy</Text>
                    ) : null}
                  </View>
                  <View
                    style={[
                      styles.stamp,
                      isCancelled
                        ? styles.stampCancelled
                        : isSettled
                          ? styles.stampPaid
                          : styles.stampDue,
                    ]}
                  >
                    <Text
                      style={[
                        styles.stampText,
                        isCancelled
                          ? { color: "#b91c1c" }
                          : isSettled
                            ? { color: "#047857" }
                            : { color: "#b45309" },
                      ]}
                    >
                      {isCancelled ? "CANCELLED" : isSettled ? "PAID" : "DUE"}
                    </Text>
                  </View>
                </View>

                {/* Metadata Grid */}
                <View style={styles.metaBox}>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Invoice No.</Text>
                    <Text style={styles.metaVal}>{invoice.invoiceNumber || "—"}</Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Booking Ref</Text>
                    <Text style={styles.metaVal}>{invoice.bookingReference || "—"}</Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Issued</Text>
                    <Text style={styles.metaVal}>
                      {invoice.issuedAt ? formatDateTime(invoice.issuedAt) : "—"}
                    </Text>
                  </View>
                  {invoice.status ? (
                    <View style={styles.metaRow}>
                      <Text style={styles.metaLabel}>Status</Text>
                      <Text style={styles.metaVal}>{invoice.status.replace(/_/g, " ")}</Text>
                    </View>
                  ) : null}
                </View>

                {/* From (Garage) & Bill To (Customer) */}
                <View style={styles.twoCol}>
                  <View style={styles.partyBox}>
                    <Text style={styles.partyLabel}>ISSUED BY</Text>
                    <Text style={styles.partyName}>
                      {invoice.issuer?.legalName || invoice.providerName || "—"}
                    </Text>
                    {invoice.issuer?.trn ? (
                      <Text style={styles.partyText}>TRN: {invoice.issuer.trn}</Text>
                    ) : null}
                    {invoice.issuer?.address ? (
                      <Text style={styles.partyText}>{invoice.issuer.address}</Text>
                    ) : null}
                    {invoice.issuer?.phone ? (
                      <Text style={styles.partyText}>{invoice.issuer.phone}</Text>
                    ) : null}
                    {invoice.issuer?.email ? (
                      <Text style={styles.partyText}>{invoice.issuer.email}</Text>
                    ) : null}
                  </View>

                  <View style={styles.partyBox}>
                    <Text style={styles.partyLabel}>BILL TO</Text>
                    <Text style={styles.partyName}>{invoice.customer?.name || "—"}</Text>
                    {invoice.customer?.mobile ? (
                      <Text style={styles.partyText}>{invoice.customer.mobile}</Text>
                    ) : null}
                    {invoice.customer?.email ? (
                      <Text style={styles.partyText}>{invoice.customer.email}</Text>
                    ) : null}
                    {invoice.vehicle?.label ? (
                      <View style={styles.vehicleMini}>
                        <Text style={styles.partyLabel}>VEHICLE</Text>
                        <Text style={styles.partyText}>{invoice.vehicle.label}</Text>
                        {invoice.vehicle.plate ? (
                          <Text style={styles.partyText}>Plate: {invoice.vehicle.plate}</Text>
                        ) : null}
                        {invoice.vehicle.vin ? (
                          <Text style={styles.partyText}>VIN: {invoice.vehicle.vin}</Text>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                </View>

                {/* Itemized Lines Table */}
                <View style={styles.table}>
                  <View style={styles.tableHead}>
                    <Text style={[styles.th, { flex: 1 }]}>Description</Text>
                    <Text style={[styles.th, { textAlign: "right" }]}>Amount</Text>
                  </View>
                  {(invoice.lines ?? []).map((line, i) => (
                    <View key={`${line.description}-${i}`} style={[styles.tr, i > 0 && styles.trBorder]}>
                      <Text style={[styles.td, { flex: 1 }]}>{line.description}</Text>
                      <Text style={[styles.tdAmt, { textAlign: "right" }]}>
                        {formatMoney(line.amount, cur)}
                      </Text>
                    </View>
                  ))}
                  {!invoice.lines?.length ? (
                    <View style={styles.tr}>
                      <Text style={styles.td}>No line items listed.</Text>
                    </View>
                  ) : null}
                </View>

                {/* Totals Block */}
                <View style={styles.totalsBox}>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>Subtotal</Text>
                    <Text style={styles.totalVal}>{formatMoney(invoice.subtotal, cur)}</Text>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>VAT ({invoice.vatPercent ?? 5}%)</Text>
                    <Text style={styles.totalVal}>{formatMoney(invoice.vatAmount, cur)}</Text>
                  </View>
                  <View style={[styles.totalRow, styles.grandRow]}>
                    <Text style={styles.grandLabel}>Total</Text>
                    <Text style={styles.grandVal}>{formatMoney(invoice.total, cur)}</Text>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>Paid</Text>
                    <Text style={[styles.totalVal, { color: "#047857" }]}>
                      {formatMoney(invoice.paid, cur)}
                    </Text>
                  </View>
                  <View style={styles.balanceRow}>
                    <Text style={styles.balanceLabel}>Balance Due</Text>
                    <Text
                      style={[
                        styles.balanceVal,
                        { color: isSettled ? "#047857" : "#b45309" },
                      ]}
                    >
                      {formatMoney(invoice.balanceDue, cur)}
                    </Text>
                  </View>
                </View>

                {/* Payments History */}
                {invoice.payments?.length ? (
                  <View style={styles.paymentsBox}>
                    <Text style={styles.partyLabel}>PAYMENTS RECEIVED</Text>
                    {invoice.payments.map((p) => (
                      <View key={p.id} style={styles.paymentRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.paymentTitle}>
                            {p.purpose === "DEPOSIT" ? "Deposit" : "Balance payment"} ·{" "}
                            {p.method === "APPLE_PAY" ? "Apple Pay" : "Card"}
                          </Text>
                          <Text style={styles.paymentMeta}>
                            {p.createdAt ? formatDateTime(p.createdAt) : ""}{" "}
                            {p.status === "REFUND_PENDING" ? "· Refund pending" : ""}
                          </Text>
                        </View>
                        <Text style={styles.paymentAmt}>{formatMoney(p.amount, p.currency || cur)}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}

                {/* Platform Footer */}
                {invoice.platform ? (
                  <View style={styles.footer}>
                    <Text style={styles.footerText}>
                      {[invoice.platform.legalName || invoice.platform.name, invoice.platform.trn ? `TRN ${invoice.platform.trn}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                    <Text style={styles.footerText}>
                      {[invoice.platform.address, invoice.platform.phone, invoice.platform.email]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                ) : null}
              </View>
            </ScrollView>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fullScreen: {
    flex: 1,
    backgroundColor: COLORS.navy,
  },
  topHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: COLORS.navy2,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderDark,
  },
  backBtn: { padding: 4 },
  topTitle: { color: COLORS.white, fontSize: 17, fontWeight: "800" },
  topSub: { color: COLORS.slate, fontSize: 11.5, marginTop: 1 },
  shareBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.teal,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  shareText: { color: COLORS.navy, fontSize: 12.5, fontWeight: "800" },
  body: { flex: 1 },
  scroll: { flex: 1 },
  stateBox: { flex: 1, padding: 32, alignItems: "center", justifyContent: "center", gap: 12 },
  stateText: { color: COLORS.slate, fontSize: 14 },
  errorText: { color: "#fca5a5", fontSize: 13.5, textAlign: "center" },
  retryBtn: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: COLORS.teal,
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  retryText: { color: COLORS.teal, fontSize: 13, fontWeight: "700" },
  paperWrap: { flexGrow: 1, padding: 14, paddingBottom: 32 },
  paper: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 18,
    gap: 14,
  },
  paperHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  brandName: { color: "#008a83", fontSize: 11.5, fontWeight: "800", letterSpacing: 1.5 },
  invoiceHeading: { color: "#0f172a", fontSize: 22, fontWeight: "900", marginTop: 2 },
  provisionalTag: { color: "#b45309", fontSize: 11, fontWeight: "700", marginTop: 2 },
  stamp: {
    borderWidth: 2,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  stampPaid: { borderColor: "#047857", backgroundColor: "#ecfdf5" },
  stampDue: { borderColor: "#b45309", backgroundColor: "#fffbeb" },
  stampCancelled: { borderColor: "#b91c1c", backgroundColor: "#fef2f2" },
  stampText: { fontSize: 11.5, fontWeight: "900", letterSpacing: 1 },
  metaBox: {
    backgroundColor: "#f1f5f9",
    borderRadius: 10,
    padding: 11,
    gap: 5,
  },
  metaRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  metaLabel: { color: "#64748b", fontSize: 12, fontWeight: "600" },
  metaVal: { color: "#0f172a", fontSize: 12, fontWeight: "800" },
  twoCol: { flexDirection: "row", gap: 12 },
  partyBox: { flex: 1, gap: 2 },
  partyLabel: { color: "#64748b", fontSize: 10, fontWeight: "800", letterSpacing: 0.8, marginBottom: 2 },
  partyName: { color: "#0f172a", fontSize: 13, fontWeight: "800" },
  partyText: { color: "#334155", fontSize: 11.5, lineHeight: 16 },
  vehicleMini: { marginTop: 8, gap: 1 },
  table: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    overflow: "hidden",
  },
  tableHead: {
    flexDirection: "row",
    backgroundColor: "#011631",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  th: { color: "#ffffff", fontSize: 11.5, fontWeight: "800" },
  tr: { flexDirection: "row", alignItems: "flex-start", paddingHorizontal: 12, paddingVertical: 10, gap: 10 },
  trBorder: { borderTopWidth: 1, borderTopColor: "#e2e8f0" },
  td: { color: "#1e293b", fontSize: 12.5, lineHeight: 17 },
  tdAmt: { color: "#0f172a", fontSize: 12.5, fontWeight: "700" },
  totalsBox: { gap: 5, paddingTop: 2 },
  totalRow: { flexDirection: "row", justifyContent: "space-between" },
  totalLabel: { color: "#475569", fontSize: 12.5, fontWeight: "600" },
  totalVal: { color: "#0f172a", fontSize: 12.5, fontWeight: "700" },
  grandRow: {
    borderTopWidth: 1.5,
    borderTopColor: "#0f172a",
    paddingTop: 8,
    marginTop: 3,
  },
  grandLabel: { color: "#0f172a", fontSize: 15, fontWeight: "900" },
  grandVal: { color: "#0f172a", fontSize: 15, fontWeight: "900" },
  balanceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#f8fafc",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 2,
  },
  balanceLabel: { color: "#0f172a", fontSize: 13, fontWeight: "800" },
  balanceVal: { fontSize: 13.5, fontWeight: "900" },
  paymentsBox: {
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 10,
    gap: 6,
  },
  paymentRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  paymentTitle: { color: "#0f172a", fontSize: 12, fontWeight: "700" },
  paymentMeta: { color: "#64748b", fontSize: 11 },
  paymentAmt: { color: "#047857", fontSize: 12.5, fontWeight: "800" },
  footer: {
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 10,
    alignItems: "center",
    gap: 2,
  },
  footerText: { color: "#64748b", fontSize: 10.5, textAlign: "center" },
});

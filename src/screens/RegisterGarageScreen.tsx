import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

import { AppHeader } from "../components/AppHeader";
import { SelectModal } from "../components/SelectModal";
import { useApp } from "../context/AppContext";
import { api } from "../services/api";
import { COLORS } from "../theme/colors";

const SERVICE_BAYS = [
  { value: "1-3", label: "1 – 3 Service Bays" },
  { value: "4-8", label: "4 – 8 Service Bays" },
  { value: "9+", label: "9+ Service Bays" },
];

const cleanPhone = (p: string) => p.replace(/[\s().-]/g, "");

export function RegisterGarageScreen() {
  const { apiBaseUrl, emirates, services, label } = useApp();

  const [garageName, setGarageName] = useState("");
  const [licenceNumber, setLicenceNumber] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [emirateCode, setEmirateCode] = useState(emirates[0]?.code || "DXB");
  const [area, setArea] = useState("");
  const [serviceBays, setServiceBays] = useState("1-3");
  const [servicesOffered, setServicesOffered] = useState<string[]>([]);
  const [offersCollectionDelivery, setOffersCollectionDelivery] = useState(true);
  const [operatesMobileVans, setOperatesMobileVans] = useState(false);
  const [picker, setPicker] = useState<null | "emirate" | "bays">(null);
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [statusMsg, setStatusMsg] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const benefits = useMemo(() => {
    const out = [1, 2, 3, 4].map((n) => label(`partner_page.benefit${n}`)).filter(Boolean);
    return out.length ? out : [
      "Direct fixed-price bookings & custom quotation leads",
      "Verified Karevo Workshop badge to build driver trust",
      "Full control over services, pricing, bays and availability",
      "Dedicated onboarding & UAE partner support team",
    ];
  }, [label]);

  const toggleService = (code: string) => {
    setServicesOffered((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
    setFieldErrors((prev) => ({ ...prev, servicesOffered: "" }));
  };

  const handleSubmit = async () => {
    if (status === "submitting") return;
    const errs: Record<string, string> = {};
    if (!garageName.trim()) errs.garageName = "Garage name is required.";
    if (!licenceNumber.trim()) errs.licenceNumber = "Trade licence number is required.";
    if (!contactName.trim()) errs.contactName = "Contact person name is required.";
    if (!/^\+[1-9]\d{7,14}$/.test(cleanPhone(phone))) errs.phone = "Enter phone in international format, e.g. +971 50 000 0000.";
    if (!email.trim() || !email.includes("@")) errs.email = "Enter a valid business email.";
    if (!emirateCode) errs.emirateCode = "Select an emirate.";
    if (!servicesOffered.length) errs.servicesOffered = "Select at least one service.";
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStatus("error");
      setStatusMsg(label("partner_page.status.invalid", "Please check the highlighted fields."));
      return;
    }

    setFieldErrors({});
    setStatus("submitting");
    setStatusMsg("");
    try {
      await api.submitGarageEnquiry(apiBaseUrl, {
        garageName: garageName.trim(),
        licenceNumber: licenceNumber.trim(),
        contactName: contactName.trim(),
        phone: cleanPhone(phone),
        email: email.trim(),
        emirateCode,
        area: area.trim(),
        serviceBays,
        servicesOffered,
        offersCollectionDelivery,
        operatesMobileVans,
        website: "",
      });
      setStatus("success");
      setStatusMsg(label("partner_page.status.success", "Thank you! Your workshop registration has been received for verification."));
      setGarageName("");
      setLicenceNumber("");
      setContactName("");
      setPhone("");
      setEmail("");
      setArea("");
      setServicesOffered([]);
    } catch (err) {
      const e = err as Error & { status?: number; errors?: Record<string, string> };
      setStatus("error");
      if (e.status === 400 && e.errors) {
        setFieldErrors(e.errors);
        setStatusMsg(label("partner_page.status.invalid", "Please check the highlighted fields."));
      } else if (e.status === 409) {
        setStatusMsg(e.message || "An enquiry for this garage already exists.");
      } else if (e.status === 429) {
        setStatusMsg(label("partner_page.status.throttled", "Too many attempts. Please try again later."));
      } else {
        setStatusMsg(label("partner_page.status.error", "Could not submit your application right now. Please try again."));
      }
    }
  };

  const selectedEmirateName = emirates.find((e) => e.code === emirateCode)?.nameEn || "Select Emirate";
  const selectedBayLabel = SERVICE_BAYS.find((b) => b.value === serviceBays)?.label || SERVICE_BAYS[0].label;

  return (
    <View style={styles.screen}>
      <AppHeader />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        overScrollMode="never"
        scrollEventThrottle={16}
        showsVerticalScrollIndicator
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.badge}>{label("partner_page.badge", "KAREVO GARAGE PARTNER PROGRAM")}</Text>
        <Text style={styles.title}>{label("partner_page.heading", "Grow Your Garage with Karevo.")}</Text>
        <Text style={styles.sub}>{label("partner_page.subheading", "Join the UAE's trusted automotive services marketplace and manage your workshop profile in one place.")}</Text>

        <View style={styles.benefitsBox}>
          <Text style={styles.benefitsTitle}>{label("partner_page.benefits.title", "Why Workshops Partner with Karevo")}</Text>
          {benefits.map((b) => (
            <View key={b} style={styles.benefitRow}>
              <Ionicons name="checkmark" size={16} color={COLORS.teal} />
              <Text style={styles.benefitText}>{b}</Text>
            </View>
          ))}
        </View>

        <View style={styles.formCard}>
          <Text style={styles.formTitle}>{label("partner_page.form.title", "Workshop Registration")}</Text>
          <Text style={styles.formSub}>{label("partner_page.form.subtitle", "Complete your workshop details below to begin verification.")}</Text>

          <Text style={styles.label}>{label("partner_page.field.garage_name", "Garage / Company Name *")}</Text>
          <TextInput style={styles.input} value={garageName} onChangeText={setGarageName} placeholder={label("partner_page.placeholder.garage_name", "e.g. Al Quoz Performance Motors")} placeholderTextColor={COLORS.muted} />
          {fieldErrors.garageName ? <Text style={styles.errText}>{fieldErrors.garageName}</Text> : null}

          <Text style={styles.label}>{label("partner_page.field.trade_license", "UAE Trade Licence Number *")}</Text>
          <TextInput style={styles.input} value={licenceNumber} onChangeText={setLicenceNumber} placeholder={label("partner_page.placeholder.trade_license", "e.g. CN-1234567")} placeholderTextColor={COLORS.muted} />
          {fieldErrors.licenceNumber ? <Text style={styles.errText}>{fieldErrors.licenceNumber}</Text> : null}

          <Text style={styles.label}>{label("partner_page.field.contact_name", "Contact Person Name *")}</Text>
          <TextInput style={styles.input} value={contactName} onChangeText={setContactName} placeholder={label("partner_page.placeholder.contact_name", "Full name & role")} placeholderTextColor={COLORS.muted} />
          {fieldErrors.contactName ? <Text style={styles.errText}>{fieldErrors.contactName}</Text> : null}

          <Text style={styles.label}>{label("partner_page.field.phone", "Mobile / WhatsApp Number *")}</Text>
          <TextInput style={styles.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder={label("partner_page.placeholder.phone", "+971 50 000 0000")} placeholderTextColor={COLORS.muted} />
          {fieldErrors.phone ? <Text style={styles.errText}>{fieldErrors.phone}</Text> : null}

          <Text style={styles.label}>{label("partner_page.field.email", "Business Email *")}</Text>
          <TextInput style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder={label("partner_page.placeholder.email", "service@yourgarage.ae")} placeholderTextColor={COLORS.muted} />
          {fieldErrors.email ? <Text style={styles.errText}>{fieldErrors.email}</Text> : null}

          <Text style={styles.label}>{label("partner_page.field.emirate", "Emirate *")}</Text>
          <TouchableOpacity style={styles.selectBtn} onPress={() => setPicker("emirate")}>
            <Text style={styles.selectText}>{selectedEmirateName}</Text>
            <Ionicons name="chevron-down" size={16} color={COLORS.slate} />
          </TouchableOpacity>

          <Text style={styles.label}>{label("partner_page.field.area", "Industrial Area / District")}</Text>
          <TextInput style={styles.input} value={area} onChangeText={setArea} placeholder={label("partner_page.placeholder.area", "e.g. Al Quoz Industrial 3")} placeholderTextColor={COLORS.muted} />

          <Text style={styles.label}>{label("partner_page.field.service_bays", "Service Bays")}</Text>
          <TouchableOpacity style={styles.selectBtn} onPress={() => setPicker("bays")}>
            <Text style={styles.selectText}>{selectedBayLabel}</Text>
            <Ionicons name="chevron-down" size={16} color={COLORS.slate} />
          </TouchableOpacity>

          <Text style={styles.label}>{label("partner_page.field.services_offered", "Services Offered *")}</Text>
          <View style={styles.chipsWrap}>
            {services.map((srv) => {
              const active = servicesOffered.includes(srv.code);
              return (
                <TouchableOpacity key={srv.code} style={[styles.chip, active && styles.chipActive]} onPress={() => toggleService(srv.code)}>
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{srv.nameEn}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {fieldErrors.servicesOffered ? <Text style={styles.errText}>{fieldErrors.servicesOffered}</Text> : null}

          <TouchableOpacity style={styles.checkRow} onPress={() => setOffersCollectionDelivery((v) => !v)}>
            <Ionicons name={offersCollectionDelivery ? "checkbox" : "square-outline"} size={20} color={offersCollectionDelivery ? COLORS.teal : COLORS.slate} />
            <Text style={styles.checkText}>{label("partner_page.checkbox.collection_and_delivery", "We offer customer vehicle collection & delivery")}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.checkRow} onPress={() => setOperatesMobileVans((v) => !v)}>
            <Ionicons name={operatesMobileVans ? "checkbox" : "square-outline"} size={20} color={operatesMobileVans ? COLORS.teal : COLORS.slate} />
            <Text style={styles.checkText}>{label("partner_page.checkbox.mobile_service_vans", "We operate mobile service vans")}</Text>
          </TouchableOpacity>

          {statusMsg ? <Text style={status === "success" ? styles.successMsg : styles.errorMsg}>{statusMsg}</Text> : null}

          <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit} disabled={status === "submitting"}>
            {status === "submitting" ? <ActivityIndicator color={COLORS.navy} /> : (
              <>
                <Text style={styles.submitText}>{label("partner_page.button.submit", "Submit Partner Application")}</Text>
                <Ionicons name="arrow-forward" size={18} color={COLORS.navy} />
              </>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>

      <SelectModal visible={picker === "emirate"} title="Select Emirate" value={emirateCode} options={emirates.map((e) => ({ value: e.code, label: e.nameEn }))} onSelect={(v) => { setEmirateCode(v); setPicker(null); }} onClose={() => setPicker(null)} />
      <SelectModal visible={picker === "bays"} title="Service Bays" value={serviceBays} options={SERVICE_BAYS} onSelect={(v) => { setServiceBays(v); setPicker(null); }} onClose={() => setPicker(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.navy },
  scroll: { flex: 1 },
  content: { flexGrow: 1, padding: 16, paddingBottom: 40 },
  badge: { color: COLORS.teal, fontSize: 11, fontWeight: "800", letterSpacing: 1, marginBottom: 8 },
  title: { color: COLORS.white, fontSize: 28, fontWeight: "800", marginBottom: 8 },
  sub: { color: COLORS.slate, fontSize: 14, lineHeight: 20, marginBottom: 16 },
  benefitsBox: { backgroundColor: COLORS.cardDark, borderWidth: 1, borderColor: COLORS.borderDark, borderRadius: 16, padding: 16, marginBottom: 18 },
  benefitsTitle: { color: COLORS.white, fontSize: 16, fontWeight: "800", marginBottom: 10 },
  benefitRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  benefitText: { color: "#e2e8f0", fontSize: 13.5, flex: 1 },
  formCard: { backgroundColor: COLORS.navy2, borderWidth: 1, borderColor: COLORS.borderDark, borderRadius: 18, padding: 18 },
  formTitle: { color: COLORS.white, fontSize: 20, fontWeight: "800" },
  formSub: { color: COLORS.slate, fontSize: 13, marginTop: 4, marginBottom: 14 },
  label: { color: COLORS.slate, fontSize: 12.5, fontWeight: "700", marginTop: 10, marginBottom: 6 },
  input: { backgroundColor: COLORS.inputDark, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, color: COLORS.white, fontSize: 14 },
  selectBtn: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: COLORS.inputDark, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 10, paddingHorizontal: 12, height: 44 },
  selectText: { color: COLORS.white, fontSize: 14 },
  chipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: COLORS.borderDark, backgroundColor: COLORS.inputDark },
  chipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  chipText: { color: "#e2e8f0", fontSize: 12.5, fontWeight: "600" },
  chipTextActive: { color: COLORS.navy, fontWeight: "800" },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 },
  checkText: { color: "#e2e8f0", fontSize: 13.5, flex: 1 },
  errText: { color: "#fca5a5", fontSize: 12, marginTop: 4 },
  errorMsg: { backgroundColor: "rgba(220,38,38,0.18)", color: "#fca5a5", padding: 12, borderRadius: 10, marginTop: 14, fontSize: 13 },
  successMsg: { backgroundColor: "rgba(16,185,129,0.2)", color: "#6ee7b7", padding: 12, borderRadius: 10, marginTop: 14, fontSize: 13 },
  submitBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: COLORS.teal, borderRadius: 12, height: 50, marginTop: 18 },
  submitText: { color: COLORS.navy, fontSize: 15, fontWeight: "800" },
});

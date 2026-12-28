import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { AppHeader } from "../components/AppHeader";
import { useGarageAuth } from "../context/GarageAuthContext";
import { COLORS } from "../theme/colors";
import {
  GARAGE_ROLES,
  type GarageRole,
  type OtpChallengeResponse,
  ROLE_META,
} from "../types/api";
import { normalizePhoneDigits, phoneToTechEmail } from "../utils/format";

const ROLE_ICON: Record<GarageRole, keyof typeof Ionicons.glyphMap> = {
  GARAGE_OWNER: "ribbon",
  GARAGE_MANAGER: "briefcase",
  MECHANIC: "build",
};

export function GarageLoginScreen({ onOpenRegister }: { onOpenRegister?: () => void }) {
  const { signIn, verifyOwnerOtp, resendOwnerOtp, cancelOwnerOtp } = useGarageAuth();

  const [selectedRole, setSelectedRole] = useState<GarageRole>("GARAGE_OWNER");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeResponse | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [notice, setNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const meta = ROLE_META[selectedRole];
  const isTechnicianLogin = selectedRole === "MECHANIC";

  const handleSubmit = async () => {
    if (isTechnicianLogin) {
      const digits = normalizePhoneDigits(phone);
      if (digits.length < 7 || !password) {
        setError("Enter your valid mobile number and password.");
        return;
      }
    } else if (!email.trim() || !password) {
      setError(`Enter your ${meta.label} email and password.`);
      return;
    }
    const loginIdentifier = isTechnicianLogin ? phoneToTechEmail(phone) : email.trim();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await signIn(selectedRole, loginIdentifier, password);
      if (result.otpRequired) {
        setOtpChallenge(result.challenge);
        setOtpCode("");
        setCooldown(result.challenge.resendCooldownSeconds ?? 30);
        setNotice(`Verification code sent to ${result.challenge.destination}.`);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isTechnicianLogin
            ? "Sign in failed. Please check your mobile number and password."
            : "Sign in failed. Please check your email and password.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpChallenge) return;
    const clean = otpCode.replace(/\D/g, "");
    if (clean.length < 4) {
      setError("Enter the 4-digit verification code.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await verifyOwnerOtp(otpChallenge.challengeId, clean, selectedRole);
      setOtpChallenge(null);
      setOtpCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid verification code.");
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpChallenge || cooldown > 0 || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await resendOwnerOtp(otpChallenge.challengeId);
      setCooldown(res.resendCooldownSeconds);
      setNotice(`A new verification code was sent to ${otpChallenge.destination}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend code.");
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOtp = async () => {
    const id = otpChallenge?.challengeId;
    setOtpChallenge(null);
    setOtpCode("");
    setError("");
    setNotice("");
    setCooldown(0);
    if (id) await cancelOwnerOtp(id);
  };

  return (
    <View style={styles.screen}>
      <AppHeader />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.content}
          overScrollMode="never"
          scrollEventThrottle={16}
          showsVerticalScrollIndicator
          keyboardShouldPersistTaps="handled"
        >
          {otpChallenge ? (
            <>
              <View style={styles.hero}>
                <View style={styles.iconCircle}>
                  <Ionicons name="shield-checkmark" size={28} color={COLORS.teal} />
                </View>
                <Text style={styles.kicker}>{meta.badge} SECURITY CHECK</Text>
                <Text style={styles.title}>Two-Step Verification</Text>
                <Text style={styles.sub}>
                  Enter the 4-digit verification code sent to {otpChallenge.destination}.
                </Text>
              </View>

              <View style={styles.card}>
                {notice ? <Text style={styles.notice}>{notice}</Text> : null}
                <Text style={styles.label}>Verification Code</Text>
                <TextInput
                  style={styles.otpInput}
                  value={otpCode}
                  onChangeText={(t) => setOtpCode(t.replace(/\D/g, "").slice(0, 6))}
                  keyboardType="number-pad"
                  placeholder="• • • •"
                  placeholderTextColor={COLORS.muted}
                  autoFocus
                  onSubmitEditing={handleVerifyOtp}
                />

                {error ? <Text style={styles.error}>{error}</Text> : null}

                <TouchableOpacity style={styles.btn} onPress={handleVerifyOtp} disabled={busy}>
                  {busy ? (
                    <ActivityIndicator color={COLORS.navy} />
                  ) : (
                    <Text style={styles.btnText}>Verify & Sign In</Text>
                  )}
                </TouchableOpacity>

                <View style={styles.otpFooter}>
                  <TouchableOpacity onPress={handleCancelOtp} disabled={busy}>
                    <Text style={styles.linkMuted}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={handleResendOtp} disabled={cooldown > 0 || busy}>
                    <Text style={[styles.linkAccent, (cooldown > 0 || busy) && { opacity: 0.45 }]}>
                      {cooldown > 0 ? `Resend code (${cooldown}s)` : "Resend code"}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </>
          ) : (
            <>
              <View style={styles.hero}>
                <View style={styles.iconCircle}>
                  <Ionicons name={ROLE_ICON[selectedRole]} size={28} color={COLORS.teal} />
                </View>
                <Text style={styles.kicker}>KAREVO GARAGE HUB</Text>
                <Text style={styles.title}>{meta.title}</Text>
                <Text style={styles.sub}>{meta.subtitle}</Text>
              </View>

              <View style={styles.roleCard}>
                <Text style={styles.roleLabel}>Sign in as</Text>
                <View style={styles.roleRow}>
                  {GARAGE_ROLES.map((code) => {
                    const active = selectedRole === code;
                    return (
                      <TouchableOpacity
                        key={code}
                        style={[styles.roleChip, active && styles.roleChipActive]}
                        onPress={() => {
                          setSelectedRole(code);
                          setError("");
                        }}
                      >
                        <Ionicons
                          name={ROLE_ICON[code]}
                          size={15}
                          color={active ? COLORS.navy : COLORS.teal}
                        />
                        <Text style={[styles.roleChipText, active && styles.roleChipTextActive]}>
                          {ROLE_META[code].label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.card}>
                {isTechnicianLogin ? (
                  <>
                    <Text style={styles.label}>Mobile Number</Text>
                    <TextInput
                      style={styles.input}
                      value={phone}
                      onChangeText={setPhone}
                      keyboardType="phone-pad"
                      autoCapitalize="none"
                      autoCorrect={false}
                      placeholder="+971 50 123 4567"
                      placeholderTextColor={COLORS.muted}
                    />
                  </>
                ) : (
                  <>
                    <Text style={styles.label}>Email</Text>
                    <TextInput
                      style={styles.input}
                      value={email}
                      onChangeText={setEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      placeholder={meta.placeholder}
                      placeholderTextColor={COLORS.muted}
                    />
                  </>
                )}

                <Text style={styles.label}>Password</Text>
                <View style={styles.passWrap}>
                  <TextInput
                    style={styles.passInput}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="Enter password"
                    placeholderTextColor={COLORS.muted}
                    onSubmitEditing={handleSubmit}
                  />
                  <TouchableOpacity onPress={() => setShowPassword((p) => !p)} style={styles.eyeBtn}>
                    <Ionicons
                      name={showPassword ? "eye-off-outline" : "eye-outline"}
                      size={20}
                      color={COLORS.slate}
                    />
                  </TouchableOpacity>
                </View>

                {error ? <Text style={styles.error}>{error}</Text> : null}

                <TouchableOpacity style={styles.btn} onPress={handleSubmit} disabled={busy}>
                  {busy ? (
                    <ActivityIndicator color={COLORS.navy} />
                  ) : (
                    <Text style={styles.btnText}>Sign in as {meta.label}</Text>
                  )}
                </TouchableOpacity>
              </View>

              {onOpenRegister ? (
                <TouchableOpacity style={styles.registerCard} onPress={onOpenRegister}>
                  <Ionicons name="add-circle-outline" size={22} color={COLORS.teal} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.registerTitle}>New workshop?</Text>
                    <Text style={styles.registerSub}>Register your garage to partner with Karevo.</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.slate} />
                </TouchableOpacity>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.navy },
  content: { flexGrow: 1, padding: 18, paddingBottom: 40, gap: 14 },
  hero: { alignItems: "center", paddingTop: 10, paddingHorizontal: 10 },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "rgba(0, 245, 233, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(0, 245, 233, 0.35)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  kicker: { color: COLORS.teal, fontSize: 11, fontWeight: "800", letterSpacing: 1.4, marginBottom: 4 },
  title: { color: COLORS.white, fontSize: 24, fontWeight: "800", marginBottom: 6, textAlign: "center" },
  sub: { color: COLORS.slate, fontSize: 13, lineHeight: 19, textAlign: "center" },
  roleCard: {
    backgroundColor: COLORS.navy2,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 14,
    gap: 10,
  },
  roleLabel: { color: COLORS.slate, fontSize: 12, fontWeight: "700" },
  roleRow: { flexDirection: "row", gap: 8 },
  roleChip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.32)",
    backgroundColor: COLORS.inputDark,
    borderRadius: 12,
    paddingVertical: 11,
  },
  roleChipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  roleChipText: { color: COLORS.white, fontSize: 13, fontWeight: "800" },
  roleChipTextActive: { color: COLORS.navy },
  card: {
    backgroundColor: COLORS.navy2,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(0, 245, 233, 0.2)",
    padding: 18,
    gap: 8,
  },
  label: { color: COLORS.slate, fontSize: 12.5, fontWeight: "700", marginTop: 4 },
  input: {
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 46,
    color: COLORS.white,
    fontSize: 14.5,
  },
  otpInput: {
    backgroundColor: COLORS.inputDark,
    borderWidth: 1.5,
    borderColor: COLORS.teal,
    borderRadius: 14,
    height: 58,
    color: COLORS.white,
    fontSize: 26,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: 12,
    marginTop: 4,
  },
  passWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.inputDark,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: 10,
    height: 46,
  },
  passInput: { flex: 1, color: COLORS.white, fontSize: 14.5, paddingHorizontal: 12, height: "100%" },
  eyeBtn: { paddingHorizontal: 12 },
  notice: { color: "#6ee7b7", fontSize: 12.5, fontWeight: "600", textAlign: "center" },
  error: { color: "#fca5a5", fontSize: 12.5, marginTop: 6 },
  btn: {
    backgroundColor: COLORS.teal,
    borderRadius: 12,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
  },
  btnText: { color: COLORS.navy, fontSize: 15, fontWeight: "800" },
  otpFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 },
  linkMuted: { color: COLORS.slate, fontSize: 13.5, fontWeight: "600" },
  linkAccent: { color: COLORS.teal, fontSize: 13.5, fontWeight: "700" },
  registerCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: COLORS.navy2,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 14,
  },
  registerTitle: { color: COLORS.white, fontSize: 14, fontWeight: "800" },
  registerSub: { color: COLORS.slate, fontSize: 12, marginTop: 2 },
});

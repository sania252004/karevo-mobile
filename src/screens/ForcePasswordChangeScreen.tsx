import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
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

export function ForcePasswordChangeScreen() {
  const { user, changePassword, signOut } = useGarageAuth();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleUpdate = async () => {
    setError("");
    if (!currentPassword) {
      setError("Enter the temporary password you signed in with.");
      return;
    }
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setBusy(false);
    }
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
          showsVerticalScrollIndicator
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.hero}>
            <View style={styles.iconCircle}>
              <Ionicons name="key" size={28} color={COLORS.teal} />
            </View>
            <Text style={styles.kicker}>FIRST SIGN IN</Text>
            <Text style={styles.title}>Set Your New Password</Text>
            <Text style={styles.sub}>
              Welcome{user?.fullName ? `, ${user.fullName}` : ""}. Replace your temporary password to continue, then sign in with your new password.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Temporary Password</Text>
            <TextInput
              style={styles.input}
              value={currentPassword}
              onChangeText={setCurrentPassword}
              secureTextEntry={!showPasswords}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Enter temporary password"
              placeholderTextColor={COLORS.muted}
            />

            <Text style={styles.label}>New Password</Text>
            <TextInput
              style={styles.input}
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry={!showPasswords}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="At least 8 characters"
              placeholderTextColor={COLORS.muted}
            />

            <Text style={styles.label}>Confirm New Password</Text>
            <TextInput
              style={styles.input}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showPasswords}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Re-enter new password"
              placeholderTextColor={COLORS.muted}
              onSubmitEditing={handleUpdate}
            />

            <TouchableOpacity style={styles.toggleRow} onPress={() => setShowPasswords((v) => !v)}>
              <Ionicons
                name={showPasswords ? "checkbox" : "square-outline"}
                size={18}
                color={showPasswords ? COLORS.teal : COLORS.slate}
              />
              <Text style={styles.toggleText}>Show passwords</Text>
            </TouchableOpacity>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <TouchableOpacity style={styles.btn} onPress={handleUpdate} disabled={busy}>
              {busy ? (
                <ActivityIndicator color={COLORS.navy} />
              ) : (
                <Text style={styles.btnText}>Update Password</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => void signOut()} disabled={busy}>
              <Text style={styles.cancelText}>Cancel & Sign Out</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.navy },
  content: { flexGrow: 1, padding: 18, paddingBottom: 40, gap: 16, justifyContent: "center" },
  hero: { alignItems: "center", paddingHorizontal: 8 },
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
  title: { color: COLORS.white, fontSize: 23, fontWeight: "800", marginBottom: 6, textAlign: "center" },
  sub: { color: COLORS.slate, fontSize: 13, lineHeight: 19, textAlign: "center" },
  card: {
    backgroundColor: COLORS.navy2,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(0, 245, 233, 0.2)",
    padding: 18,
    gap: 10,
  },
  label: { color: COLORS.slate, fontSize: 12.5, fontWeight: "700", marginTop: 2 },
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
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  toggleText: { color: COLORS.slate, fontSize: 12.5, fontWeight: "600" },
  error: { color: "#fca5a5", fontSize: 13, marginTop: 2 },
  btn: {
    backgroundColor: COLORS.teal,
    borderRadius: 12,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  btnText: { color: COLORS.navy, fontSize: 15, fontWeight: "800" },
  cancelBtn: { alignItems: "center", paddingVertical: 10 },
  cancelText: { color: COLORS.slate, fontSize: 13.5, fontWeight: "600" },
});

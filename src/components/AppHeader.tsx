import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useApp } from "../context/AppContext";
import { useGarageAuth } from "../context/GarageAuthContext";
import { resolveMediaUrl } from "../services/api";
import { COLORS } from "../theme/colors";
import { ROLE_META } from "../types/api";

export function AppHeader() {
  const { home, apiBaseUrl } = useApp();
  const { status, user, activeRole } = useGarageAuth();
  const insets = useSafeAreaInsets();
  const [logoFailed, setLogoFailed] = useState(false);

  const logoUrl = logoFailed ? "" : resolveMediaUrl(home?.logoUrl, apiBaseUrl);
  const signedIn = status === "ready" && Boolean(user);
  const badgeText = signedIn && activeRole ? ROLE_META[activeRole].badge : "";

  if (!signedIn && !logoUrl) {
    return <View style={{ height: Math.max(insets.top, 12), backgroundColor: COLORS.navy }} />;
  }

  return (
    <View style={[styles.bar, { paddingTop: Math.max(insets.top, 12) + 4 }]}>
      <View style={styles.brand}>
        {logoUrl ? (
          <Image
            source={{ uri: logoUrl }}
            style={styles.logo}
            resizeMode="contain"
            onError={() => setLogoFailed(true)}
          />
        ) : null}
        {badgeText ? (
          <View style={styles.tag}>
            <Text style={styles.tagText}>{badgeText}</Text>
          </View>
        ) : null}
      </View>

      {signedIn ? (
        <View style={styles.userPill}>
          <Ionicons name="person-circle-outline" size={14} color={COLORS.teal} />
          <Text style={styles.userText} numberOfLines={1}>
            {user?.fullName?.split(" ")[0] || "Staff"}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.navy,
    paddingLeft: 8,
    paddingRight: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(28, 244, 240, 0.14)",
  },
  brand: { flexDirection: "row", alignItems: "center", justifyContent: "flex-start", gap: 5, flexShrink: 1 },
  logo: { width: 24, height: 24 },
  tag: {
    backgroundColor: "rgba(0,245,233,0.14)",
    borderWidth: 1,
    borderColor: "rgba(0,245,233,0.4)",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  tagText: { color: COLORS.teal, fontSize: 9.5, fontWeight: "800", letterSpacing: 1 },
  userPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: 130,
    backgroundColor: COLORS.navy2,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
  },
  userText: { color: COLORS.white, fontSize: 11.5, fontWeight: "700" },
});

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { COLORS } from "../theme/colors";

interface Props {
  garageId: string;
  canEdit: boolean;
}

const storageKey = (garageId: string) => `karevo_garage_photos_${garageId}`;

export function GaragePhotosCard({ garageId, canEdit }: Props) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");
    AsyncStorage.getItem(storageKey(garageId))
      .then((raw) => {
        if (!active || !raw) {
          if (active) setPhotos([]);
          return;
        }
        try {
          const parsed = JSON.parse(raw);
          setPhotos(Array.isArray(parsed) ? parsed.filter((u) => typeof u === "string") : []);
        } catch {
          setPhotos([]);
        }
      })
      .catch(() => {
        if (active) setPhotos([]);
      });
    return () => {
      active = false;
    };
  }, [garageId]);

  const savePhotos = useCallback(
    async (next: string[]) => {
      setPhotos(next);
      await AsyncStorage.setItem(storageKey(garageId), JSON.stringify(next)).catch(() => undefined);
    },
    [garageId],
  );

  const pickFromLibrary = useCallback(async () => {
    setError("");
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setError("Photo library permission is required to add garage pictures.");
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        quality: 0.75,
        selectionLimit: 10,
      });
      if (res.canceled || !res.assets?.length) return;
      const newUris = res.assets.map((a) => a.uri).filter(Boolean);
      const merged = [...photos, ...newUris.filter((u) => !photos.includes(u))];
      await savePhotos(merged);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open photo library.");
    }
  }, [photos, savePhotos]);

  const takePhoto = useCallback(async () => {
    setError("");
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setError("Camera permission is required to take a garage photo.");
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.75,
      });
      if (res.canceled || !res.assets?.[0]?.uri) return;
      await savePhotos([...photos, res.assets[0].uri]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open camera.");
    }
  }, [photos, savePhotos]);

  const openAddOptions = () => {
    if (Platform.OS === "web") {
      void pickFromLibrary();
      return;
    }
    Alert.alert("Add Garage Picture", "Choose a source for your workshop picture.", [
      { text: "Photo Library", onPress: () => void pickFromLibrary() },
      { text: "Take Photo", onPress: () => void takePhoto() },
      { text: "Cancel", style: "cancel" },
    ]);
  };

  const removePhoto = (uri: string) => {
    const next = photos.filter((p) => p !== uri);
    void savePhotos(next);
  };

  if (!canEdit && photos.length === 0) return null;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Garage Photos ({photos.length})</Text>
          <Text style={styles.sub}>Saved on this device for your workshop profile.</Text>
        </View>
        {canEdit ? (
          <TouchableOpacity style={styles.addBtn} onPress={openAddOptions}>
            <Ionicons name="camera-outline" size={15} color={COLORS.navy} />
            <Text style={styles.addText}>Add</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {photos.length === 0 ? (
        <TouchableOpacity style={styles.emptyBox} onPress={openAddOptions}>
          <Ionicons name="images-outline" size={28} color={COLORS.teal} />
          <Text style={styles.emptyText}>Tap Add to upload pictures of your garage</Text>
        </TouchableOpacity>
      ) : (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={Platform.OS === "web"}
          contentContainerStyle={styles.strip}
          overScrollMode="never"
        >
          {photos.map((uri) => (
            <View key={uri} style={styles.thumbWrap}>
              <TouchableOpacity activeOpacity={0.85} onPress={() => setPreviewUri(uri)}>
                <Image source={{ uri }} style={styles.thumb} resizeMode="cover" />
              </TouchableOpacity>
              {canEdit ? (
                <TouchableOpacity
                  style={styles.removeBtn}
                  onPress={() => removePhoto(uri)}
                  accessibilityLabel="Remove photo"
                >
                  <Ionicons name="close" size={14} color={COLORS.white} />
                </TouchableOpacity>
              ) : null}
            </View>
          ))}
        </ScrollView>
      )}

      <Modal
        visible={Boolean(previewUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewUri(null)}
      >
        <Pressable style={styles.previewOverlay} onPress={() => setPreviewUri(null)}>
          {previewUri ? (
            <Image source={{ uri: previewUri }} style={styles.previewImg} resizeMode="contain" />
          ) : null}
          <TouchableOpacity style={styles.previewClose} onPress={() => setPreviewUri(null)}>
            <Ionicons name="close" size={24} color={COLORS.white} />
          </TouchableOpacity>
        </Pressable>
      </Modal>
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
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  title: { color: COLORS.white, fontSize: 15.5, fontWeight: "800" },
  sub: { color: COLORS.slate, fontSize: 11.5, marginTop: 2 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.teal,
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  addText: { color: COLORS.navy, fontSize: 12.5, fontWeight: "800" },
  error: { color: "#fca5a5", fontSize: 12 },
  emptyBox: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(0,245,233,0.35)",
    backgroundColor: COLORS.inputDark,
    borderRadius: 12,
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: "center",
    gap: 8,
  },
  emptyText: { color: COLORS.slate, fontSize: 12.5, fontWeight: "600", textAlign: "center" },
  strip: { gap: 10, paddingVertical: 2 },
  thumbWrap: { position: "relative" },
  thumb: { width: 132, height: 96, borderRadius: 12, backgroundColor: COLORS.cardDark },
  removeBtn: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(1,12,28,0.8)",
    alignItems: "center",
    justifyContent: "center",
  },
  previewOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  previewImg: { width: "100%", height: "80%" },
  previewClose: {
    position: "absolute",
    top: 44,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
});

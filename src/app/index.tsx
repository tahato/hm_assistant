import { Feather } from "@expo/vector-icons";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setIsAudioActiveAsync,
  useAudioRecorder,
} from "expo-audio";
import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HA_IP, getPlugState, sendVoiceCommand, turnOff, turnOn } from "@/api";

// ─── Constants ────────────────────────────────────────────────────────────────
const COLORS = {
  bg1: "#0B0B18",
  bg2: "#130D24",
  card: "rgba(255,255,255,0.06)",
  cardBorder: "rgba(255,255,255,0.10)",
  text: "#F5F5FF",
  sub: "#8884A0",
  on: "#22EE88",
  onDim: "rgba(34,238,136,0.15)",
  onBorder: "rgba(34,238,136,0.55)",
  onGlow: "rgba(34,238,136,0.22)",
  off: "#3E3A55",
  offBorder: "rgba(255,255,255,0.12)",
  accent: "#7C5FFF",
  accentBg: "rgba(124,95,255,0.15)",
  danger: "#FF5370",
  dangerBg: "rgba(255,83,112,0.12)",
  white: "#FFFFFF",
};

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function PlugScreen() {
  const insets = useSafeAreaInsets();
  const isWeb = Platform.OS === "web";

  // ── State (ALL hooks before any return) ──────────────────────────────────
  const [plugState, setPlugState] = useState<"on" | "off" | null>(null);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  // Animated values
  const glowAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const opacityAnim = useRef(new Animated.Value(1)).current;

  const isOn = plugState === "on";

  // ── Glow pulse when ON ────────────────────────────────────────────────────
  useEffect(() => {
    let loop: Animated.CompositeAnimation;
    if (isOn) {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(glowAnim, {
            toValue: 1,
            duration: 1800,
            useNativeDriver: false,
          }),
          Animated.timing(glowAnim, {
            toValue: 0.3,
            duration: 1800,
            useNativeDriver: false,
          }),
        ]),
      );
      loop.start();
    } else {
      glowAnim.stopAnimation();
      Animated.timing(glowAnim, {
        toValue: 0,
        duration: 400,
        useNativeDriver: false,
      }).start();
    }
    return () => loop?.stop();
  }, [isOn]);

  // ── Mic pulse when recording ───────────────────────────────────────────────
  useEffect(() => {
    let loop: Animated.CompositeAnimation;
    if (isRecording) {
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.15,
            duration: 500,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
    } else {
      pulseAnim.stopAnimation();
      Animated.timing(pulseAnim, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
    return () => loop?.stop();
  }, [isRecording]);

  // ── Button press animation ────────────────────────────────────────────────
  const animatePress = (pressed: boolean) => {
    Animated.parallel([
      Animated.spring(scaleAnim, {
        toValue: pressed ? 0.94 : 1,
        useNativeDriver: true,
        speed: 50,
        bounciness: 8,
      }),
      Animated.timing(opacityAnim, {
        toValue: pressed ? 0.75 : 1,
        duration: 80,
        useNativeDriver: true,
      }),
    ]).start();
  };

  // ── Fetch HA plug state ────────────────────────────────────────────────────
  const fetchState = useCallback(async () => {
    if (isWeb) {
      setInitialLoading(false);
      return;
    }
    try {
      setError(null);
      const data = await getPlugState();
      setPlugState(data.state === "on" ? "on" : "off");
      setLastUpdated(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      );
    } catch (err: any) {
      setError(err.message || "Cannot connect to Home Assistant");
    } finally {
      setInitialLoading(false);
    }
  }, [isWeb]);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  // ── Toggle plug ────────────────────────────────────────────────────────────
  const handleToggle = useCallback(async () => {
    if (loading || isWeb || plugState === null) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setLoading(true);
    setError(null);
    try {
      if (isOn) {
        await turnOff();
        setPlugState("off");
      } else {
        await turnOn();
        setPlugState("on");
      }
      setLastUpdated(
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      );
    } catch (err: any) {
      setError(err.message || "Failed to toggle");
      fetchState();
    } finally {
      setLoading(false);
    }
  }, [loading, isWeb, plugState, isOn, fetchState]);

  // ── Voice recording ────────────────────────────────────────────────────────
  const startRecording = useCallback(async () => {
    if (isWeb) return;
    try {
      setVoiceStatus(null);
      setVoiceTranscript(null);
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        setVoiceStatus("Microphone access denied");
        return;
      }
      await setIsAudioActiveAsync(true);
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setIsRecording(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (err: any) {
      setVoiceStatus("Could not start recording");
    }
  }, [isWeb, audioRecorder]);

  const stopRecording = useCallback(async () => {
    if (!isRecording) return;
    setIsRecording(false);
    setVoiceStatus("Transcribing…");
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await audioRecorder.stop();
      const uri = audioRecorder.uri;
      await setIsAudioActiveAsync(false);
      if (!uri) {
        setVoiceStatus("No audio captured");
        return;
      }

      const result = await sendVoiceCommand(uri);
      setVoiceTranscript(`"${result.transcript}"`);

      if (result.command === "turn_on") {
        await turnOn();
        setPlugState("on");
        setVoiceStatus("✓ Turned ON");
      } else if (result.command === "turn_off") {
        await turnOff();
        setPlugState("off");
        setVoiceStatus("✓ Turned OFF");
      } else if (result.command === "status") {
        setVoiceStatus(
          `Plug is currently ${plugState?.toUpperCase() ?? "unknown"}`,
        );
      } else {
        setVoiceStatus("Try saying 'turn on' or 'turn off'");
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      setVoiceStatus("Voice failed — " + (err.message || "Unknown error"));
    }
  }, [isRecording, audioRecorder, plugState]);

  // ── Animated derived styles ────────────────────────────────────────────────
  const glowOpacity = glowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 0.5],
  });
  const glowScale = glowAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.18],
  });

  const pt = insets.top + 12;
  const pb = insets.bottom + 24;

  return (
    <LinearGradient colors={[COLORS.bg1, COLORS.bg2]} style={s.flex}>
      <ScrollView
        contentContainerStyle={[
          s.scroll,
          { paddingTop: pt, paddingBottom: pb },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Header ── */}
        <View style={s.header}>
          <View>
            <Text style={s.appTitle}>Smart Plug</Text>
            <Text style={s.appSub}>Socket 1 · Living Room</Text>
          </View>
          <TouchableOpacity
            onPress={fetchState}
            disabled={loading || initialLoading}
            style={s.refreshBtn}
          >
            <Feather
              name="refresh-cw"
              size={18}
              color={loading ? COLORS.sub : COLORS.accent}
            />
          </TouchableOpacity>
        </View>

        {/* ── Power Button ── */}
        <View style={s.powerSection}>
          {/* Outer animated glow */}
          <Animated.View
            style={[
              s.glowLayer,
              {
                opacity: glowOpacity,
                transform: [{ scale: glowScale }],
                backgroundColor: isOn ? COLORS.on : "transparent",
              },
            ]}
          />

          {/* Ring border */}
          <Animated.View
            style={[
              s.powerRing,
              {
                borderColor: isOn ? COLORS.onBorder : COLORS.offBorder,
                transform: [{ scale: scaleAnim }],
                opacity: opacityAnim,
              },
            ]}
          >
            <Pressable
              onPress={handleToggle}
              onPressIn={() => animatePress(true)}
              onPressOut={() => animatePress(false)}
              disabled={loading || plugState === null}
              style={s.powerPressable}
            >
              <LinearGradient
                colors={isOn ? ["#1A3A2A", "#0F2A1E"] : ["#1E1B2E", "#151222"]}
                style={s.powerInner}
              >
                {loading || initialLoading ? (
                  <ActivityIndicator
                    size="large"
                    color={isOn ? COLORS.on : COLORS.sub}
                  />
                ) : (
                  <Feather
                    name="power"
                    size={54}
                    color={isOn ? COLORS.on : COLORS.off}
                  />
                )}
              </LinearGradient>
            </Pressable>
          </Animated.View>

          {/* State label */}
          <View style={s.stateRow}>
            {isOn && <View style={s.activeDot} />}
            <Text
              style={[s.stateLabel, { color: isOn ? COLORS.on : COLORS.sub }]}
            >
              {plugState === null ? "—" : isOn ? "POWERED ON" : "POWERED OFF"}
            </Text>
          </View>
          <Text style={s.stateHint}>
            {initialLoading
              ? "Connecting to Home Assistant…"
              : loading
                ? "Updating…"
                : "Tap to toggle"}
          </Text>
        </View>

        {/* ── Connection card ── */}
        <BlurView intensity={20} tint="dark" style={s.blurCard}>
          <View style={s.cardInner}>
            <View style={s.cardRow}>
              <View
                style={[
                  s.dot,
                  { backgroundColor: error ? COLORS.danger : COLORS.on },
                ]}
              />
              <Text style={s.cardLabel}>Home Assistant</Text>
              <Text style={s.cardMuted}>{HA_IP}</Text>
            </View>
            {lastUpdated && !error && (
              <View style={[s.cardRow, { marginTop: 10 }]}>
                <Feather name="clock" size={12} color={COLORS.sub} />
                <Text style={[s.cardMuted, { marginLeft: 6 }]}>
                  Updated {lastUpdated}
                </Text>
              </View>
            )}
          </View>
        </BlurView>

        {/* ── Error ── */}
        {error && (
          <BlurView intensity={20} tint="dark" style={s.blurCard}>
            <View style={s.cardInner}>
              <View style={s.cardRow}>
                <Feather name="alert-circle" size={16} color={COLORS.danger} />
                <Text
                  style={[
                    s.cardLabel,
                    { color: COLORS.danger, marginLeft: 8, flex: 1 },
                  ]}
                >
                  {error}
                </Text>
              </View>
              <TouchableOpacity style={s.retryBtn} onPress={fetchState}>
                <Feather name="refresh-cw" size={13} color={COLORS.white} />
                <Text style={s.retryText}>Retry</Text>
              </TouchableOpacity>
            </View>
          </BlurView>
        )}

        {/* ── Voice control ── */}
        <BlurView intensity={20} tint="dark" style={s.blurCard}>
          <View style={s.cardInner}>
            <View style={s.cardRow}>
              <Feather name="mic" size={15} color={COLORS.accent} />
              <Text style={[s.cardLabel, { marginLeft: 8 }]}>
                Voice Control
              </Text>
            </View>
            <Text style={s.cardMuted}>
              Hold the mic and say "turn on", "turn off", or "status"
            </Text>

            {voiceTranscript && (
              <Text style={s.transcript}>{voiceTranscript}</Text>
            )}

            {voiceStatus && (
              <View style={s.voiceStatusRow}>
                <Feather
                  name={voiceStatus.startsWith("✓") ? "check-circle" : "info"}
                  size={13}
                  color={
                    voiceStatus.startsWith("✓") ? COLORS.on : COLORS.accent
                  }
                />
                <Text
                  style={[
                    s.voiceStatusText,
                    {
                      color: voiceStatus.startsWith("✓")
                        ? COLORS.on
                        : COLORS.accent,
                    },
                  ]}
                >
                  {voiceStatus}
                </Text>
              </View>
            )}

            {/* Mic button */}
            <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
              <Pressable
                onPressIn={startRecording}
                onPressOut={stopRecording}
                style={[
                  s.micBtn,
                  {
                    backgroundColor: isRecording
                      ? "rgba(255,83,112,0.18)"
                      : COLORS.accentBg,
                    borderColor: isRecording ? COLORS.danger : COLORS.accent,
                  },
                ]}
              >
                <Feather
                  name={isRecording ? "mic" : "mic-off"}
                  size={24}
                  color={isRecording ? COLORS.danger : COLORS.accent}
                />
                <Text
                  style={[
                    s.micLabel,
                    { color: isRecording ? COLORS.danger : COLORS.accent },
                  ]}
                >
                  {isRecording ? "Listening… Release to send" : "Hold to Speak"}
                </Text>
              </Pressable>
            </Animated.View>
          </View>
        </BlurView>

        {/* ── Tips ── */}
        <BlurView intensity={20} tint="dark" style={s.blurCard}>
          <View style={s.cardInner}>
            <Text style={s.tipsHeading}>TRY SAYING</Text>
            {[
              { icon: "zap", label: "Turn on" },
              { icon: "power", label: "Turn off" },
              { icon: "info", label: "What's the status?" },
            ].map((tip) => (
              <View key={tip.label} style={s.tipRow}>
                <View style={s.tipIconBadge}>
                  <Feather
                    name={tip.icon as any}
                    size={12}
                    color={COLORS.accent}
                  />
                </View>
                <Text style={s.tipLabel}>{tip.label}</Text>
              </View>
            ))}
          </View>
        </BlurView>
      </ScrollView>
    </LinearGradient>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll: { paddingHorizontal: 20, gap: 14 },

  // Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  appTitle: {
    fontSize: 28,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    color: COLORS.text,
    letterSpacing: -0.5,
  },
  appSub: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: COLORS.sub,
    marginTop: 3,
  },
  refreshBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.accentBg,
    alignItems: "center",
    justifyContent: "center",
  },

  // Power section
  powerSection: {
    alignItems: "center",
    paddingVertical: 16,
    gap: 18,
  },
  glowLayer: {
    position: "absolute",
    width: 200,
    height: 200,
    borderRadius: 100,
    top: 16,
  },
  powerRing: {
    width: 190,
    height: 190,
    borderRadius: 95,
    borderWidth: 2,
    padding: 6,
    shadowColor: COLORS.on,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 12,
  },
  powerPressable: { flex: 1, borderRadius: 89 },
  powerInner: {
    flex: 1,
    borderRadius: 89,
    alignItems: "center",
    justifyContent: "center",
  },
  stateRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.on,
  },
  stateLabel: {
    fontSize: 18,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    letterSpacing: 2.5,
  },
  stateHint: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: COLORS.sub,
  },

  // Blur cards
  blurCard: {
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
  },
  cardInner: { padding: 18, gap: 12 },
  cardRow: { flexDirection: "row", alignItems: "center" },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  cardLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
    color: COLORS.text,
  },
  cardMuted: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: COLORS.sub,
  },

  // Error
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.danger,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 10,
    alignSelf: "flex-start",
  },
  retryText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },

  // Voice
  transcript: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: COLORS.sub,
    fontStyle: "italic",
  },
  voiceStatusRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  voiceStatusText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
  micBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingVertical: 16,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  micLabel: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Inter_600SemiBold",
  },

  // Tips
  tipsHeading: {
    fontSize: 11,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    color: COLORS.sub,
    letterSpacing: 1.5,
  },
  tipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
  },
  tipIconBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: COLORS.accentBg,
    alignItems: "center",
    justifyContent: "center",
  },
  tipLabel: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: COLORS.text,
  },

  // Web
  webCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.cardBorder,
    borderRadius: 22,
    padding: 30,
    maxWidth: 360,
    width: "100%",
    alignItems: "center",
    gap: 14,
  },
  webIconRing: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: COLORS.accentBg,
    alignItems: "center",
    justifyContent: "center",
  },
  webTitle: {
    fontSize: 22,
    fontWeight: "700",
    fontFamily: "Inter_700Bold",
    color: COLORS.text,
  },
  webBody: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: COLORS.sub,
    textAlign: "center",
    lineHeight: 21,
  },
  webDivider: {
    width: "100%",
    height: 1,
    backgroundColor: COLORS.cardBorder,
  },
  webHint: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: COLORS.sub,
    textAlign: "center",
    lineHeight: 20,
  },
});

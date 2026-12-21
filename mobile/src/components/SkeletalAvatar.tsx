import React, {useCallback, useEffect, useRef, useState} from 'react';
import {Platform, Pressable, StyleSheet, Text, View} from 'react-native';
import RNFS from 'react-native-fs';
import {WebView, WebViewMessageEvent} from 'react-native-webview';
import {readInstalledSignPayload, type InstalledSignPayload} from '../services/SignLanguageService';
import type {JsonMotionDocument} from '../services/JsonMotionLoader';
import {KinematicExecutionPlan} from '../services/KinematicExecutionPlan';
import {recordNonFatalError} from '../services/CrashlyticsService';

// WebView 14 currently publishes cross-platform props as an intersection that
// TypeScript 6 reduces to `never`; the runtime component API remains unchanged.
const AvatarWebView = WebView as unknown as React.ComponentType<any>;

const AVATAR_RUNTIME_URI = Platform.OS === 'ios'
  ? `file://${RNFS.MainBundlePath}/avatar/index.html`
  : 'file:///android_asset/avatar/index.html';

export type AvatarClip = string;
export type AvatarRenderMode = 'points' | 'rigged';

type Props = {
  clip: AvatarClip;
  playbackId: number;
  playbackSpeed: number;
  paused: boolean;
  continuePhrase: boolean;
  preloadClips?: readonly AvatarClip[];
  installedSignsSignature?: string;
  avatarZoom: number;
  renderMode: AvatarRenderMode;
  kinematicPlan?: KinematicExecutionPlan;
  onClipEnd: () => void;
  onReady?: () => void;
  onUnavailable?: () => void;
  onPlaybackDiagnostic?: (event: string, value: string) => void;
};

const MAX_QUEUED_PRELOAD_CLIPS = 3;

async function loadClipPayload(normalizedClip: string): Promise<InstalledSignPayload | undefined> {
  if (__DEV__ && normalizedClip === 'DIEZ') {
    // Keep the temporary DIEZ preview connected to the editable local
    // draft so avatar checks on a device show the latest hand pose.
    const motionDocument = require('../../assets/motions/drafts/numbers/diez.motion.json') as JsonMotionDocument;
    return {
      contentBase64: '',
      motionDocument,
      avatarProfile: motionDocument.avatarProfile,
    };
  }
  return readInstalledSignPayload(normalizedClip);
}

function buildInstallScript(clipName: string, payload: InstalledSignPayload): string {
  return payload.motionDocument
    ? `window.installVozualMotionJson(${JSON.stringify(clipName)}, ${JSON.stringify(payload.motionDocument)}, ${JSON.stringify(payload.avatarProfile)}); `
    : `window.installVozualMotionBase64(${JSON.stringify(clipName)}, ${JSON.stringify(payload.contentBase64)}, ${JSON.stringify(payload.avatarProfile)}); `;
}

type RuntimeMessage = {
  type?: 'ready' | 'ended' | 'error';
  playbackId?: number;
  message?: string;
  riggedStatus?: string;
  riggedError?: string;
  riggedAligned?: boolean;
  riggedBoneCount?: number;
  riggedHasShoulders?: boolean;
};

export function SkeletalAvatar({clip, playbackId, playbackSpeed, paused, continuePhrase, preloadClips = [], installedSignsSignature = '', avatarZoom, renderMode, kinematicPlan, onClipEnd, onReady, onUnavailable, onPlaybackDiagnostic}: Props) {
  const webView = useRef<WebView>(null);
  const runtimeLoadStartedAt = useRef<number | undefined>(undefined);
  const installedClipsRef = useRef<Set<string>>(new Set());
  const inFlightLoadsRef = useRef<Map<string, Promise<InstalledSignPayload | undefined>>>(new Map());
  const [ready, setReady] = useState(false);
  const [runtimeError, setRuntimeError] = useState('');
  const hasQueuedFollower = preloadClips.length > 0;

  const ensureClipPayload = useCallback((normalizedClip: string) => {
    const existing = inFlightLoadsRef.current.get(normalizedClip);
    if (existing) return existing;
    const pending = loadClipPayload(normalizedClip).finally(() => {
      inFlightLoadsRef.current.delete(normalizedClip);
    });
    inFlightLoadsRef.current.set(normalizedClip, pending);
    return pending;
  }, []);

  const resetInstalledCache = useCallback(() => {
    installedClipsRef.current.clear();
    inFlightLoadsRef.current.clear();
  }, []);

  useEffect(() => {
    resetInstalledCache();
  }, [installedSignsSignature, resetInstalledCache]);

  const restartRuntime = useCallback(() => {
    // WKWebView may terminate only its WebContent process under memory
    // pressure. Native speech keeps recognizing words, but the old playback
    // never sends `ended`, leaving the sign queue blocked. Reset readiness so
    // the current clip is injected again after the reloaded runtime announces
    // itself.
    resetInstalledCache();
    setReady(false);
    setRuntimeError('');
    onPlaybackDiagnostic?.('avatar-web-content-terminated', 'reloading');
    onUnavailable?.();
    webView.current?.reload();
  }, [onPlaybackDiagnostic, onUnavailable, resetInstalledCache]);

  useEffect(() => {
    if (!ready || kinematicPlan || preloadClips.length === 0) return;
    let cancelled = false;
    const candidates = Array.from(
      new Set(
        preloadClips
          .map(item => item.trim().toUpperCase())
          .filter(item => item && item !== 'IDLE' && item !== 'PHRASE_WAIT'),
      ),
    ).slice(0, MAX_QUEUED_PRELOAD_CLIPS);

    const preloadSequentially = async () => {
      for (const normalized of candidates) {
        if (cancelled) return;
        if (installedClipsRef.current.has(normalized)) {
          webView.current?.injectJavaScript(`window.preloadVozualClip?.(${JSON.stringify(normalized)}); true;`);
          continue;
        }
        const payload = await ensureClipPayload(normalized);
        if (cancelled || !payload) continue;
        if (!installedClipsRef.current.has(normalized)) {
          webView.current?.injectJavaScript(
            `${buildInstallScript(normalized, payload)}window.preloadVozualClip?.(${JSON.stringify(normalized)}); true;`,
          );
          installedClipsRef.current.add(normalized);
        }
      }
    };

    preloadSequentially().catch(() => undefined);
    return () => { cancelled = true; };
  }, [ensureClipPayload, kinematicPlan, preloadClips, ready]);

  useEffect(() => {
    if (!ready || kinematicPlan || !hasQueuedFollower) return;
    webView.current?.injectJavaScript(`window.setVozualHasQueuedFollower?.(${playbackId}, true); true;`);
  }, [hasQueuedFollower, kinematicPlan, playbackId, ready]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const send = async () => {
      if (kinematicPlan) {
        setRuntimeError('');
        const script = `window.setVozualRenderMode(${JSON.stringify(renderMode)}); window.playVozualKinematicPlan(${JSON.stringify(kinematicPlan)}, ${playbackId}, ${playbackSpeed}); window.tickVozualAnimation?.(); true;`;
        webView.current?.injectJavaScript(script);
        return;
      }
      const normalizedClip = clip.trim().toUpperCase();
      let installScript = '';
      if (normalizedClip && normalizedClip !== 'IDLE' && normalizedClip !== 'PHRASE_WAIT'
          && !installedClipsRef.current.has(normalizedClip)) {
        const payload = await ensureClipPayload(normalizedClip);
        if (cancelled) return;
        if (!payload) {
          setRuntimeError(`La seña ${clip} no está descargada.`);
          onPlaybackDiagnostic?.('avatar-motion-missing', clip);
          onClipEnd();
          return;
        }
        onPlaybackDiagnostic?.(
          payload.motionDocument ? 'avatar-motion-json-frames' : 'avatar-motion-base64-bytes',
          payload.motionDocument
            ? String(payload.motionDocument.frames.length)
            : String(payload.contentBase64.length),
        );
        installScript = buildInstallScript(clip, payload);
        installedClipsRef.current.add(normalizedClip);
      }
      setRuntimeError('');
      // Keep the renderer selection and clip in one command. Android WebView
      // can defer an isolated visibility update while idle, whereas playback
      // wakes the render loop immediately.
      const script = `${installScript}window.setVozualRenderMode(${JSON.stringify(renderMode)}); window.playVozualClip(${JSON.stringify(clip)}, ${playbackId}, ${playbackSpeed}, ${continuePhrase}, ${hasQueuedFollower}); window.tickVozualAnimation?.(); true;`;
      webView.current?.injectJavaScript(script);
    };
    send().catch(error => {
      if (cancelled) return;
      const detail = error instanceof Error ? error.message : String(error);
      console.error(`[Captured skeleton] Motion load failed: ${detail}`);
      recordNonFatalError('avatar_playback', new Error('Avatar motion load failed'), {
        stage: 'motion_load',
      });
      setRuntimeError(`No se pudo cargar la seña ${clip}.`);
      onPlaybackDiagnostic?.('avatar-motion-load-error', detail.slice(0, 120));
      onClipEnd();
    });
    return () => { cancelled = true; };
  }, [clip, continuePhrase, ensureClipPayload, hasQueuedFollower, kinematicPlan, onClipEnd, onPlaybackDiagnostic, playbackId, playbackSpeed, ready, renderMode]);

  const sendZoom = useCallback(() => {
    if (!ready) return;
    webView.current?.injectJavaScript(`window.setVozualAvatarZoom(${avatarZoom}); true;`);
  }, [avatarZoom, ready]);

  useEffect(sendZoom, [sendZoom]);

  const sendRenderMode = useCallback(() => {
    if (!ready) return;
    webView.current?.postMessage(JSON.stringify({type: 'set-render-mode', mode: renderMode}));
    // Retain injection as a compatibility fallback for older WebView builds.
    webView.current?.injectJavaScript(`window.setVozualRenderMode(${JSON.stringify(renderMode)}); true;`);
  }, [ready, renderMode]);

  useEffect(sendRenderMode, [sendRenderMode]);

  useEffect(() => {
    if (!ready) return;
    webView.current?.injectJavaScript(`window.setVozualPlaybackPaused?.(${paused}); true;`);
  }, [paused, ready]);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    let message: RuntimeMessage;
    try {
      message = JSON.parse(event.nativeEvent.data) as RuntimeMessage;
    } catch {
      return;
    }
    if (message.type === 'ready') {
      const riggedError = message.riggedError
        ? `No se pudo cargar el personaje: ${message.riggedError}`
        : message.riggedStatus === 'loaded' && !message.riggedAligned
          ? `El personaje cargó, pero no se alineó (${message.riggedBoneCount ?? 0} huesos; hombros: ${message.riggedHasShoulders ? 'sí' : 'no'}).`
        : '';
      if (riggedError) {
        console.error(`[Rigged avatar] ${riggedError}`);
        recordNonFatalError('avatar_playback', new Error('Rigged avatar initialization failed'), {
          stage: 'rigged_init',
          bone_count: message.riggedBoneCount ?? 0,
        });
      }
      setRuntimeError(riggedError);
      setReady(true);
      if (runtimeLoadStartedAt.current !== undefined) {
        onPlaybackDiagnostic?.(
          'avatar-runtime-ready-ms',
          String(Math.max(0, Date.now() - runtimeLoadStartedAt.current)),
        );
        runtimeLoadStartedAt.current = undefined;
      }
      onReady?.();
    } else if (message.type === 'ended' && message.playbackId === playbackId) {
      onPlaybackDiagnostic?.('avatar-playback-ended', clip);
      onClipEnd();
    } else if (message.type === 'error') {
      const detail = message.message || 'Error desconocido del motor 3D.';
      console.error(`[Captured skeleton] ${detail}`);
      recordNonFatalError('avatar_playback', new Error('Avatar runtime playback failed'), {
        stage: 'runtime_error',
      });
      onPlaybackDiagnostic?.('avatar-playback-error', detail.slice(0, 120));
      setRuntimeError(`No se pudo cargar el esqueleto: ${detail}`);
      onPlaybackDiagnostic?.('avatar-runtime-error', 'reported');
    }
  }, [clip, onClipEnd, onPlaybackDiagnostic, onReady, playbackId]);

  return (
    <View style={styles.container}>
      <AvatarWebView
        ref={webView}
        testID="vozual-avatar-webview"
        source={{uri: AVATAR_RUNTIME_URI}}
        originWhitelist={['*']}
        allowFileAccess
        allowFileAccessFromFileURLs
        allowUniversalAccessFromFileURLs
        javaScriptEnabled
        domStorageEnabled={false}
        mixedContentMode="never"
        onMessage={onMessage}
        onLoadStart={() => {
          runtimeLoadStartedAt.current = Date.now();
          resetInstalledCache();
          setReady(false);
        }}
        onContentProcessDidTerminate={restartRuntime}
        style={styles.webView}
        containerStyle={styles.webView}
        overScrollMode="never"
        scrollEnabled={false}
      />
      {!ready && !runtimeError && <Text style={styles.status}>Cargando esqueleto capturado…</Text>}
      {!!runtimeError && <View style={styles.recovery}>
        <Text accessibilityRole="alert" style={styles.recoveryText}>{runtimeError}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reintentar cargar el avatar"
          onPress={restartRuntime}
          style={styles.retryButton}
        >
          <Text style={styles.retryButtonText}>REINTENTAR AVATAR</Text>
        </Pressable>
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, alignSelf: 'stretch', backgroundColor: '#68786E'},
  webView: {flex: 1, backgroundColor: '#68786E'},
  status: {position: 'absolute', alignSelf: 'center', top: '48%', color: '#D8E1EC'},
  recovery: {position: 'absolute', alignSelf: 'center', top: '43%', alignItems: 'center', gap: 12},
  recoveryText: {color: '#D8E1EC', textAlign: 'center', paddingHorizontal: 20},
  retryButton: {borderWidth: 1, borderColor: '#6FE3DF', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9},
  retryButtonText: {color: '#6FE3DF', fontWeight: '700', fontSize: 12},
});

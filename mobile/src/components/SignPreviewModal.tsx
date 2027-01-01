import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import {SkeletalAvatar} from './SkeletalAvatar';
import {useI18n} from '../i18n/I18n';
import {isNewlyPublishedSign, type PublishedSign} from '../services/SignLanguageService';
import {publishedAtForLscGloss} from '../services/LinguisticCatalogService';

type Props = {
  sign: PublishedSign | null;
  installed: boolean;
  downloading: boolean;
  downloadDisabled: boolean;
  downloadLabel?: string;
  downloadProgress: number;
  installedSignsSignature: string;
  dailyLimit: number | null;
  remainingCount?: number;
  usageLoading: boolean;
  usageError: boolean;
  onRequestPlay: () => Promise<'allowed' | 'limit' | 'error'>;
  onOpenPlus: () => void;
  onDownload: (sign: PublishedSign) => void;
  onClose: () => void;
};

const NORMAL_SPEED = 1;
const SLOW_SPEED = 0.7;
const MIN_AVATAR_ZOOM = 0.85;
const MAX_AVATAR_ZOOM = 1.3;
const AVATAR_ZOOM_STEP = 0.05;

/**
 * Focused modal sheet that demonstrates a single LSC sign on the 3D avatar
 * without crowding the searchable sign catalog list.
 */
export function SignPreviewModal({
  sign,
  installed,
  downloading,
  downloadDisabled,
  downloadLabel,
  downloadProgress,
  installedSignsSignature,
  dailyLimit,
  remainingCount,
  usageLoading,
  usageError,
  onRequestPlay,
  onOpenPlus,
  onDownload,
  onClose,
}: Props) {
  const {t} = useI18n();
  const {height} = useWindowDimensions();
  const [playbackId, setPlaybackId] = useState(0);
  const [playedSignId, setPlayedSignId] = useState<string | undefined>(undefined);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(NORMAL_SPEED);
  const [avatarZoom, setAvatarZoom] = useState(1);
  const [avatarReady, setAvatarReady] = useState(false);
  const [requestingPlay, setRequestingPlay] = useState(false);
  const [requestError, setRequestError] = useState(false);
  const [requestBlocked, setRequestBlocked] = useState(false);

  const signId = sign?.id;
  const hasPlayed = Boolean(signId && playedSignId === signId);
  const stageHeight = Math.min(340, Math.max(240, Math.round(height * 0.38)));

  useEffect(() => {
    if (!signId) {
      setPlayedSignId(undefined);
      return;
    }
    setPaused(false);
    setSpeed(NORMAL_SPEED);
    setAvatarZoom(1);
    setAvatarReady(false);
    setRequestError(false);
    setRequestBlocked(false);
  }, [signId]);

  useEffect(() => {
    if (dailyLimit === null || (remainingCount !== undefined && remainingCount > 0)) {
      setRequestBlocked(false);
    }
  }, [dailyLimit, remainingCount]);

  const handleReplay = useCallback(async () => {
    if (!signId || requestingPlay || usageLoading) return;
    if (dailyLimit !== null && (remainingCount === 0 || requestBlocked)) return;
    setRequestError(false);
    setRequestingPlay(true);
    try {
      const result = await onRequestPlay();
      if (result === 'limit') {
        setRequestBlocked(true);
        return;
      }
      if (result === 'error') {
        setRequestError(true);
        return;
      }
      setRequestBlocked(false);
      setPaused(false);
      setPlayedSignId(signId);
      setPlaybackId(previous => previous + 1);
    } catch {
      setRequestError(true);
    } finally {
      setRequestingPlay(false);
    }
  }, [dailyLimit, onRequestPlay, remainingCount, requestBlocked, requestingPlay, signId, usageLoading]);

  const handleTogglePause = useCallback(() => {
    setPaused(previous => !previous);
  }, []);

  const handleToggleSpeed = useCallback(() => {
    setSpeed(previous => (previous === NORMAL_SPEED ? SLOW_SPEED : NORMAL_SPEED));
  }, []);

  const handleZoom = useCallback((direction: -1 | 1) => {
    setAvatarZoom(current => Math.min(
      MAX_AVATAR_ZOOM,
      Math.max(MIN_AVATAR_ZOOM, Math.round((current + direction * AVATAR_ZOOM_STEP) * 100) / 100),
    ));
  }, []);

  const handleAvatarReady = useCallback(() => {
    setAvatarReady(true);
  }, []);

  const handleClipEnd = useCallback(() => {
    // Keep the last pose visible until the user chooses to replay.
  }, []);

  if (!sign) return null;

  const aliases = sign.speechAliases.filter(alias => (
    alias.trim().toLocaleUpperCase('es-CO') !== sign.gloss
  ));
  const categoryEyebrow = sign.categories.length > 0
    ? sign.categories.map(value => value.replace(/_/g, ' ').toLocaleUpperCase('es-CO')).join(' · ')
    : t('library.preview.eyebrow');
  const speedDisplay = speed === SLOW_SPEED ? '0.7x' : '1x';
  const newlyPublished = isNewlyPublishedSign(
    sign.publishedAt ?? publishedAtForLscGloss(sign.gloss),
  );

  return (
    <Modal
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible
    >
      <View style={styles.backdrop}>
        <Pressable
          accessibilityLabel={t('library.preview.closeLabel')}
          accessibilityRole="button"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerCopy}>
              <Text numberOfLines={1} style={styles.eyebrow}>
                {categoryEyebrow}
              </Text>
              <View style={styles.titleLine}>
                <Text style={styles.title}>{sign.gloss}</Text>
                {newlyPublished ? (
                  <View accessibilityLabel={t('library.badge.newAccessibility')} style={styles.newSignBadge}>
                    <Text style={styles.newSignBadgeText}>{t('library.badge.new')}</Text>
                  </View>
                ) : null}
              </View>
              {aliases.length > 0 ? (
                <Text numberOfLines={2} style={styles.subtitle}>
                  {t('library.alsoRecognizes', {aliases: aliases.join(', ')})}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              accessibilityLabel={t('library.preview.closeLabel')}
              accessibilityRole="button"
              onPress={onClose}
              style={styles.closeButton}
            >
              <Text style={styles.closeButtonText}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.stage, {height: stageHeight}]}>
            {installed ? (
              <>
                <SkeletalAvatar
                  avatarZoom={avatarZoom}
                  clip={hasPlayed ? sign.gloss : 'IDLE'}
                  continuePhrase={false}
                  installedSignsSignature={installedSignsSignature}
                  onClipEnd={handleClipEnd}
                  onReady={handleAvatarReady}
                  paused={paused}
                  playbackId={playbackId}
                  playbackSpeed={speed}
                  renderMode="rigged"
                />
                {!avatarReady ? (
                  <View pointerEvents="none" style={styles.loadingOverlay}>
                    <ActivityIndicator color="#38BDF8" size="large" />
                    <Text style={styles.loadingText}>{t('library.preview.loading')}</Text>
                  </View>
                ) : null}
              </>
            ) : (
              <View style={styles.emptyStage}>
                <Text style={styles.emptyStageText}>
                  {t('library.preview.downloadToView')}
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={downloadDisabled}
                  onPress={() => onDownload(sign)}
                  style={[styles.downloadButton, downloadDisabled && styles.buttonDisabled]}
                >
                  <Text style={styles.downloadButtonText}>
                    {downloading
                      ? t('library.downloading', {progress: Math.round(downloadProgress * 100)})
                      : (downloadLabel ?? t('library.action.downloadOne'))}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {installed ? (
            <View style={styles.usageStatus}>
              <Text style={styles.usageStatusText}>
                {usageLoading
                  ? t('library.preview.usageChecking')
                  : usageError || requestError
                    ? t('library.preview.usageError')
                    : dailyLimit === null
                      ? t('library.preview.usageUnlimited')
                      : remainingCount === 0 || requestBlocked
                        ? t('library.preview.usageExhausted', {limit: dailyLimit})
                        : t('library.preview.usageRemaining', {
                          remaining: remainingCount ?? dailyLimit,
                          limit: dailyLimit,
                        })}
              </Text>
              {dailyLimit !== null && (remainingCount === 0 || requestBlocked) ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={onOpenPlus}
                  style={styles.upgradeButton}
                >
                  <Text style={styles.upgradeButtonText}>{t('library.preview.usageUpgrade')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
          {installed ? (
            <View style={styles.controls}>
              <TouchableOpacity
                accessibilityLabel={hasPlayed ? t('library.preview.replay') : t('library.preview.play')}
                accessibilityRole="button"
                accessibilityState={{disabled: usageLoading || (dailyLimit !== null && (remainingCount === 0 || requestBlocked))}}
                disabled={usageLoading || requestingPlay || (dailyLimit !== null && (remainingCount === 0 || requestBlocked))}
                onPress={handleReplay}
                style={[styles.replayButton, (usageLoading || requestingPlay || (dailyLimit !== null && (remainingCount === 0 || requestBlocked))) && styles.buttonDisabled]}
              >
                <Text style={styles.replayButtonText}>
                  {requestingPlay
                    ? t('library.preview.usageChecking')
                    : hasPlayed
                      ? t('library.preview.replay')
                      : t('library.preview.play')}
                </Text>
              </TouchableOpacity>
              {hasPlayed ? (
                <>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityState={{selected: paused}}
                    onPress={handleTogglePause}
                    style={[styles.secondaryButton, paused && styles.secondaryButtonActive]}
                  >
                    <Text style={[styles.secondaryButtonText, paused && styles.secondaryButtonTextActive]}>
                      {paused ? t('library.preview.resume') : t('library.preview.pause')}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityLabel={t('library.preview.speedLabel', {speed: speedDisplay})}
                    accessibilityRole="button"
                    accessibilityState={{selected: speed === SLOW_SPEED}}
                    onPress={handleToggleSpeed}
                    style={[styles.speedButton, speed === SLOW_SPEED && styles.secondaryButtonActive]}
                  >
                    <Text style={[styles.secondaryButtonText, speed === SLOW_SPEED && styles.secondaryButtonTextActive]}>
                      {speedDisplay}
                    </Text>
                  </TouchableOpacity>
                </>
              ) : null}
            </View>
          ) : null}
          {installed ? (
            <View style={styles.zoomControls}>
              <Text style={styles.zoomLabel}>{t('library.preview.zoom')}</Text>
              <View style={styles.zoomAdjustments}>
                <TouchableOpacity
                  accessibilityLabel={t('library.preview.zoomOut')}
                  accessibilityRole="button"
                  disabled={avatarZoom <= MIN_AVATAR_ZOOM}
                  onPress={() => handleZoom(-1)}
                  style={[styles.zoomButton, avatarZoom <= MIN_AVATAR_ZOOM && styles.buttonDisabled]}
                >
                  <Text style={styles.zoomButtonText}>−</Text>
                </TouchableOpacity>
                <Text style={styles.zoomValue}>{Math.round(avatarZoom * 100)}%</Text>
                <TouchableOpacity
                  accessibilityLabel={t('library.preview.zoomIn')}
                  accessibilityRole="button"
                  disabled={avatarZoom >= MAX_AVATAR_ZOOM}
                  onPress={() => handleZoom(1)}
                  style={[styles.zoomButton, avatarZoom >= MAX_AVATAR_ZOOM && styles.buttonDisabled]}
                >
                  <Text style={styles.zoomButtonText}>+</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: '#0F172A',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#29394F',
    padding: 20,
    shadowColor: '#000000',
    shadowOffset: {width: 0, height: 14},
    shadowOpacity: 0.45,
    shadowRadius: 24,
    elevation: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerCopy: {
    flex: 1,
  },
  eyebrow: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  title: {
    color: '#F8FAFC',
    fontSize: 24,
    fontWeight: '800',
    marginTop: 4,
  },
  titleLine: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },
  newSignBadge: {
    backgroundColor: '#D9F99D',
    borderColor: '#BEF264',
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  newSignBadgeText: {
    color: '#365314',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.45,
  },
  subtitle: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonText: {
    color: '#CBD5E1',
    fontSize: 15,
    fontWeight: '800',
  },
  stage: {
    marginTop: 16,
    borderRadius: 20,
    backgroundColor: '#07111F',
    borderWidth: 1,
    borderColor: '#1E293B',
    overflow: 'hidden',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#07111F',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
  emptyStageText: {
    color: '#CBD5E1',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },
  downloadButton: {
    minHeight: 46,
    minWidth: 160,
    backgroundColor: '#0284C7',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  downloadButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  buttonDisabled: {
    backgroundColor: '#475569',
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  usageStatus: {
    marginTop: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 13,
    backgroundColor: '#07111F',
    borderWidth: 1,
    borderColor: '#1E293B',
    alignItems: 'center',
    gap: 8,
  },
  usageStatusText: {
    color: '#B9CCDB',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  upgradeButton: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 11,
    backgroundColor: '#153F49',
    alignItems: 'center',
    justifyContent: 'center',
  },
  upgradeButtonText: {
    color: '#8DE8DE',
    fontSize: 11,
    fontWeight: '900',
  },
  zoomControls: {
    minHeight: 56,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: '#07111F',
    borderWidth: 1,
    borderColor: '#1E293B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  zoomLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  zoomAdjustments: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  zoomButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomButtonText: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '800',
    lineHeight: 26,
  },
  zoomValue: {
    minWidth: 52,
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
  },
  replayButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: '#0284C7',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  replayButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '900',
  },
  secondaryButton: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  speedButton: {
    minHeight: 48,
    minWidth: 58,
    borderRadius: 14,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryButtonActive: {
    backgroundColor: '#155E75',
    borderColor: '#38BDF8',
  },
  secondaryButtonText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '800',
  },
  secondaryButtonTextActive: {
    color: '#E0F2FE',
  },
});

import React, {useMemo, useState} from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/I18n';
import {logBreadcrumb} from '../services/AnalyticsService';
import {
  groupInstalledSignsByHandPosture,
  type VozualHandPostureId,
} from '../services/HandshapeCatalogService';
import type {InstalledSign} from '../services/SignLanguageService';
import {SkeletalAvatar} from './SkeletalAvatar';

type Props = {
  installedSigns: readonly InstalledSign[];
  onClose: () => void;
};

export const HandshapeLabScreen: React.FC<Props> = ({installedSigns, onClose}) => {
  const {locale, t} = useI18n();
  const groups = useMemo(
    () => groupInstalledSignsByHandPosture(installedSigns),
    [installedSigns],
  );
  const [selectedId, setSelectedId] = useState<VozualHandPostureId>(
    groups[0]?.posture.id ?? 'open_palm',
  );
  const [previewGloss, setPreviewGloss] = useState<string>('');
  const [playbackId, setPlaybackId] = useState(0);

  const selectedGroup =
    groups.find(group => group.posture.id === selectedId) ?? groups[0];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      testID="handshape-lab-screen">
      <View style={styles.topRow}>
        <View>
          <Text style={styles.title}>{t('handGuide.title')}</Text>
          <Text style={styles.subtitle}>{t('handGuide.subtitle')}</Text>
        </View>
        <Pressable
          testID="handshape-close-button"
          style={styles.closeBtn}
          onPress={onClose}>
          <Text style={styles.closeText}>{t('handGuide.close')}</Text>
        </Pressable>
      </View>

      <View style={styles.avatarBox}>
        {previewGloss ? (
          <SkeletalAvatar
            clip={previewGloss}
            playbackId={playbackId}
            playbackSpeed={1}
            paused={false}
            continuePhrase={false}
            avatarZoom={1}
            renderMode="rigged"
            onClipEnd={() => undefined}
          />
        ) : (
          <View style={styles.emptyPreview}>
            <Text style={styles.emptyPreviewText}>{t('handGuide.previewHint')}</Text>
          </View>
        )}
      </View>

      <View style={styles.postureGrid}>
        {groups.map(({posture}) => {
          const active = posture.id === selectedGroup?.posture.id;
          return (
            <Pressable
              key={posture.id}
              testID={`handshape-posture-${posture.id}`}
              style={[styles.postureChip, active && styles.postureChipActive]}
              onPress={() => {
                const count =
                  groups.find(g => g.posture.id === posture.id)?.matchingSigns.length ?? 0;
                logBreadcrumb('handshape_posture_selected', {
                  posture_id: posture.id,
                  matching_count: count,
                });
                setSelectedId(posture.id);
              }}>
              <Text style={styles.postureIcon}>{posture.icon}</Text>
              <Text style={styles.postureName}>
                {locale === 'en-US' ? posture.nameEn : posture.nameEs}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {selectedGroup && (
        <View style={styles.detailCard} testID="handshape-detail-card">
          <Text style={styles.detailTitle}>
            {selectedGroup.posture.icon}{' '}
            {locale === 'en-US'
              ? selectedGroup.posture.nameEn
              : selectedGroup.posture.nameEs}
          </Text>
          <Text style={styles.detailDesc}>
            {locale === 'en-US'
              ? selectedGroup.posture.descriptionEn
              : selectedGroup.posture.descriptionEs}
          </Text>

          {selectedGroup.matchingSigns.length === 0 ? (
            <Text style={styles.comingSoon} testID="handshape-coming-soon">
              {t('handGuide.comingSoon')}
            </Text>
          ) : (
            <View style={styles.signsSection}>
              <Text style={styles.signsHeader}>
                {t('handGuide.signsCount', {
                  count: selectedGroup.matchingSigns.length,
                })}
              </Text>
              <View style={styles.signsRow}>
                {selectedGroup.matchingSigns.map(sign => (
                  <Pressable
                    key={sign.gloss}
                    testID={`handshape-sign-${sign.gloss}`}
                    style={[
                      styles.signChip,
                      previewGloss === sign.gloss && styles.signChipActive,
                    ]}
                    onPress={() => {
                      setPreviewGloss(sign.gloss);
                      setPlaybackId(id => id + 1);
                    }}>
                    <Text style={styles.signChipText}>▶ {sign.gloss}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#0F172A'},
  content: {padding: 16, paddingBottom: 28},
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  title: {color: '#F8FAFC', fontSize: 20, fontWeight: '800'},
  subtitle: {color: '#94A3B8', fontSize: 13, marginTop: 2},
  closeBtn: {
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  closeText: {color: '#E2E8F0', fontSize: 13, fontWeight: '700'},
  avatarBox: {
    height: 200,
    marginTop: 12,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#111C33',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  emptyPreview: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  emptyPreviewText: {color: '#94A3B8', fontSize: 13, textAlign: 'center'},
  postureGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  postureChip: {
    width: '48%',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  postureChipActive: {borderColor: '#38BDF8', backgroundColor: '#0C4A6E'},
  postureIcon: {fontSize: 18},
  postureName: {color: '#F8FAFC', fontSize: 13, fontWeight: '700'},
  detailCard: {
    marginTop: 14,
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  detailTitle: {color: '#F8FAFC', fontSize: 16, fontWeight: '800'},
  detailDesc: {color: '#CBD5E1', fontSize: 13, marginTop: 4},
  comingSoon: {color: '#FBBF24', fontSize: 13, fontWeight: '700', marginTop: 12},
  signsSection: {marginTop: 12},
  signsHeader: {color: '#94A3B8', fontSize: 12, fontWeight: '700', marginBottom: 8},
  signsRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  signChip: {
    backgroundColor: '#0F172A',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  signChipActive: {borderColor: '#38BDF8', backgroundColor: '#0C4A6E'},
  signChipText: {color: '#F8FAFC', fontSize: 12, fontWeight: '700'},
});

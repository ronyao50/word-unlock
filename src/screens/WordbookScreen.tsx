import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { AppSettings, Progress } from '../types';
import { radius, useTheme, useThemedStyles, type Palette } from '../theme';
import { getAnyWord } from '../services/storage';
import { speakWord, stopSpeaking } from '../services/speech';
import { stageLabel } from '../services/scheduler';
import { useI18n } from '../i18n';

type Kind = 'all' | 'favorite' | 'struggling';

interface Props {
  kind: Kind;
  items: Progress[];
  settings: AppSettings;
  onChangeKind: (k: Kind) => void;
  onRemove: (idx: number) => void;
}

const TABS: { key: Kind; labelKey: string }[] = [
  { key: 'all', labelKey: '全部' },
  { key: 'favorite', labelKey: '收藏' },
  { key: 'struggling', labelKey: '不认识' },
];

function WordbookRow({
  item,
  settings,
  onRemove,
}: {
  item: Progress;
  settings: AppSettings;
  onRemove: (idx: number) => void;
}) {
  const [playing, setPlaying] = useState(false);
  const styles = useThemedStyles(createStyles);
  const { t } = useI18n();
  const word = getAnyWord(item.idx);
  if (!word) return null;

  const handleSpeak = async () => {
    if (!settings.speechEnabled) return;
    setPlaying(true);
    await speakWord(
      { idx: word.idx, clean: word.clean },
      {
        accent: settings.accent,
        rate: settings.speechRate,
        onState: (s) => {
          if (s.phase !== 'playing') setPlaying(false);
        },
      }
    );
    setPlaying(false);
  };

  return (
    <View style={styles.row}>
      <View style={styles.rowMain}>
        <View style={styles.rowTop}>
          <Text style={styles.rowWord}>{word.clean}</Text>
          {item.favorite ? <Text style={[styles.tag, styles.tagFav]}>{t('收藏')}</Text> : null}
          {item.struggling ? <Text style={[styles.tag, styles.tagUnknown]}>{t('不认识')}</Text> : null}
        </View>
        <Text style={styles.rowIpa}>
          {word.ipa && word.ipa !== '—' ? word.ipa : ''} {word.pos}
        </Text>
        <Text style={styles.rowMean}>{word.meaning}</Text>
        <Text style={styles.rowStage}>
          {word.unit} · {stageLabel(item)} · {t('遗忘 {n} 次', { n: item.lapses })}
        </Text>
      </View>
      <View style={styles.rowOps}>
        <Pressable
          onPress={handleSpeak}
          disabled={!settings.speechEnabled}
          style={({ pressed }) => [styles.opBtn, pressed && styles.pressed, !settings.speechEnabled && styles.disabled]}
        >
          <Text style={styles.opText}>{playing ? t('播放中') : t('发音')}</Text>
        </Pressable>
        <Pressable
          onPress={() => onRemove(item.idx)}
          style={({ pressed }) => [styles.opBtn, styles.opRemove, pressed && styles.pressed]}
        >
          <Text style={[styles.opText, styles.opRemoveText]}>{t('移除')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function WordbookScreen({ kind, items, settings, onChangeKind, onRemove }: Props) {
  const styles = useThemedStyles(createStyles);
  const { t } = useI18n();
  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const filtered = items.filter((p) => (kind === 'all' ? true : kind === 'favorite' ? p.favorite : p.struggling));

  return (
    <View style={styles.flex}>
      <Text style={styles.pageTitle}>{t('生词本')}</Text>
      <View style={styles.tabs}>
        {TABS.map((tabItem) => {
          const count = items.filter((p) => (tabItem.key === 'all' ? true : tabItem.key === 'favorite' ? p.favorite : p.struggling)).length;
          return (
            <Pressable
              key={tabItem.key}
              onPress={() => onChangeKind(tabItem.key)}
              style={[styles.tab, kind === tabItem.key && styles.tabOn]}
            >
              <Text style={[styles.tabText, kind === tabItem.key && styles.tabTextOn]}>
                {t(tabItem.labelKey)} {count}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <ScrollView style={styles.flex} contentContainerStyle={styles.list}>
        {filtered.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>{t('生词本是空的')}</Text>
            <Text style={styles.emptyText}>
              {t('在卡片或通知上点“收藏 / 生词本”以及卡片上点“不认识”的单词会出现在这里（含自定义词库的词），可单独发音或移除。')}
            </Text>
          </View>
        ) : (
          filtered.map((p) => <WordbookRow key={p.idx} item={p} settings={settings} onRemove={onRemove} />)
        )}
      </ScrollView>
    </View>
  );
}

const createStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    tabs: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 8 },
    pageTitle: { fontSize: 22, fontWeight: '800', color: c.brandText, paddingHorizontal: 16, paddingTop: 14 },
    tab: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: radius.pill,
      backgroundColor: c.segTrack,
      marginRight: 8,
    },
    tabOn: { backgroundColor: c.brand },
    tabText: { fontSize: 13, color: c.sub, fontWeight: '600' },
    tabTextOn: { color: c.onBrand },
    list: { padding: 16, paddingBottom: 32 },
    row: {
      flexDirection: 'row',
      backgroundColor: c.card,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
      padding: 12,
      marginBottom: 10,
    },
    rowMain: { flex: 1, paddingRight: 8 },
    rowTop: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
    rowWord: { fontSize: 18, fontWeight: '800', color: c.ink, marginRight: 8 },
    tag: { fontSize: 10, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill, overflow: 'hidden' },
    tagFav: { color: c.amber, backgroundColor: c.amberSoft },
    tagUnknown: { color: c.red, backgroundColor: c.redSoft },
    rowIpa: { fontSize: 13, color: c.ipa, marginTop: 3 },
    rowMean: { fontSize: 14, color: c.ink, marginTop: 3 },
    rowStage: { fontSize: 11, color: c.faint, marginTop: 4 },
    rowOps: { justifyContent: 'center' },
    opBtn: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: radius.sm,
      backgroundColor: c.brandSoft,
      marginVertical: 3,
      alignItems: 'center',
    },
    opText: { fontSize: 13, fontWeight: '700', color: c.brandText },
    opRemove: { backgroundColor: c.redSoft },
    opRemoveText: { color: c.red },
    disabled: { opacity: 0.4 },
    pressed: { opacity: 0.7 },
    emptyBox: {
      marginTop: 28,
      padding: 22,
      borderRadius: radius.lg,
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
      alignItems: 'center',
    },
    emptyTitle: { fontSize: 16, fontWeight: '700', color: c.ink },
    emptyText: { fontSize: 13, color: c.sub, marginTop: 8, lineHeight: 20, textAlign: 'center' },
  });

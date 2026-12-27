import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { AppSettings, Stats, WordPick } from '../types';
import { radius, useTheme, useThemedStyles, type Palette } from '../theme';
import WordCard from '../components/WordCard';
import { HAS_EXAMPLES } from '../data/words';
import { describeScope } from '../services/storage';
import { useI18n } from '../i18n';

interface Props {
  pick: WordPick | null;
  settings: AppSettings;
  stats: Stats;
  nativeAvailable: boolean;
  onKnown: () => void;
  onUnknown: () => void;
  onToggleFavorite: () => void;
  onNext: () => void;
  onGoSettings: () => void;
  onGoLibraries: () => void;
}

function StatChip({ label, value, tone }: { label: string; value: number; tone: 'blue' | 'green' | 'amber' | 'gray' }) {
  const c = useTheme();
  const styles = useThemedStyles(createStyles);
  const bg =
    tone === 'blue' ? c.brandSoft : tone === 'green' ? c.greenSoft : tone === 'amber' ? c.amberSoft : c.cardSoft;
  const fg =
    tone === 'blue' ? c.brandText : tone === 'green' ? c.green : tone === 'amber' ? c.amber : c.sub;
  return (
    <View style={[styles.chip, { backgroundColor: bg }]}>
      <Text style={[styles.chipNum, { color: fg }]}>{value}</Text>
      <Text style={styles.chipLabel}>{label}</Text>
    </View>
  );
}

export default function HomeScreen({
  pick,
  settings,
  stats,
  nativeAvailable,
  onKnown,
  onUnknown,
  onToggleFavorite,
  onNext,
  onGoSettings,
  onGoLibraries,
}: Props) {
  const styles = useThemedStyles(createStyles);
  const { t } = useI18n();
  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>{t('解锁背单词')}</Text>
      <Text style={styles.subtitle}>
        {t('抽查范围：{scope} · 共 {n} 词', { scope: describeScope(settings), n: stats.total })}
      </Text>

      <View style={styles.chips}>
        <StatChip label={t('待复习')} value={stats.dueCount} tone="green" />
        <StatChip label={t('新词')} value={stats.newCount} tone="blue" />
        <StatChip label={t('已学')} value={stats.learnedCount} tone="gray" />
        <StatChip label={t('生词本')} value={stats.favoriteCount + stats.strugglingCount} tone="amber" />
      </View>

      {!nativeAvailable ? (
        <Pressable onPress={onGoSettings} style={styles.warnBox}>
          <Text style={styles.warnTitle}>{t('解锁弹窗原生模块不可用')}</Text>
          <Text style={styles.warnText}>
            {t('当前运行环境（如 Expo Go）不含原生广播接收器。请使用 development build 或 APK 安装包体验解锁提醒。点此查看设置页说明。')}
          </Text>
        </Pressable>
      ) : !settings.unlockEnabled ? (
        <Pressable onPress={onGoSettings} style={styles.warnBox}>
          <Text style={styles.warnTitle}>{t('解锁提醒已关闭')}</Text>
          <Text style={styles.warnText}>{t('到设置页打开“解锁后弹出单词提醒”，解锁手机时才会弹出单词。点此前往设置。')}</Text>
        </Pressable>
      ) : null}

      {pick ? (
        <WordCard
          word={pick.word}
          progress={pick.progress}
          settings={settings}
          source={pick.source}
          onKnown={onKnown}
          onUnknown={onUnknown}
          onToggleFavorite={onToggleFavorite}
          onNext={onNext}
        />
      ) : (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>{t('词库还没有单词')}</Text>
          <Text style={styles.emptyText}>
            {t('本软件不内置任何词库。请到「词库」页手动添加单词，或批量导入你自己的词库文件后再开始学习。')}
          </Text>
          <Pressable
            onPress={onGoLibraries}
            style={{ marginTop: 14, backgroundColor: '#3B82F6', paddingHorizontal: 22, paddingVertical: 10, borderRadius: 10 }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>{t('去添加 / 导入词库')}</Text>
          </Pressable>
        </View>
      )}

      {pick && !HAS_EXAMPLES ? (
        <Text style={styles.note}>
          {t('说明：词库数据里没有例句字段，卡片上不显示例句区；如后续补充 example 字段会自动显示。')}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const createStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    content: { padding: 16, paddingBottom: 32 },
    title: { fontSize: 22, fontWeight: '800', color: c.brandText, marginTop: 4 },
    subtitle: { fontSize: 12, color: c.sub, marginTop: 4 },
    chips: { flexDirection: 'row', marginTop: 14, marginHorizontal: -4 },
    chip: {
      flex: 1,
      marginHorizontal: 4,
      borderRadius: radius.md,
      paddingVertical: 10,
      alignItems: 'center',
    },
    chipNum: { fontSize: 18, fontWeight: '800' },
    chipLabel: { fontSize: 11, color: c.sub, marginTop: 2 },
    warnBox: {
      marginTop: 14,
      padding: 12,
      borderRadius: radius.md,
      backgroundColor: c.amberSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.amberLine,
    },
    warnTitle: { fontSize: 13, fontWeight: '700', color: c.amber },
    warnText: { fontSize: 12, color: c.sub, marginTop: 4, lineHeight: 18 },
    emptyBox: {
      marginTop: 18,
      padding: 24,
      borderRadius: radius.lg,
      backgroundColor: c.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
      alignItems: 'center',
    },
    emptyTitle: { fontSize: 17, fontWeight: '700', color: c.ink },
    emptyText: { fontSize: 13, color: c.sub, marginTop: 8, lineHeight: 20, textAlign: 'center' },
    note: { fontSize: 11, color: c.faint, marginTop: 14, lineHeight: 17 },
  });

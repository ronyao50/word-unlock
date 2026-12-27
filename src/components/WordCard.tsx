import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppSettings, Progress, SelectionSource, Word } from '../types';
import { contrastText, mix, radius, useTheme, useThemedStyles, type Palette } from '../theme';
import { speakWord, stopSpeaking, type PlayState } from '../services/speech';
import { nextKnownIntervalDays, nextReviewText, stageLabel } from '../services/scheduler';
import { useI18n } from '../i18n';

interface Props {
  word: Word;
  progress: Progress;
  settings: AppSettings;
  source: SelectionSource;
  onKnown: () => void;
  onUnknown: () => void;
  onToggleFavorite: () => void;
  onNext: () => void;
}

const SOURCE_KEY: Record<SelectionSource, string> = {
  review: '到期复习',
  new: '新词',
  random: '随机巩固',
  empty: '词库为空',
};

export default function WordCard({
  word,
  progress,
  settings,
  source,
  onKnown,
  onUnknown,
  onToggleFavorite,
  onNext,
}: Props) {
  const [play, setPlay] = useState<PlayState>({ phase: 'idle' });
  const c = useTheme();
  const styles = useThemedStyles(createStyles);
  const { t } = useI18n();

  const handlePlay = useCallback(async () => {
    if (!settings.speechEnabled) {
      setPlay({ phase: 'error', message: t('发音已在设置中关闭，请先开启“发音开关”') });
      return;
    }
    setPlay({ phase: 'playing', via: 'local', message: t('正在准备音频…') });
    const used = await speakWord(
      { idx: word.idx, clean: word.clean },
      {
        accent: settings.accent,
        rate: settings.speechRate,
        onState: (s) => setPlay(s),
      }
    );
    if (used === null) {
      setPlay({ phase: 'error', message: t('发音失败，请重试或检查系统 TTS 引擎') });
    }
  }, [word.idx, word.clean, settings.speechEnabled, settings.accent, settings.speechRate, t]);

  // 切换单词：重置状态；按设置自动读一遍；离开时停止播放
  useEffect(() => {
    setPlay({ phase: 'idle' });
    if (settings.speechEnabled && settings.autoSpeak) {
      handlePlay();
    }
    return () => {
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [word.idx]);

  const playing = play.phase === 'playing';
  const statusText =
    play.phase === 'playing'
      ? play.via === 'tts'
        ? t('使用系统 TTS 发音')
        : t('正在播放本地音频')
      : play.phase === 'error'
      ? t('发音失败')
      : settings.speechEnabled
      ? settings.accent === 'gb'
        ? t('点击播放英式发音')
        : t('点击播放美式发音')
      : t('发音开关已关闭');

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={[styles.badge, source === 'review' ? styles.badgeReview : source === 'new' ? styles.badgeNew : styles.badgeRandom]}>
          <Text style={[styles.badgeText, source === 'review' ? styles.badgeTextReview : source === 'new' ? styles.badgeTextNew : styles.badgeTextRandom]}>
            {t(SOURCE_KEY[source])}
          </Text>
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {word.section ? `${word.unit} · ${word.section}` : word.unit}
        </Text>
      </View>

      <View style={styles.wordRow}>
        <Text style={styles.word}>{word.clean}</Text>
        {word.isStar ? <Text style={styles.star}>*</Text> : null}
      </View>

      <View style={styles.phonRow}>
        {word.ipa && word.ipa !== '—' ? <Text style={styles.ipa}>{word.ipa}</Text> : null}
        {word.pos ? <Text style={styles.pos}>{word.pos}</Text> : null}
      </View>

      <Text style={styles.meaning}>{word.meaning || t('（暂无释义）')}</Text>

      {word.example ? (
        <View style={styles.exampleBox}>
          <Text style={styles.exampleLabel}>{t('例句')}</Text>
          <Text style={styles.exampleText}>{word.example}</Text>
        </View>
      ) : null}

      <View style={styles.reviewRow}>
        <Text style={styles.reviewInfo}>
          {stageLabel(progress)} · {nextReviewText(progress, Date.now())}
        </Text>
        <Text style={styles.reviewHint}>{t('本次“认识”后约 {n} 天复习', { n: nextKnownIntervalDays(progress) })}</Text>
      </View>

      <Pressable
        onPress={handlePlay}
        style={({ pressed }) => [styles.playBtn, playing && styles.playBtnActive, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={t('一键发音')}
      >
        {playing && play.via === 'local' && play.message === t('正在准备音频…') ? (
          <ActivityIndicator color={c.brandText} size="small" />
        ) : null}
        <Text style={styles.playText}>{playing ? t('播放中…点击重播') : t('一键发音')}</Text>
      </Pressable>
      <Text style={[styles.status, play.phase === 'error' && styles.statusError]}>{statusText}</Text>

      <View style={styles.actions}>
        <Pressable
          onPress={onUnknown}
          style={({ pressed }) => [styles.actBtn, styles.actUnknown, pressed && styles.pressed]}
        >
          <Text style={[styles.actText, styles.actTextUnknown]}>{t('不认识')}</Text>
          <Text style={styles.actSub}>{t('10 分钟后再学')}</Text>
        </Pressable>
        <Pressable
          onPress={onKnown}
          style={({ pressed }) => [styles.actBtn, styles.actKnown, pressed && styles.pressed]}
        >
          <Text style={[styles.actText, styles.actTextKnown]}>{t('认识')}</Text>
          <Text style={[styles.actSub, styles.actSubKnown]}>{t('进入下一阶段')}</Text>
        </Pressable>
      </View>

      <View style={styles.actions2}>
        <Pressable
          onPress={onToggleFavorite}
          style={({ pressed }) => [
            styles.actBtn,
            styles.actGhost,
            progress.favorite && styles.actFavOn,
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.actText, progress.favorite && styles.actTextFavOn]}>
            {progress.favorite ? t('已收藏') : t('收藏')}
          </Text>
          <Text style={styles.actSub}>{progress.favorite ? t('已加入生词本') : t('加入生词本')}</Text>
        </Pressable>
        <Pressable
          onPress={onNext}
          style={({ pressed }) => [styles.actBtn, styles.actGhost, pressed && styles.pressed]}
        >
          <Text style={styles.actText}>{t('下一个')}</Text>
          <Text style={styles.actSub}>{t('不记录直接换词')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (c: Palette) =>
  StyleSheet.create({
    card: {
      backgroundColor: c.card,
      borderRadius: radius.lg,
      padding: 18,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
    },
    topRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
    badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, marginRight: 8 },
    badgeNew: { backgroundColor: c.brandSoft },
    badgeReview: { backgroundColor: c.greenSoft },
    badgeRandom: { backgroundColor: c.amberSoft },
    badgeText: { fontSize: 12, fontWeight: '700' },
    badgeTextNew: { color: c.brandText },
    badgeTextReview: { color: c.green },
    badgeTextRandom: { color: c.amber },
    meta: { flex: 1, fontSize: 12, color: c.faint },
    wordRow: { flexDirection: 'row', alignItems: 'flex-start' },
    word: { fontSize: 36, fontWeight: '800', color: c.ink, letterSpacing: 0.3 },
    star: { fontSize: 22, fontWeight: '800', color: c.star, marginLeft: 4, marginTop: 2 },
    phonRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', marginTop: 6 },
    ipa: { fontSize: 16, color: c.ipa, marginRight: 10 },
    pos: { fontSize: 14, fontStyle: 'italic', color: c.sub },
    meaning: { fontSize: 19, color: c.ink, marginTop: 10, lineHeight: 28, fontWeight: '600' },
    exampleBox: {
      marginTop: 12,
      padding: 10,
      borderRadius: radius.sm,
      backgroundColor: c.cardSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
    },
    exampleLabel: { fontSize: 11, color: c.faint, marginBottom: 4 },
    exampleText: { fontSize: 14, color: c.ink, lineHeight: 21 },
    reviewRow: { marginTop: 14 },
    reviewInfo: { fontSize: 12, color: c.sub },
    reviewHint: { fontSize: 12, color: c.faint, marginTop: 2 },
    playBtn: {
      marginTop: 14,
      height: 46,
      borderRadius: radius.md,
      backgroundColor: c.brandSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.brandSoftBorder,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    playBtnActive: { backgroundColor: c.brandSoftBorder },
    playText: { fontSize: 16, fontWeight: '700', color: c.brandText, marginLeft: 6 },
    status: { fontSize: 12, color: c.sub, textAlign: 'center', marginTop: 6 },
    statusError: { color: c.red },
    actions: { flexDirection: 'row', marginTop: 16, marginHorizontal: -4 },
    actions2: { flexDirection: 'row', marginTop: 10, marginHorizontal: -4 },
    actBtn: { flex: 1, marginHorizontal: 4, borderRadius: radius.md, paddingVertical: 10, alignItems: 'center' },
    actKnown: { backgroundColor: c.green },
    actUnknown: { backgroundColor: c.redSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: c.redLine },
    actGhost: { backgroundColor: c.cardSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line },
    actFavOn: { backgroundColor: c.amberSoft, borderColor: c.amberLine },
    actText: { fontSize: 16, fontWeight: '700', color: c.ink },
    actTextKnown: { color: contrastText(c.green) },
    actTextUnknown: { color: c.red },
    actTextFavOn: { color: c.amber },
    actSub: { fontSize: 11, color: c.sub, marginTop: 2 },
    actSubKnown: { color: mix(contrastText(c.green), c.green, 0.25) },
    pressed: { opacity: 0.75 },
  });

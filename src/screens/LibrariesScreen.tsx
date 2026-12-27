import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { type AppSettings, type CustomLibrary, type ScopeMode, type Word } from '../types';
import { radius, useTheme, useThemedStyles, type Palette } from '../theme';
import { speakWord } from '../services/speech';
import { useI18n } from '../i18n';
import {
  addCustomWord,
  countLibWords,
  createCustomLibrary,
  deleteCustomLibrary,
  deleteCustomWord,
  describeScope,
  getAllWords,
  getCustomLibraries,
  getCustomWords,
  getScopedWordPool,
  importCustomWordsBatch,
  parseWordsFromText,
  renameCustomLibrary,
  updateCustomWordByIdx,
} from '../services/storage';

interface Props {
  settings: AppSettings;
  onChangeSettings: (patch: Partial<AppSettings>) => void;
  onDataChanged: () => void;
}

interface ParsedPreview {
  items: { word: string; meaning: string }[];
  skipped: number;
  sourceLabel: string;
}

export default function LibrariesScreen({ settings, onChangeSettings, onDataChanged }: Props) {
  const c = useTheme();
  const styles = useThemedStyles(createStyles);
  const { t } = useI18n();
  const [rev, setRev] = useState(0);
  const bump = () => {
    setRev((r) => r + 1);
    onDataChanged();
  };

  // ---------- 抽查范围（指定单词选择器） ----------
  const [pickFilterLib, setPickFilterLib] = useState<string>('all');
  const [pickSearch, setPickSearch] = useState('');

  const allWords = useMemo(() => getAllWords(), [rev]);
  const libs = useMemo(() => getCustomLibraries(), [rev]);
  const scopedPool = useMemo(() => getScopedWordPool(settings), [settings, rev, allWords]);

  const pickFilteredWords = useMemo(() => {
    const q = pickSearch.trim().toLowerCase();
    return allWords.filter((w) => {
      const libOk = pickFilterLib === 'all' || w.libId === pickFilterLib;
      if (!libOk) return false;
      if (!q) return true;
      return w.clean.toLowerCase().includes(q) || w.meaning.toLowerCase().includes(q);
    });
  }, [allWords, pickFilterLib, pickSearch]);

  const selectedIdxSet = useMemo(() => new Set(settings.scopeWordIdxs), [settings.scopeWordIdxs]);
  const selectedValidCount = useMemo(
    () => allWords.filter((w) => selectedIdxSet.has(w.idx)).length,
    [allWords, selectedIdxSet]
  );

  const setScopeMode = (mode: ScopeMode) => {
    onChangeSettings({ scopeMode: mode });
  };

  const toggleScopeLib = (libId: string) => {
    const cur = settings.scopeLibIds.includes(libId)
      ? settings.scopeLibIds.filter((x) => x !== libId)
      : [...settings.scopeLibIds, libId];
    onChangeSettings({ scopeLibIds: cur });
  };

  const toggleScopeWord = (idx: number) => {
    const cur = selectedIdxSet.has(idx)
      ? settings.scopeWordIdxs.filter((x) => x !== idx)
      : [...settings.scopeWordIdxs, idx];
    onChangeSettings({ scopeWordIdxs: cur });
  };

  const selectFilteredWords = (add: boolean) => {
    const ids = new Set(settings.scopeWordIdxs);
    for (const w of pickFilteredWords) {
      if (add) ids.add(w.idx);
      else ids.delete(w.idx);
    }
    onChangeSettings({ scopeWordIdxs: Array.from(ids) });
  };

  // ---------- 手动添加单词 ----------
  const [addTarget, setAddTarget] = useState<string>('new'); // 自定义库 id 或 'new'
  const [addNewLibName, setAddNewLibName] = useState('');
  const [manualWord, setManualWord] = useState('');
  const [manualMeaning, setManualMeaning] = useState('');

  const effectiveAddTarget = addTarget === 'new' || libs.some((l) => l.id === addTarget) ? addTarget : 'new';

  const handleManualAdd = () => {
    const w = manualWord.trim();
    const m = manualMeaning.trim();
    if (!w || !m) {
      Alert.alert(t('请补全内容'), t('单词和中文意思都要填写。'));
      return;
    }
    let targetLibId = effectiveAddTarget;
    if (targetLibId === 'new') {
      const lib = createCustomLibrary(addNewLibName.trim() || undefined);
      targetLibId = lib.id;
      setAddNewLibName('');
    }
    const res = addCustomWord(targetLibId, w, m);
    if (res.kind === 'invalid') {
      Alert.alert(t('添加失败'), res.message);
      return;
    }
    setAddTarget(targetLibId);
    setManualWord('');
    setManualMeaning('');
    bump();
  };

  // ---------- 新建词库 ----------
  const [newLibName, setNewLibName] = useState('');

  const handleCreateLib = () => {
    const lib = createCustomLibrary(newLibName.trim() || undefined);
    setNewLibName('');
    setAddTarget(lib.id);
    bump();
  };

  // ---------- 词条管理弹窗 ----------
  const [detailLibId, setDetailLibId] = useState<string | null>(null);
  const [detailSearch, setDetailSearch] = useState('');
  const [detailWord, setDetailWord] = useState('');
  const [detailMeaning, setDetailMeaning] = useState('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameText, setRenameText] = useState('');

  const openDetail = (libId: string) => {
    setDetailLibId(libId);
    setDetailSearch('');
    setDetailWord('');
    setDetailMeaning('');
    setEditingIdx(null);
    setRenaming(false);
  };

  const detailLib: CustomLibrary | undefined = detailLibId ? libs.find((l) => l.id === detailLibId) : undefined;
  const detailLibName = detailLib ? detailLib.name : '';

  const detailWords = useMemo(() => {
    if (!detailLibId) return [];
    const base = getCustomWords(detailLibId);
    const q = detailSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((w) => w.clean.toLowerCase().includes(q) || w.meaning.toLowerCase().includes(q));
  }, [detailLibId, detailSearch, rev]);

  const handleDetailSave = () => {
    if (!detailLibId) return;
    const w = detailWord.trim();
    const m = detailMeaning.trim();
    if (!w || !m) {
      Alert.alert(t('请补全内容'), t('单词和意思都不能为空。'));
      return;
    }
    if (editingIdx !== null) {
      const r = updateCustomWordByIdx(editingIdx, w, m);
      if (!r.ok) Alert.alert(t('保存失败'), r.message);
      setEditingIdx(null);
      setDetailWord('');
      setDetailMeaning('');
      bump();
      return;
    }
    const r = addCustomWord(detailLibId, w, m);
    if (r.kind === 'invalid') Alert.alert(t('添加失败'), r.message);
    else {
      setDetailWord('');
      setDetailMeaning('');
      bump();
    }
  };

  const confirmDeleteLib = (lib: CustomLibrary) => {
    Alert.alert(
      t('删除词库'),
      t('确定删除词库「{name}」（{n} 个单词）吗？该库单词的学习进度也会一并清除，已收藏/不认识的标记会移除，不可恢复。', { name: lib.name, n: countLibWords(lib.id) }),
      [
        { text: t('取消'), style: 'cancel' },
        {
          text: t('删除'),
          style: 'destructive',
          onPress: () => {
            deleteCustomLibrary(lib.id);
            bump();
          },
        },
      ]
    );
  };

  const handleExportLib = async (libName: string, words: Word[]) => {
    if (words.length === 0) {
      Alert.alert(t('空词库'), t('这个词库里还没有单词，先添加或导入一些吧。'));
      return;
    }
    try {
      const body = words.map((w) => `${w.clean},${w.meaning.replace(/\r?\n/g, ' ')}`).join('\n');
      await Share.share({
        title: libName,
        message: `${libName} (${words.length})\n${body}`,
      });
    } catch (e) {
      Alert.alert(t('导出分享失败'), String(e));
    }
  };

  // ---------- 导入弹窗 ----------
  const [importOpen, setImportOpen] = useState(false);
  const [importTarget, setImportTarget] = useState<string>('new'); // 自定义库 id 或 'new'
  const [importNewLibName, setImportNewLibName] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [preview, setPreview] = useState<ParsedPreview | null>(null);
  const [busy, setBusy] = useState(false);

  const openImport = (targetLibId?: string) => {
    const existingCustomTarget =
      targetLibId && libs.some((l) => l.id === targetLibId) ? targetLibId : undefined;
    const defaultNew = targetLibId === undefined && libs.length === 0 ? true : !existingCustomTarget;
    setImportTarget(existingCustomTarget || (defaultNew ? 'new' : libs[0].id));
    setImportNewLibName('');
    setPasteText('');
    setPreview(null);
    setImportOpen(true);
  };

  const applyParsed = (raw: string, sourceLabel: string, suggestedLibName?: string) => {
    const res = parseWordsFromText(raw);
    setPreview({ items: res.items, skipped: res.skipped, sourceLabel });
    if (suggestedLibName && importTarget === 'new' && !importNewLibName.trim()) {
      setImportNewLibName(suggestedLibName);
    }
  };

  const pickImportFile = async () => {
    setBusy(true);
    try {
      const r = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (r.canceled || !r.assets || r.assets.length === 0) return;
      const asset = r.assets[0];
      let raw: string;
      try {
        raw = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.UTF8 });
      } catch (e) {
        Alert.alert(t('读取文件失败'), t('无法以 UTF-8 读取该文件：\n{e}\n\n如果文件是 .xlsx 表格，请先在电脑另存为 CSV（UTF-8）或 TXT 再导入。', { e: String(e) }));
        return;
      }
      if (raw.includes('\uFFFD')) {
        Alert.alert(t('文件编码提醒'), t('检测到非 UTF-8 字符（可能是 ANSI/GBK 编码）。若导入后中文乱码，请用电脑记事本“另存为 → 编码 UTF-8”后重新导入。'));
      }
      const baseName = (asset.name || '').replace(/\.[^.]+$/, '').trim();
      applyParsed(raw, asset.name || t('本地文件'), baseName);
    } catch (e) {
      Alert.alert(t('选择文件失败'), String(e));
    } finally {
      setBusy(false);
    }
  };

  const parsePasted = () => {
    if (!pasteText.trim()) {
      Alert.alert(t('没有内容'), t('请先把单词和意思粘贴到输入框里。'));
      return;
    }
    applyParsed(pasteText, t('粘贴的文本'));
  };

  const confirmImport = () => {
    if (!preview || preview.items.length === 0) {
      Alert.alert(t('没有可导入的词条'), t('请先选择文件或粘贴文本并解析出至少 1 个词条。'));
      return;
    }
    let targetId = importTarget;
    if (importTarget !== 'new' && !libs.some((l) => l.id === importTarget)) {
      targetId = 'new';
    }
    if (targetId === 'new') {
      const lib = createCustomLibrary(importNewLibName.trim() || undefined);
      targetId = lib.id;
    }
    const { added, updated } = importCustomWordsBatch(targetId, preview.items);
    const total = countLibWords(targetId);
    setImportOpen(false);
    setPreview(null);
    setPasteText('');
    bump();

    Alert.alert(t('导入完成'), t('新增 {a} 个词条，更新已有释义 {b} 个。该词库现有 {total} 个单词。', { a: added, b: updated, total }), [
      {
        text: t('只抽查这个词库'),
        onPress: () => onChangeSettings({ scopeMode: 'libraries', scopeLibIds: [targetId] }),
      },
      { text: t('好的'), style: 'default' },
    ]);
  };

  const speakQuick = (w: Word) => {
    speakWord({ idx: w.idx, clean: w.clean }, { accent: settings.accent, rate: settings.speechRate }).catch(() => undefined);
  };

  const scopeFallbackWarn = useMemo(() => {
    if (settings.scopeMode === 'all') return false;
    if (settings.scopeMode === 'libraries') {
      const ids = new Set(settings.scopeLibIds);
      return !allWords.some((w) => !!w.libId && ids.has(w.libId));
    }
    return selectedValidCount === 0;
  }, [settings.scopeMode, settings.scopeLibIds, allWords, selectedValidCount]);

  return (
    <View style={styles.flex}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.pageTitle}>{t('词库与抽查')}</Text>

        {/* ==================== 抽查范围 ==================== */}
        <Text style={styles.sectionTitle}>{t('抽查范围')}</Text>
        <View style={styles.card}>
          <View style={styles.segment}>
            <Pressable onPress={() => setScopeMode('all')} style={[styles.segBtn, styles.flex1, settings.scopeMode === 'all' && styles.segOn]}>
              <Text style={[styles.segText, settings.scopeMode === 'all' && styles.segTextOn]}>{t('全部词库')}</Text>
            </Pressable>
            <Pressable onPress={() => setScopeMode('libraries')} style={[styles.segBtn, styles.flex1, settings.scopeMode === 'libraries' && styles.segOn]}>
              <Text style={[styles.segText, settings.scopeMode === 'libraries' && styles.segTextOn]}>{t('按词库')}</Text>
            </Pressable>
            <Pressable onPress={() => setScopeMode('words')} style={[styles.segBtn, styles.flex1, settings.scopeMode === 'words' && styles.segOn]}>
              <Text style={[styles.segText, settings.scopeMode === 'words' && styles.segTextOn]}>{t('指定单词')}</Text>
            </Pressable>
          </View>

          <View style={styles.scopeSummaryBox}>
            <Text style={styles.scopeSummaryText}>
              {t('当前生效：{scope} · 共 {n} 词', { scope: describeScope(settings), n: scopedPool.length })}
            </Text>
            {scopeFallbackWarn ? (
              <Text style={styles.warnInlineText}>{t('所选范围为空，已自动按“全部词库”兜底抽词；勾选词条后立即生效。')}</Text>
            ) : null}
            <Text style={styles.rowHint}>
              {t('卡片页、解锁通知显示的词、报词方式（到期优先/没背的/随机抽查）以及首页统计都只会在当前抽查范围内取词。')}
            </Text>
          </View>

          {settings.scopeMode === 'libraries' ? (
            <View style={{ marginTop: 6 }}>
              {libs.map((lib) => {
                const on = settings.scopeLibIds.includes(lib.id);
                return (
                  <View key={lib.id} style={styles.libCheckRow}>
                    <Pressable onPress={() => toggleScopeLib(lib.id)} style={styles.checkHit}>
                      <Text style={styles.checkbox}>{on ? '☑' : '☐'}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.libCheckName}>{lib.name}</Text>
                        <Text style={styles.rowHintNoMargin}>{t('{n} 词 · 自定义', { n: countLibWords(lib.id) })}</Text>
                      </View>
                    </Pressable>
                  </View>
                );
              })}
              {libs.length === 0 ? (
                <Text style={styles.rowHint}>{t('还没有自定义词库，可在下方新建或导入一个词库后再按词库抽查。')}</Text>
              ) : null}
            </View>
          ) : null}

          {settings.scopeMode === 'words' ? (
            <View style={{ marginTop: 10 }}>
              <View style={styles.statusRow}>
                <Text style={styles.rowLabel}>{t('已选 {n} 个单词', { n: selectedValidCount })}</Text>
                <Text style={styles.rowHintNoMargin}>{t('筛选出 {n} 个', { n: pickFilteredWords.length })}</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                <Pressable onPress={() => setPickFilterLib('all')} style={[styles.filterChip, pickFilterLib === 'all' && styles.filterChipOn]}>
                  <Text style={[styles.filterChipText, pickFilterLib === 'all' && styles.filterChipTextOn]}>{t('全部库')}</Text>
                </Pressable>
                {libs.map((lib) => {
                  const on = pickFilterLib === lib.id;
                  return (
                    <Pressable key={lib.id} onPress={() => setPickFilterLib(lib.id)} style={[styles.filterChip, on && styles.filterChipOn]}>
                      <Text style={[styles.filterChipText, on && styles.filterChipTextOn]} numberOfLines={1}>{lib.name}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <TextInput
                value={pickSearch}
                onChangeText={setPickSearch}
                placeholder={t("搜索单词或中文意思（缩小后再点全选很方便）")}
                placeholderTextColor={c.faint}
                style={styles.input}
              />
              <View style={styles.btnRow}>
                <SmallButton label={t("全选当前筛选")} onPress={() => selectFilteredWords(true)} />
                <SmallButton label={t("取消当前筛选")} onPress={() => selectFilteredWords(false)} />
                <SmallButton label={t("清空已选")} onPress={() => onChangeSettings({ scopeWordIdxs: [] })} tone="plain" />
              </View>

              <ScrollView style={styles.pickList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {pickFilteredWords.slice(0, 300).map((w) => {
                  const on = selectedIdxSet.has(w.idx);
                  return (
                    <Pressable key={w.idx} onPress={() => toggleScopeWord(w.idx)} style={styles.pickRow}>
                      <Text style={styles.checkbox}>{on ? '☑' : '☐'}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.pickWord}>
                          {w.clean} <Text style={styles.pickLibTag}>{w.unit}</Text>
                        </Text>
                        <Text style={styles.pickMean} numberOfLines={1}>{w.meaning}</Text>
                      </View>
                    </Pressable>
                  );
                })}
                {pickFilteredWords.length === 0 ? <Text style={styles.emptyText}>{t('没有匹配的单词')}</Text> : null}
              </ScrollView>
              {pickFilteredWords.length > 300 ? (
                <Text style={styles.rowHint}>{t('匹配较多，仅显示前 300 个；用上方搜索框或按词库筛选可快速定位。')}</Text>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* ==================== 手动添加单词 ==================== */}
        <Text style={styles.sectionTitle}>{t('自定义单词和意思')}</Text>
        <View style={styles.card}>
          <Text style={styles.rowLabel}>{t('添加到哪个词库？')}</Text>
          <View style={styles.chipWrap}>
            {libs.map((lib) => {
              const on = effectiveAddTarget === lib.id;
              return (
                <Pressable key={lib.id} onPress={() => setAddTarget(lib.id)} style={[styles.filterChip, on && styles.filterChipOn]}>
                  <Text style={[styles.filterChipText, on && styles.filterChipTextOn]}>{lib.name}</Text>
                </Pressable>
              );
            })}
            <Pressable onPress={() => setAddTarget('new')} style={[styles.filterChip, effectiveAddTarget === 'new' && styles.filterChipOn]}>
              <Text style={[styles.filterChipText, effectiveAddTarget === 'new' && styles.filterChipTextOn]}>{t('＋ 新词库')}</Text>
            </Pressable>
          </View>
          {effectiveAddTarget === 'new' ? (
            <TextInput
              value={addNewLibName}
              onChangeText={setAddNewLibName}
              placeholder={t("新词库名称（如：考研核心词，留空自动命名）")}
              placeholderTextColor={c.faint}
              maxLength={40}
              style={styles.input}
            />
          ) : null}
          <TextInput
            value={manualWord}
            onChangeText={setManualWord}
            placeholder={t("单词或短语（英文，如 serendipity / give up）")}
            placeholderTextColor={c.faint}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={80}
            style={styles.input}
          />
          <TextInput
            value={manualMeaning}
            onChangeText={setManualMeaning}
            placeholder={t("中文意思（如 n. 意外发现美好事物的运气）")}
            placeholderTextColor={c.faint}
            maxLength={500}
            style={[styles.input, { marginBottom: 10 }]}
          />
          <View style={styles.btnRow}>
            <PrimaryButton label={t("添加单词")} onPress={handleManualAdd} />
          </View>
          <Text style={styles.rowHint}>
            {t('提示：所有单词均来自你的自定义词库，点“一键发音”使用系统 TTS 朗读；如果同库内单词重复添加，会直接更新它的意思。学习进度、生词本、艾宾浩斯复习全部支持。')}
          </Text>
        </View>

        {/* ==================== 我的词库列表 ==================== */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { marginTop: 12, marginBottom: 8 }]}>{t('我的词库')}</Text>
          <View style={styles.rowBtnsCompact}>
            <SmallButton label={t("批量导入词库")} onPress={() => openImport()} />
          </View>
        </View>
        <View style={styles.card}>
          {libs.length === 0 ? (
            <Text style={styles.rowHint}>
              {t('本软件不内置任何词库。点击下方“新建词库”手动添加，或点右上角“批量导入词库”导入你自己的单词文件。')}
            </Text>
          ) : null}
          {libs.map((lib) => (
            <View key={lib.id} style={[styles.libListRow, styles.libListBorder]}>
              <View style={{ flex: 1, paddingRight: 6 }}>
                <Text style={styles.libTitle}>{lib.name}</Text>
                <Text style={styles.rowHintNoMargin}>{t('{n} 词 · 自定义', { n: countLibWords(lib.id) })}</Text>
              </View>
              <View style={styles.rowBtnsCompact}>
                <SmallButton label={t("词条/加词")} onPress={() => openDetail(lib.id)} />
                <SmallButton label={t("导入")} onPress={() => openImport(lib.id)} tone="plain" />
                <SmallButton label={t("删除")} tone="danger" onPress={() => confirmDeleteLib(lib)} />
              </View>
            </View>
          ))}

          <View style={styles.divider} />
          <View style={styles.newLibRow}>
            <TextInput
              value={newLibName}
              onChangeText={setNewLibName}
              placeholder={t("输入新词库名称（如：四级高频词）")}
              placeholderTextColor={c.faint}
              maxLength={40}
              style={[styles.input, styles.flex1, { marginBottom: 0, marginRight: 8 }]}
            />
            <PrimaryButton label={t("新建词库")} onPress={handleCreateLib} />
          </View>
          <Text style={styles.rowHint}>
            {t('支持导出分享（在“词条/加词”弹窗右上角点“导出”，可发给微信好友或保存到文件再导入）。导入支持 .txt / .csv / .json 文件及直接粘贴文本。')}
          </Text>
          <Text style={[styles.rowHint, { color: c.amber }]}>
            {t('版权提示：请仅导入你拥有版权或已获授权的词库内容；用户自行导入内容产生的侵权责任由用户自行承担（详见设置页免责声明）。')}
          </Text>
        </View>
      </ScrollView>

      {/* ==================== 词条管理弹窗 ==================== */}
      <Modal visible={detailLibId !== null} animationType="slide" onRequestClose={() => setDetailLibId(null)}>
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitle} numberOfLines={1}>{detailLibName}</Text>
              <Text style={styles.rowHintNoMargin}>
                {t('共 {n} 词{readOnly}', { n: detailLibId ? countLibWords(detailLibId) : 0, readOnly: '' })}
              </Text>
            </View>
            {detailLib ? (
              <>
                <SmallButton label={t("导出分享")} onPress={() => handleExportLib(detailLib.name, getCustomWords(detailLib.id))} />
                <View style={{ width: 8 }} />
              </>
            ) : null}
            <SmallButton label={t("关闭")} onPress={() => setDetailLibId(null)} tone="plain" />
          </View>

          {detailLib ? (
            <View style={styles.modalFormCard}>
              {renaming ? (
                <View style={styles.renameRow}>
                  <TextInput
                    value={renameText}
                    onChangeText={setRenameText}
                    placeholder={t("新的词库名称")}
                    placeholderTextColor={c.faint}
                    maxLength={40}
                    style={[styles.input, styles.flex1, { marginBottom: 0, marginRight: 8 }]}
                  />
                  <SmallButton
                    label={t("确认")}
                    onPress={() => {
                      renameCustomLibrary(detailLib.id, renameText);
                      setRenaming(false);
                      bump();
                    }}
                  />
                  <View style={{ width: 6 }} />
                  <SmallButton label={t("取消")} tone="plain" onPress={() => setRenaming(false)} />
                </View>
              ) : (
                <View style={styles.renameRow}>
                  <Text style={styles.rowHintNoMargin}>{t('同库重复添加同名词会更新意思')}</Text>
                  <SmallButton label={t("重命名此库")} tone="plain" onPress={() => { setRenameText(detailLib.name); setRenaming(true); }} />
                </View>
              )}
              <View style={styles.divider} />
              <TextInput
                value={detailWord}
                onChangeText={setDetailWord}
                placeholder={editingIdx !== null ? t('修改单词') : t('输入单词（新增词条）')}
                placeholderTextColor={c.faint}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={80}
                style={styles.input}
              />
              <TextInput
                value={detailMeaning}
                onChangeText={setDetailMeaning}
                placeholder={t("输入中文意思")}
                placeholderTextColor={c.faint}
                maxLength={500}
                style={[styles.input, { marginBottom: 8 }]}
              />
              <View style={styles.btnRow}>
                <PrimaryButton label={editingIdx !== null ? t('保存修改') : t('添加到此词库')} onPress={handleDetailSave} />
                {editingIdx !== null ? (
                  <SmallButton
                    label={t("取消编辑")}
                    tone="plain"
                    onPress={() => {
                      setEditingIdx(null);
                      setDetailWord('');
                      setDetailMeaning('');
                    }}
                  />
                ) : null}
              </View>
            </View>
          ) : null}

          <TextInput
            value={detailSearch}
            onChangeText={setDetailSearch}
            placeholder={t("在此词库内搜索单词或意思…")}
            placeholderTextColor={c.faint}
            style={[styles.input, { marginHorizontal: 14 }]}
          />

          <Text style={styles.listHint}>{t('共显示 {n} 个词条{tail}', { n: detailWords.length, tail: t('，点词条可朗读发音') })}</Text>
          <ScrollView style={styles.flex} contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            {detailWords.map((w) => (
              <View key={w.idx} style={styles.wordRowCard}>
                <Pressable onPress={() => speakQuick(w)} style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.pickWord}>
                    {w.clean}
                  </Text>
                  <Text style={styles.wordRowMean}>{w.meaning}</Text>
                </Pressable>
                {detailLib ? (
                  <View style={styles.wordOps}>
                    <SmallButton
                      label={t("改")}
                      tone="plain"
                      onPress={() => {
                        setEditingIdx(w.idx);
                        setDetailWord(w.clean);
                        setDetailMeaning(w.meaning);
                      }}
                    />
                    <SmallButton
                      label={t("删")}
                      tone="danger"
                      onPress={() => {
                        deleteCustomWord(w.idx);
                        if (editingIdx === w.idx) {
                          setEditingIdx(null);
                          setDetailWord('');
                          setDetailMeaning('');
                        }
                        bump();
                      }}
                    />
                  </View>
                ) : null}
              </View>
            ))}
            {detailWords.length === 0 ? (
              <View style={{ alignItems: 'center', paddingTop: 40 }}>
                <Text style={styles.emptyText}>{t('词库为空（或没有匹配结果）')}</Text>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </Modal>

      {/* ==================== 批量导入弹窗 ==================== */}
      <Modal visible={importOpen} animationType="slide" onRequestClose={() => !busy && setImportOpen(false)}>
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitle}>{t('导入词库')}</Text>
              <Text style={styles.rowHintNoMargin}>{t('支持 .txt / .csv / .json 文件，或直接粘贴文本')}</Text>
            </View>
            <SmallButton label={t("关闭")} tone="plain" onPress={() => setImportOpen(false)} />
          </View>

          <ScrollView style={styles.flex} contentContainerStyle={{ padding: 14, paddingBottom: 50 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.sectionTitle}>{t('1. 导入到哪个词库')}</Text>
            <View style={styles.chipWrap}>
              {libs.map((lib) => {
                const on = importTarget === lib.id;
                return (
                  <Pressable key={lib.id} onPress={() => setImportTarget(lib.id)} style={[styles.filterChip, on && styles.filterChipOn]}>
                    <Text style={[styles.filterChipText, on && styles.filterChipTextOn]}>{lib.name}</Text>
                  </Pressable>
                );
              })}
              <Pressable onPress={() => setImportTarget('new')} style={[styles.filterChip, importTarget === 'new' && styles.filterChipOn]}>
                <Text style={[styles.filterChipText, importTarget === 'new' && styles.filterChipTextOn]}>{t('＋ 新建词库')}</Text>
              </Pressable>
            </View>
            {importTarget === 'new' ? (
              <TextInput
                value={importNewLibName}
                onChangeText={setImportNewLibName}
                placeholder={t("新词库名称（选文件后会自动带入文件名，可修改）")}
                placeholderTextColor={c.faint}
                maxLength={40}
                style={[styles.input, { marginTop: 10 }]}
              />
            ) : null}

            <Text style={styles.sectionTitle}>{t('2. 选择导入方式')}</Text>
            <PrimaryButton label={busy ? t('正在读取文件…') : t('从手机选择文件（.txt / .csv / .json）')} onPress={pickImportFile} disabled={busy} />

            <View style={styles.divider} />
            <Text style={styles.rowLabel}>{t('或者直接粘贴文本：')}</Text>
            <TextInput
              value={pasteText}
              onChangeText={setPasteText}
              multiline
              textAlignVertical="top"
              placeholder={t('每行一个词，例如：\napple,苹果\nbanana 香蕉\ngive up 放弃\n也可以粘贴 JSON：[{"word":"cat","meaning":"猫"}]')}
              placeholderTextColor={c.faint}
              style={[styles.input, { height: 120, marginTop: 8 }]}
            />
            <View style={styles.btnRow}>
              <PrimaryButton label={t("解析粘贴文本")} onPress={parsePasted} />
            </View>

            <View style={styles.formatHintBox}>
              <Text style={styles.formatHintText}>
{t('支持的格式：\n· 逗号分隔：apple,苹果 / give up,放弃\n· 空格分隔：apple 苹果 / junk food 垃圾食品\n· Tab（制表符）分隔、| 分隔、带双引号 CSV\n· JSON 数组 [{"word":"apple","meaning":"苹果"}] 或字典 {"apple":"苹果"}\n· 自动跳过空行、# 注释行和“单词,释义”表头行\n注意：Excel 请先“另存为 CSV（UTF-8）”或复制单元格后直接粘贴到这里（粘贴会自动按 Tab 分列）。文本文件编码请用 UTF-8。')}
              </Text>
            </View>

            {preview ? (
              <View style={styles.previewCard}>
                <Text style={styles.previewTitle}>
                  {t('解析结果（来源：{src}）', { src: preview.sourceLabel })}
                </Text>
                <Text style={styles.previewCount}>
                  {t('有效词条 {n} 个{skip}', { n: preview.items.length, skip: preview.skipped > 0 ? t(' · 跳过无效行 {n} 行', { n: preview.skipped }) : '' })}
                </Text>
                {preview.items.slice(0, 5).map((it, i) => (
                  <Text key={i} style={styles.previewLine} numberOfLines={1}>{it.word} — {it.meaning}</Text>
                ))}
                {preview.items.length > 5 ? <Text style={styles.rowHintNoMargin}>{t('…其余 {n} 个省略预览', { n: preview.items.length - 5 })}</Text> : null}
                {preview.items.length === 0 ? (
                  <Text style={styles.warnInlineText}>{t('没解析出词条，请检查分隔符（建议每行写成“单词,意思”）。')}</Text>
                ) : null}
                <View style={styles.btnRow}>
                  <PrimaryButton
                    label={t('确认导入 {n} 词', { n: preview.items.length })}
                    onPress={confirmImport}
                    disabled={preview.items.length === 0}
                  />
                </View>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

// ---------- 样式小组件（跟随主题） ----------

function SmallButton({
  label,
  onPress,
  tone = 'normal',
}: {
  label: string;
  onPress: () => void;
  tone?: 'normal' | 'plain' | 'danger';
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.smallBtn,
        tone === 'plain' && styles.smallBtnPlain,
        tone === 'danger' && styles.smallBtnDanger,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.smallBtnText, tone === 'plain' && styles.smallBtnTextPlain, tone === 'danger' && styles.smallBtnTextDanger]}>
        {label}
      </Text>
    </Pressable>
  );
}

function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.primaryBtn, disabled && styles.disabledBtn, pressed && styles.pressed]}
    >
      <Text style={styles.primaryBtnText}>{label}</Text>
    </Pressable>
  );
}

const createStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    flex1: { flex: 1 },
    content: { padding: 16, paddingBottom: 44 },
    pageTitle: { fontSize: 22, fontWeight: '800', color: c.brandText, marginBottom: 6 },
    sectionTitle: { fontSize: 13, fontWeight: '700', color: c.sub, marginTop: 12, marginBottom: 8, marginLeft: 2, letterSpacing: 0.5 },
    sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 2 },
    rowBtnsCompact: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
    card: {
      backgroundColor: c.card,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
      padding: 14,
    },
    segment: { flexDirection: 'row', backgroundColor: c.segTrack, borderRadius: radius.pill, padding: 3 },
    segBtn: { paddingHorizontal: 8, paddingVertical: 8, borderRadius: radius.pill, alignItems: 'center' },
    segOn: { backgroundColor: c.brand },
    segText: { fontSize: 13, color: c.sub, fontWeight: '700' },
    segTextOn: { color: c.onBrand },
    scopeSummaryBox: {
      marginTop: 12,
      backgroundColor: c.cardSoft,
      borderRadius: radius.sm,
      padding: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.brandSoftBorder,
    },
    scopeSummaryText: { fontSize: 14, fontWeight: '700', color: c.brandText },
    warnInlineText: { fontSize: 12, color: c.amber, marginTop: 6, lineHeight: 18, fontWeight: '600' },
    rowLabel: { fontSize: 15, color: c.ink, fontWeight: '700' },
    rowHint: { fontSize: 12, color: c.faint, marginTop: 8, lineHeight: 18 },
    rowHintNoMargin: { fontSize: 11, color: c.faint, marginTop: 2, lineHeight: 16 },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginVertical: 12 },
    statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    pressed: { opacity: 0.72 },

    // 库勾选
    libCheckRow: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
    checkHit: { flexDirection: 'row', alignItems: 'center' },
    checkbox: { fontSize: 22, color: c.brandText, marginRight: 10, lineHeight: 26 },
    libCheckName: { fontSize: 15, fontWeight: '700', color: c.ink },

    // 指定单词挑选器
    chipScroll: { marginTop: 8, marginBottom: 4 },
    filterChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: c.segTrack,
      marginRight: 6,
      marginBottom: 6,
    },
    filterChipOn: { backgroundColor: c.brand },
    filterChipText: { fontSize: 12, fontWeight: '700', color: c.sub },
    filterChipTextOn: { color: c.onBrand },
    chipWrap: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
    input: {
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: radius.sm,
      backgroundColor: c.cardSoft,
      color: c.ink,
      paddingHorizontal: 11,
      paddingVertical: 9,
      fontSize: 14,
      marginTop: 8,
    },
    btnRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 8, marginHorizontal: -3 },
    pickList: {
      maxHeight: 280,
      marginTop: 8,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
      borderRadius: radius.sm,
      backgroundColor: c.cardSoft,
    },
    pickRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.line,
    },
    pickWord: { fontSize: 15, fontWeight: '800', color: c.ink },
    pickLibTag: { fontSize: 10, fontWeight: '500', color: c.faint },
    pickMean: { fontSize: 12, color: c.sub, marginTop: 2 },
    emptyText: { fontSize: 13, color: c.faint, textAlign: 'center', paddingVertical: 16 },

    // 词库列表
    libListRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, flexWrap: 'wrap' },
    libListBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
    libTitle: { fontSize: 15, fontWeight: '800', color: c.ink },
    newLibRow: { flexDirection: 'row', alignItems: 'center' },

    // 通用按钮
    smallBtn: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.sm,
      backgroundColor: c.brandSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.brandSoftBorder,
      marginVertical: 2,
      marginRight: 4,
    },
    smallBtnPlain: { backgroundColor: c.cardSoft, borderColor: c.line },
    smallBtnDanger: { backgroundColor: c.redSoft, borderColor: c.redLine },
    smallBtnText: { fontSize: 12, fontWeight: '700', color: c.brandText },
    smallBtnTextPlain: { color: c.sub },
    smallBtnTextDanger: { color: c.red },
    primaryBtn: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: radius.md,
      backgroundColor: c.brand,
      alignItems: 'center',
      justifyContent: 'center',
      marginHorizontal: 3,
    },
    primaryBtnText: { fontSize: 14, fontWeight: '800', color: c.onBrand },
    disabledBtn: { opacity: 0.45 },

    // 弹窗
    modalRoot: { flex: 1, backgroundColor: c.bg },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingTop: 16,
      paddingBottom: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.line,
      backgroundColor: c.card,
    },
    modalTitle: { fontSize: 18, fontWeight: '800', color: c.ink },
    modalFormCard: {
      backgroundColor: c.card,
      margin: 14,
      marginBottom: 4,
      padding: 12,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
    },
    renameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    wordRowCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.card,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
      padding: 12,
      marginBottom: 8,
    },
    wordRowMean: { fontSize: 13, color: c.sub, marginTop: 3, lineHeight: 19 },
    wordOps: { flexDirection: 'row' },
    speakerHint: { fontSize: 13, color: c.faint },
    listHint: { fontSize: 11, color: c.faint, paddingHorizontal: 16, paddingBottom: 6 },

    // 导入预览
    formatHintBox: {
      marginTop: 14,
      padding: 12,
      borderRadius: radius.md,
      backgroundColor: c.cardSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
    },
    formatHintText: { fontSize: 12, color: c.sub, lineHeight: 20 },
    previewCard: {
      marginTop: 14,
      padding: 12,
      borderRadius: radius.md,
      backgroundColor: c.brandSoft,
      borderWidth: 1,
      borderColor: c.brandSoftBorder,
    },
    previewTitle: { fontSize: 13, fontWeight: '700', color: c.ink },
    previewCount: { fontSize: 15, fontWeight: '800', color: c.brandText, marginTop: 4, marginBottom: 6 },
    previewLine: { fontSize: 13, color: c.ink, lineHeight: 22 },
  });

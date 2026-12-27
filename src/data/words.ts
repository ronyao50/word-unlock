/** 词库加载：解析打包进来的 words.json，做字段归一化与容错，不联网。 */
import rawData from './words.json';
import type { RawWord, Word } from '../types';

function normalizeExample(r: RawWord): string | undefined {
  if (typeof r.example === 'string' && r.example.trim()) return r.example.trim();
  if (Array.isArray(r.examples) && r.examples.length) {
    const first = r.examples.find((s) => typeof s === 'string' && s.trim());
    if (first) return first.trim();
  }
  if (typeof r.sentence === 'string' && r.sentence.trim()) return r.sentence.trim();
  return undefined;
}

function normalize(r: RawWord, index: number): Word | null {
  if (!r || typeof r !== 'object') return null;
  const clean = String(r.clean ?? r.word ?? '').replace(/^\*+\s*/, '').trim();
  if (!clean) return null;
  const idx = typeof r.idx === 'number' && Number.isFinite(r.idx) ? r.idx : index + 1;
  const word = String(r.word ?? clean).trim();
  return {
    idx,
    unit: String(r.unit ?? '未分组'),
    section: String(r.section ?? ''),
    word,
    clean,
    ipa: String(r.ipa ?? '').trim(),
    pos: String(r.pos ?? '').trim(),
    meaning: String(r.meaning ?? '').trim(),
    ref: r.ref !== undefined && r.ref !== null ? String(r.ref) : '',
    pdfPage: typeof r.pdf_page === 'number' ? r.pdf_page : undefined,
    bookPage: typeof r.book_page === 'number' ? r.book_page : undefined,
    isStar: word.trim().startsWith('*'),
    example: normalizeExample(r),
  };
}

function buildWords(): Word[] {
  try {
    const list = rawData as unknown as RawWord[];
    if (!Array.isArray(list)) return [];
    const out: Word[] = [];
    const used = new Set<number>();
    list.forEach((r, i) => {
      const w = normalize(r, i);
      if (!w) return;
      // 容错：idx 冲突时顺延，保证主键可用
      while (used.has(w.idx)) w.idx += 1;
      used.add(w.idx);
      out.push(w);
    });
    out.sort((a, b) => a.idx - b.idx);
    return out;
  } catch (e) {
    // JSON 解析失败 / 结构异常时返回空数组，界面显示“词库为空”
    console.warn('[words] 词库加载失败', e);
    return [];
  }
}

export const WORDS: Word[] = buildWords();

export const WORD_BY_IDX: ReadonlyMap<number, Word> = new Map(WORDS.map((w) => [w.idx, w]));

export const UNITS: string[] = [...new Set(WORDS.map((w) => w.unit))];

export function getWord(idx: number): Word | undefined {
  return WORD_BY_IDX.get(idx);
}

export const HAS_EXAMPLES: boolean = WORDS.some((w) => !!w.example);

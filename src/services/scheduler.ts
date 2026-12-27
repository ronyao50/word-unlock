import { translateText } from '../i18n';
/**
 * 艾宾浩斯离线调度（纯函数，便于单测与复用）
 *
 * 阶段与间隔：
 *   stage 0 = 新词 / 已遗忘（未掌握）
 *   第 1 次“认识” -> stage 1 -> 1 天后复习
 *   第 2 次“认识” -> stage 2 -> 2 天后
 *   第 3 次“认识” -> stage 3 -> 4 天后
 *   第 4 次“认识” -> stage 4 -> 7 天后
 *   第 5 次“认识” -> stage 5 -> 15 天后
 *   第 6 次及以上 -> stage 6 -> 30 天后（封顶，继续“认识”维持 30 天）
 * “不认识”：stage 重置为 0，10 分钟后重新出现（近期重学），并标记 struggling 进入生词本。
 */
import type { Progress } from '../types';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const RELEARN_DELAY_MS = 10 * 60 * 1000;
export const REVIEW_INTERVALS_DAYS = [1, 2, 4, 7, 15, 30] as const;
export const MAX_STAGE = REVIEW_INTERVALS_DAYS.length;

export function initialProgress(idx: number): Progress {
  return {
    idx,
    stage: 0,
    dueAt: null,
    seen: false,
    lapses: 0,
    favorite: false,
    struggling: false,
    knownCount: 0,
    unknownCount: 0,
    lastReviewedAt: null,
  };
}

/** 指定阶段（即将或已经达到的 stage 1..MAX_STAGE）对应的间隔天数 */
export function intervalDaysForStage(stage: number): number {
  const s = Math.max(1, Math.min(MAX_STAGE, stage));
  return REVIEW_INTERVALS_DAYS[s - 1];
}

/** 点“认识”：推进一个阶段，按新阶段间隔安排下次复习 */
export function applyKnown(p: Progress, now: number): Progress {
  const newStage = Math.min(p.stage + 1, MAX_STAGE);
  const days = intervalDaysForStage(newStage);
  return {
    ...p,
    stage: newStage,
    dueAt: now + days * DAY_MS,
    seen: true,
    struggling: false,
    knownCount: p.knownCount + 1,
    lastReviewedAt: now,
  };
}

/** 点“不认识”：重置阶段，10 分钟后重学，并记入生词本 */
export function applyUnknown(p: Progress, now: number): Progress {
  return {
    ...p,
    stage: 0,
    dueAt: now + RELEARN_DELAY_MS,
    seen: true,
    lapses: p.lapses + 1,
    struggling: true,
    unknownCount: p.unknownCount + 1,
    lastReviewedAt: now,
  };
}

/** 是否到期（已学过的词，dueAt 已到或已过） */
export function isDue(p: Progress, now: number): boolean {
  return p.seen && p.dueAt !== null && p.dueAt <= now;
}

/** 是否新词（从未作答） */
export function isNew(p: Progress): boolean {
  return !p.seen;
}

/** 卡片上的阶段标签 */
export function stageLabel(p: Progress): string {
  if (!p.seen) return translateText('新词');
  if (p.stage === 0) return translateText('待重学');
  return translateText('复习 · 第 {n} 阶', { n: p.stage });
}

/** 下次复习的文字说明（用于卡片底部提示） */
export function nextReviewText(p: Progress, now: number): string {
  if (p.dueAt === null) return translateText('尚未安排复习');
  const diff = p.dueAt - now;
  if (diff <= 0) return translateText('已到期，可立即复习');
  const mins = Math.round(diff / 60000);
  if (mins < 60) return translateText('约 {n} 分钟后复习', { n: mins });
  const hours = Math.round(mins / 60);
  if (hours < 24) return translateText('约 {n} 小时后复习', { n: hours });
  const days = Math.round(hours / 24);
  return translateText('约 {n} 天后复习', { n: days });
}

/** 下一次“认识”会安排的间隔（用于按钮副标题） */
export function nextKnownIntervalDays(p: Progress): number {
  return intervalDaysForStage(Math.min(p.stage + 1, MAX_STAGE));
}

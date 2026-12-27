/**
 * 发音服务：本地音频优先（expo-av 播放打包进来的 mp3），失败/缺失自动回退 expo-speech。
 * 全程离线，不发起任何网络请求。
 */
import { Audio } from 'expo-av';
import * as Speech from 'expo-speech';
import { AUDIO_MODULES } from '../data/audioMap.generated';
import type { Accent } from '../types';
import { translateText } from '../i18n';

export type PlayVia = 'local' | 'tts';

export interface PlayState {
  phase: 'idle' | 'playing' | 'error';
  via?: PlayVia;
  message?: string;
}

export interface SpeakInput {
  idx: number;
  clean: string;
}

export interface SpeakOptions {
  accent: Accent;
  rate: number;
  onState?: (state: PlayState) => void;
}

let currentSound: Audio.Sound | null = null;
let audioModeReady = false;
let requestSeq = 0;

export function clampRate(rate: number): number {
  const r = Number.isFinite(rate) ? rate : 1;
  return Math.min(1.4, Math.max(0.5, r));
}

/** 查找本地音频资源模块：优先所选口音，缺失则用另一口音兜底 */
export function getLocalAudioModule(idx: number, accent: Accent): number | undefined {
  const primary = AUDIO_MODULES[accent]?.[idx];
  if (primary !== undefined) return primary;
  const other: Accent = accent === 'gb' ? 'us' : 'gb';
  return AUDIO_MODULES[other]?.[idx];
}

export function hasLocalAudio(idx: number, accent: Accent): boolean {
  return getLocalAudioModule(idx, accent) !== undefined;
}

export function getLocalAudioStats(): { gb: number; us: number } {
  return {
    gb: Object.keys(AUDIO_MODULES.gb ?? {}).length,
    us: Object.keys(AUDIO_MODULES.us ?? {}).length,
  };
}

async function unloadSound(): Promise<void> {
  const s = currentSound;
  currentSound = null;
  if (!s) return;
  try {
    s.setOnPlaybackStatusUpdate(null);
  } catch {
    /* ignore */
  }
  try {
    await s.stopAsync();
  } catch {
    /* ignore */
  }
  try {
    await s.unloadAsync();
  } catch {
    /* ignore */
  }
}

/** 停止当前发音（切换单词/离开页面时调用） */
export async function stopSpeaking(): Promise<void> {
  requestSeq += 1;
  await unloadSound();
  try {
    await Speech.stop();
  } catch {
    /* ignore */
  }
}

function speakWithTts(word: SpeakInput, opts: SpeakOptions, seq: number): PlayVia | null {
  try {
    Speech.speak(word.clean, {
      language: opts.accent === 'gb' ? 'en-GB' : 'en-US',
      rate: clampRate(opts.rate),
      onStart: () => {
        if (seq !== requestSeq) return;
        opts.onState?.({ phase: 'playing', via: 'tts', message: translateText('使用系统 TTS 发音') });
      },
      onDone: () => {
        if (seq !== requestSeq) return;
        opts.onState?.({ phase: 'idle', via: 'tts' });
      },
      onStopped: () => {
        if (seq !== requestSeq) return;
        opts.onState?.({ phase: 'idle', via: 'tts' });
      },
      onError: () => {
        if (seq !== requestSeq) return;
        opts.onState?.({ phase: 'error', message: translateText('发音失败，请检查系统 TTS 引擎是否可用') });
      },
    });
    opts.onState?.({ phase: 'playing', via: 'tts', message: translateText('使用系统 TTS 发音') });
    return 'tts';
  } catch (e) {
    console.warn('[speech] TTS 调用失败', e);
    opts.onState?.({ phase: 'error', message: translateText('发音失败，请检查系统 TTS 引擎是否可用') });
    return null;
  }
}

/**
 * 播放单词读音。
 * 返回实际使用的通道：'local' | 'tts' | null（失败/被取消）。
 */
export async function speakWord(word: SpeakInput, opts: SpeakOptions): Promise<PlayVia | null> {
  const seq = ++requestSeq;
  await unloadSound();
  try {
    await Speech.stop();
  } catch {
    /* ignore */
  }

  // 1) 本地音频
  const mod = getLocalAudioModule(word.idx, opts.accent);
  if (mod !== undefined) {
    try {
      if (!audioModeReady) {
        audioModeReady = true;
        try {
          await Audio.setAudioModeAsync({
            playsInSilentModeIOS: true,
            staysActiveInBackground: false,
            shouldDuckAndroid: false,
          });
        } catch {
          /* ignore */
        }
      }
      const { sound } = await Audio.Sound.createAsync(mod, {
        shouldPlay: true,
        volume: 1,
        rate: clampRate(opts.rate),
        shouldCorrectPitch: true,
      });
      if (seq !== requestSeq) {
        // 播放期间用户又点了别的词，丢弃这次
        sound.unloadAsync().catch(() => undefined);
        return null;
      }
      currentSound = sound;
      opts.onState?.({ phase: 'playing', via: 'local', message: translateText('正在播放本地音频') });
      sound.setOnPlaybackStatusUpdate((status) => {
        if (seq !== requestSeq) return;
        if (!status.isLoaded) {
          // 播放出错：回退 TTS
          if (status.error) {
            console.warn('[speech] 本地音频播放异常，回退 TTS', status.error);
            if (currentSound === sound) currentSound = null;
            sound.unloadAsync().catch(() => undefined);
            speakWithTts(word, opts, seq);
          }
          return;
        }
        if (status.didJustFinish) {
          opts.onState?.({ phase: 'idle', via: 'local' });
          if (currentSound === sound) {
            currentSound = null;
            sound.unloadAsync().catch(() => undefined);
          }
        }
      });
      return 'local';
    } catch (e) {
      // 加载失败（资源损坏/系统异常）：回退 TTS
      console.warn('[speech] 本地音频加载失败，回退 TTS', e);
    }
  }

  // 2) TTS 回退
  return speakWithTts(word, opts, seq);
}

/** 释放资源（App 卸载/页面销毁时调用） */
export async function releaseSpeech(): Promise<void> {
  await stopSpeaking();
}

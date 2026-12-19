import { create } from 'zustand';
import type { Language } from './i18n';

export type PresetId = 'dhund' | 'dhuan' | 'raat' | 'barish' | 'off';
export type DebugViewMode = 'off' | 'contours' | 'darkness' | 'edges';
export type CvResolution = '240x135' | '320x180' | '480x270';
export type YoloInputSize = 320 | 416 | 640;

export interface FilterSettings {
  preset: PresetId;
  autoMode: boolean;
  dehazeStrength: number; // 0..0.95
  claheLocal: number; // 0..1
  haloRefine: number; // 0..1
  contrast: number; // 0.5..2.0
  brightness: number; // -0.5..0.5
  gamma: number; // 0.5..2.0
  saturation: number; // 0..2.0
  sharpen: number; // 0..1.5
  fogLampTint: number; // 0..1
  nightSmokeBoost: number; // 0..1
}

export interface PotholeSettings {
  enabled: boolean;
  sensitivity: number; // 0..1 (higher = lower score threshold)
  horizonHeight: number; // 0.35..0.72 (normalized from top)
  roadWidth: number; // 0.55..1.0
  cvResolution: CvResolution;
  rejectManholes: boolean;
  debugView: DebugViewMode;
  confirmN: number; // e.g. 3
  confirmM: number; // e.g. 5
}

export interface AISettings {
  enabled: boolean;
  inputSize: YoloInputSize;
  confidenceThreshold: number; // 0.15..0.85
  collisionWarning: boolean;
  classNames: string[];
}

export interface AlertSettings {
  muted: boolean;
  volume: number; // 0..1
  beepEnabled: boolean;
  speechEnabled: boolean;
  vibrateEnabled: boolean;
  cooldownMs: number; // 500..5000
  hazeWarningEnabled: boolean;
}

export interface PersistedSettings {
  version: number;
  language: Language;
  disclaimerAccepted: boolean;
  filters: FilterSettings;
  pothole: PotholeSettings;
  ai: AISettings;
  alerts: AlertSettings;
}

export const COCO_CLASSES: string[] = [
  'person', 'bicycle', 'car', 'motorcycle', 'airplane', 'bus', 'train', 'truck', 'boat',
  'traffic light', 'fire hydrant', 'stop sign', 'parking meter', 'bench', 'bird', 'cat',
  'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe', 'backpack',
  'umbrella', 'handbag', 'tie', 'suitcase', 'frisbee', 'skis', 'snowboard', 'sports ball',
  'kite', 'baseball bat', 'baseball glove', 'skateboard', 'surfboard', 'tennis racket',
  'bottle', 'wine glass', 'cup', 'fork', 'knife', 'spoon', 'bowl', 'banana', 'apple',
  'sandwich', 'orange', 'broccoli', 'carrot', 'hot dog', 'pizza', 'donut', 'cake', 'chair',
  'couch', 'potted plant', 'bed', 'dining table', 'toilet', 'tv', 'laptop', 'mouse', 'remote',
  'keyboard', 'cell phone', 'microwave', 'oven', 'toaster', 'sink', 'refrigerator', 'book',
  'clock', 'vase', 'scissors', 'teddy bear', 'hair drier', 'toothbrush',
];

export const FILTER_PRESETS: Record<PresetId, Omit<FilterSettings, 'preset' | 'autoMode'>> = {
  dhund: {
    dehazeStrength: 0.78,
    claheLocal: 0.45,
    haloRefine: 0.65,
    contrast: 1.24,
    brightness: 0.02,
    gamma: 0.94,
    saturation: 1.12,
    sharpen: 0.52,
    fogLampTint: 0.28,
    nightSmokeBoost: 0.14,
  },
  dhuan: {
    dehazeStrength: 0.86,
    claheLocal: 0.58,
    haloRefine: 0.75,
    contrast: 1.32,
    brightness: 0.04,
    gamma: 0.92,
    saturation: 0.95,
    sharpen: 0.62,
    fogLampTint: 0.18,
    nightSmokeBoost: 0.36,
  },
  raat: {
    dehazeStrength: 0.25,
    claheLocal: 0.48,
    haloRefine: 0.45,
    contrast: 1.15,
    brightness: 0.08,
    gamma: 0.78,
    saturation: 0.92,
    sharpen: 0.38,
    fogLampTint: 0.14,
    nightSmokeBoost: 0.68,
  },
  barish: {
    dehazeStrength: 0.56,
    claheLocal: 0.4,
    haloRefine: 0.6,
    contrast: 1.22,
    brightness: 0.0,
    gamma: 0.96,
    saturation: 1.18,
    sharpen: 0.66,
    fogLampTint: 0.35,
    nightSmokeBoost: 0.18,
  },
  off: {
    dehazeStrength: 0,
    claheLocal: 0,
    haloRefine: 0,
    contrast: 1.0,
    brightness: 0,
    gamma: 1.0,
    saturation: 1.0,
    sharpen: 0,
    fogLampTint: 0,
    nightSmokeBoost: 0,
  },
};

export const DEFAULT_SETTINGS: PersistedSettings = {
  version: 1,
  language: 'en',
  disclaimerAccepted: false,
  filters: {
    preset: 'dhund',
    autoMode: false,
    ...FILTER_PRESETS.dhund,
  },
  pothole: {
    enabled: true,
    sensitivity: 0.55,
    horizonHeight: 0.55,
    roadWidth: 0.92,
    cvResolution: '320x180',
    rejectManholes: true,
    debugView: 'off',
    confirmN: 3,
    confirmM: 5,
  },
  ai: {
    enabled: true,
    inputSize: 640,
    confidenceThreshold: 0.38,
    collisionWarning: true,
    classNames: [...COCO_CLASSES],
  },
  alerts: {
    muted: false,
    volume: 0.78,
    beepEnabled: true,
    speechEnabled: true,
    vibrateEnabled: true,
    cooldownMs: 1500,
    hazeWarningEnabled: true,
  },
};

const STORAGE_KEY = 'dhunddrive:settings:v1';

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.max(min, Math.min(max, n));
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

export function sanitizeSettings(raw: unknown): PersistedSettings {
  if (!raw || typeof raw !== 'object') return structuredClone(DEFAULT_SETTINGS);
  const obj = raw as Record<string, unknown>;
  const lang: Language =
    obj.language === 'en' || obj.language === 'ro' || obj.language === 'ur' ? obj.language : 'en';

  const rf = (obj.filters && typeof obj.filters === 'object' ? obj.filters : {}) as Record<string, unknown>;
  const preset: PresetId =
    rf.preset === 'dhund' ||
    rf.preset === 'dhuan' ||
    rf.preset === 'raat' ||
    rf.preset === 'barish' ||
    rf.preset === 'off'
      ? rf.preset
      : DEFAULT_SETTINGS.filters.preset;

  const rp = (obj.pothole && typeof obj.pothole === 'object' ? obj.pothole : {}) as Record<string, unknown>;
  const cvRes: CvResolution =
    rp.cvResolution === '240x135' || rp.cvResolution === '320x180' || rp.cvResolution === '480x270'
      ? rp.cvResolution
      : DEFAULT_SETTINGS.pothole.cvResolution;
  const dbg: DebugViewMode =
    rp.debugView === 'off' || rp.debugView === 'contours' || rp.debugView === 'darkness' || rp.debugView === 'edges'
      ? rp.debugView
      : 'off';

  const ra = (obj.ai && typeof obj.ai === 'object' ? obj.ai : {}) as Record<string, unknown>;
  const inputSize: YoloInputSize =
    ra.inputSize === 320 || ra.inputSize === 416 || ra.inputSize === 640
      ? ra.inputSize
      : DEFAULT_SETTINGS.ai.inputSize;
  const classNames =
    Array.isArray(ra.classNames) && ra.classNames.length > 0
      ? ra.classNames.map((c) => String(c).trim()).filter(Boolean)
      : [...COCO_CLASSES];

  const ral = (obj.alerts && typeof obj.alerts === 'object' ? obj.alerts : {}) as Record<string, unknown>;

  return {
    version: 1,
    language: lang,
    disclaimerAccepted: asBool(obj.disclaimerAccepted, false),
    filters: {
      preset,
      autoMode: asBool(rf.autoMode, DEFAULT_SETTINGS.filters.autoMode),
      dehazeStrength: clamp(rf.dehazeStrength, 0, 0.95, DEFAULT_SETTINGS.filters.dehazeStrength),
      claheLocal: clamp(rf.claheLocal, 0, 1, DEFAULT_SETTINGS.filters.claheLocal),
      haloRefine: clamp(rf.haloRefine, 0, 1, DEFAULT_SETTINGS.filters.haloRefine),
      contrast: clamp(rf.contrast, 0.5, 2.0, DEFAULT_SETTINGS.filters.contrast),
      brightness: clamp(rf.brightness, -0.5, 0.5, DEFAULT_SETTINGS.filters.brightness),
      gamma: clamp(rf.gamma, 0.5, 2.0, DEFAULT_SETTINGS.filters.gamma),
      saturation: clamp(rf.saturation, 0, 2.0, DEFAULT_SETTINGS.filters.saturation),
      sharpen: clamp(rf.sharpen, 0, 1.5, DEFAULT_SETTINGS.filters.sharpen),
      fogLampTint: clamp(rf.fogLampTint, 0, 1, DEFAULT_SETTINGS.filters.fogLampTint),
      nightSmokeBoost: clamp(rf.nightSmokeBoost, 0, 1, DEFAULT_SETTINGS.filters.nightSmokeBoost),
    },
    pothole: {
      enabled: asBool(rp.enabled, DEFAULT_SETTINGS.pothole.enabled),
      sensitivity: clamp(rp.sensitivity, 0, 1, DEFAULT_SETTINGS.pothole.sensitivity),
      horizonHeight: clamp(rp.horizonHeight, 0.35, 0.72, DEFAULT_SETTINGS.pothole.horizonHeight),
      roadWidth: clamp(rp.roadWidth, 0.55, 1.0, DEFAULT_SETTINGS.pothole.roadWidth),
      cvResolution: cvRes,
      rejectManholes: asBool(rp.rejectManholes, DEFAULT_SETTINGS.pothole.rejectManholes),
      debugView: dbg,
      confirmN: Math.round(clamp(rp.confirmN, 2, 5, DEFAULT_SETTINGS.pothole.confirmN)),
      confirmM: Math.round(clamp(rp.confirmM, 3, 8, DEFAULT_SETTINGS.pothole.confirmM)),
    },
    ai: {
      enabled: asBool(ra.enabled, DEFAULT_SETTINGS.ai.enabled),
      inputSize,
      confidenceThreshold: clamp(ra.confidenceThreshold, 0.15, 0.85, DEFAULT_SETTINGS.ai.confidenceThreshold),
      collisionWarning: asBool(ra.collisionWarning, DEFAULT_SETTINGS.ai.collisionWarning),
      classNames,
    },
    alerts: {
      muted: asBool(ral.muted, DEFAULT_SETTINGS.alerts.muted),
      volume: clamp(ral.volume, 0, 1, DEFAULT_SETTINGS.alerts.volume),
      beepEnabled: asBool(ral.beepEnabled, DEFAULT_SETTINGS.alerts.beepEnabled),
      speechEnabled: asBool(ral.speechEnabled, DEFAULT_SETTINGS.alerts.speechEnabled),
      vibrateEnabled: asBool(ral.vibrateEnabled, DEFAULT_SETTINGS.alerts.vibrateEnabled),
      cooldownMs: Math.round(clamp(ral.cooldownMs, 500, 5000, DEFAULT_SETTINGS.alerts.cooldownMs)),
      hazeWarningEnabled: asBool(ral.hazeWarningEnabled, DEFAULT_SETTINGS.alerts.hazeWarningEnabled),
    },
  };
}

export function loadPersistedSettings(): PersistedSettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return structuredClone(DEFAULT_SETTINGS);
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function savePersistedSettings(settings: PersistedSettings): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}

export function exportSettingsJson(settings: PersistedSettings): string {
  return JSON.stringify(sanitizeSettings(settings), null, 2);
}

export function parseSettingsJson(json: string): { ok: true; settings: PersistedSettings } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Root value must be a JSON object.' };
    }
    return { ok: true, settings: sanitizeSettings(parsed) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON' };
  }
}

export function cvResolutionDims(res: CvResolution): { width: number; height: number } {
  switch (res) {
    case '240x135':
      return { width: 240, height: 135 };
    case '480x270':
      return { width: 480, height: 270 };
    case '320x180':
    default:
      return { width: 320, height: 180 };
  }
}

interface SettingsStore extends PersistedSettings {
  hydrated: boolean;
  setLanguage: (lang: Language) => void;
  setDisclaimerAccepted: (accepted: boolean) => void;
  applyPreset: (preset: PresetId) => void;
  updateFilters: (patch: Partial<FilterSettings>) => void;
  updatePothole: (patch: Partial<PotholeSettings>) => void;
  updateAI: (patch: Partial<AISettings>) => void;
  updateAlerts: (patch: Partial<AlertSettings>) => void;
  resetDefaults: (keepDisclaimer?: boolean) => void;
  importSettings: (settings: PersistedSettings) => void;
  toPersisted: () => PersistedSettings;
  hydrateFromStorage: () => void;
}

function pickPersisted(s: SettingsStore): PersistedSettings {
  return {
    version: 1,
    language: s.language,
    disclaimerAccepted: s.disclaimerAccepted,
    filters: s.filters,
    pothole: s.pothole,
    ai: s.ai,
    alerts: s.alerts,
  };
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  ...structuredClone(DEFAULT_SETTINGS),
  hydrated: false,

  hydrateFromStorage: () => {
    const loaded = loadPersistedSettings();
    set({ ...loaded, hydrated: true });
  },

  setLanguage: (language) => {
    set({ language });
    savePersistedSettings(pickPersisted(get()));
  },

  setDisclaimerAccepted: (disclaimerAccepted) => {
    set({ disclaimerAccepted });
    savePersistedSettings(pickPersisted(get()));
  },

  applyPreset: (preset) => {
    const nextFilters: FilterSettings = {
      ...get().filters,
      preset,
      autoMode: false,
      ...FILTER_PRESETS[preset],
    };
    set({ filters: nextFilters });
    savePersistedSettings(pickPersisted(get()));
  },

  updateFilters: (patch) => {
    set({ filters: { ...get().filters, ...patch } });
    savePersistedSettings(pickPersisted(get()));
  },

  updatePothole: (patch) => {
    set({ pothole: { ...get().pothole, ...patch } });
    savePersistedSettings(pickPersisted(get()));
  },

  updateAI: (patch) => {
    set({ ai: { ...get().ai, ...patch } });
    savePersistedSettings(pickPersisted(get()));
  },

  updateAlerts: (patch) => {
    set({ alerts: { ...get().alerts, ...patch } });
    savePersistedSettings(pickPersisted(get()));
  },

  resetDefaults: (keepDisclaimer = true) => {
    const fresh = structuredClone(DEFAULT_SETTINGS);
    fresh.disclaimerAccepted = keepDisclaimer ? get().disclaimerAccepted : false;
    fresh.language = get().language;
    set({ ...fresh });
    savePersistedSettings(fresh);
  },

  importSettings: (settings) => {
    const clean = sanitizeSettings(settings);
    set({ ...clean });
    savePersistedSettings(clean);
  },

  toPersisted: () => pickPersisted(get()),
}));

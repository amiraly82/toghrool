// Offline Persian Speech-to-Text engine using self-hosted vosk-browser + vosk-model-small-fa-0.42.
// Security: audio stays 100% in RAM inside a Web Worker; NEVER saved or sent to any server.
// Battery: Push-to-Talk only + automatic idle model termination (90s) & tab-hide cleanup.
// Zero VPN: both vosk.js and model tar.gz are served directly from /smart-finance/voice/.

const VOICE_SCRIPT_URL = '/smart-finance/voice/vosk.js';
const MODEL_URL = '/smart-finance/voice/vosk-model-small-fa-0.42.tar.gz';
const MODEL_KEY = 'vosk-model-small-fa-0.42-v1';
// Filled automatically after packing & hashing the official archive:
export const EXPECTED_MODEL_SHA256 = 'e1a3155ca4ad35f9010d093a079b1a787b0b8f7dcbd867e2f46d0a694be05f51';
export const EXPECTED_MODEL_SIZE_MB = 51;

const IDB_NAME = 'ToghroolOfflineVoiceDB';
const IDB_STORE = 'models';
const IDLE_TIMEOUT_MS = 90_000;

// Focused Persian financial grammar improves accuracy dramatically on small Vosk models
const FINANCE_GRAMMAR_WORDS = [
  'صفر', 'یک', 'یه', 'دو', 'سه', 'چهار', 'چار', 'پنج', 'شش', 'شیش', 'هفت', 'هشت', 'نه',
  'ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'پونزده', 'شانزده', 'هفده', 'هجده', 'نوزده',
  'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود',
  'صد', 'یکصد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'پونصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد',
  'هزار', 'میلیون', 'ملیون', 'میلیارد', 'نیم', 'ربع', 'و', 'تومان', 'تومن', 'ریال',
  'امروز', 'دیروز', 'دیشب', 'پریروز', 'پریشب', 'روز', 'پیش',
  'هزینه', 'خرج', 'خریدم', 'دادم', 'پرداخت', 'زدم', 'شد',
  'درآمد', 'حقوق', 'واریز', 'گرفتم', 'دریافت', 'پروژه', 'پاداش', 'فروش',
  'مشترک', 'نصف', 'دنگ', 'با', 'هم', 'هدیه', 'کادو', 'سهم',
  'غذا', 'ناهار', 'شام', 'صبحانه', 'کافه', 'قهوه', 'چای', 'نان', 'نون', 'نانوایی',
  'سوپر', 'سوپرمارکت', 'میوه', 'گوشت', 'مرغ', 'پیتزا', 'برگر', 'رستوران', 'ساندویچ', 'خوراکی', 'شیرینی', 'بستنی',
  'اسنپ', 'تپسی', 'ماکسیم', 'بنزین', 'مترو', 'اتوبوس', 'تاکسی', 'کرایه', 'بلیط', 'بلیت', 'پارکینگ', 'کارواش', 'پیک',
  'لباس', 'کفش', 'شلوار', 'پیراهن', 'مانتو', 'روسری', 'کیف', 'خرید', 'دیجیکالا', 'آرایشی', 'عطر', 'ساعت',
  'اجاره', 'شارژ', 'آب', 'برق', 'گاز', 'تلفن', 'اینترنت', 'موبایل', 'بسته', 'قبض', 'قسط', 'وام', 'بیمه',
  'سفر', 'مسافرت', 'هتل', 'سینما', 'تئاتر', 'کنسرت', 'باشگاه', 'استخر', 'تفریح', 'گردش', 'دیت', 'ویلا',
  'دکتر', 'پزشک', 'دارو', 'داروخانه', 'آزمایش', 'دندان', 'دندون', 'ویزیت', 'بیمارستان', 'مشاور', 'درمان', 'سلامت',
  'گل', 'تولد', 'سالگرد', 'خیریه', 'کمک', 'صدقه', 'متفرقه',
  '[unk]'
];

let activeModel = null;
let activeRecognizer = null;
let activeBlobUrl = null;
let activeStream = null;
let activeAudioCtx = null;
let activeProcessor = null;
let activeSource = null;
let idleTimer = null;
let isRecording = false;
let scriptLoadPromise = null;

export function detectVoiceCapability() {
  const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const hasWasm = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
  const hasAudio = Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
  const hasIDB = typeof indexedDB !== 'undefined';
  const lowMem = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory < 2;

  if (isIOS) {
    return {
      supported: false,
      reason: 'ios',
      message: 'روی iOS به‌دلیل محدودیت حافظه مرورگر، از میکروفون آفلاین خود کیبورد داخل کادر متن استفاده کن.'
    };
  }
  if (!hasWasm || !hasAudio || !hasIDB) {
    return {
      supported: false,
      reason: 'browser_unsupported',
      message: 'این مرورگر از پردازش صوتی آفلاین پشتیبانی نمی‌کند. از میکروفون کیبورد گوشی استفاده کن.'
    };
  }
  if (lowMem) {
    return {
      supported: false,
      reason: 'low_memory',
      message: 'حافظه این دستگاه برای مدل آفلاین کم است؛ برای سرعت و باتری بهتر از میکروفون کیبورد استفاده کن.'
    };
  }
  return { supported: true, reason: 'ok', message: '' };
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
  });
}

async function getCachedModelBuffer() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(MODEL_KEY);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result || null);
  });
}

async function saveCachedModelBuffer(buffer) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const req = tx.objectStore(IDB_STORE).put(buffer, MODEL_KEY);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve();
  });
}

export async function isModelCached() {
  try {
    const buf = await getCachedModelBuffer();
    return Boolean(buf && buf.byteLength > 10_000_000);
  } catch {
    return false;
  }
}

export async function deleteCachedModel() {
  releaseModelFromRam();
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const req = tx.objectStore(IDB_STORE).delete(MODEL_KEY);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve();
  });
}

async function computeSha256Hex(arrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', arrayBuffer);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function downloadAndCacheModel(onProgress) {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }

  const res = await fetch(MODEL_URL, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`دانلود مدل ناموفق بود (HTTP ${res.status})`);
  }

  const contentLength = Number(res.headers.get('content-length') || 0);
  const reader = res.body ? res.body.getReader() : null;
  let fullBuffer;

  if (reader) {
    const chunks = [];
    let received = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (onProgress) {
        const pct = contentLength > 0 ? Math.min(99, Math.round((received / contentLength) * 100)) : 0;
        onProgress({ receivedBytes: received, totalBytes: contentLength, pct, stage: 'downloading' });
      }
    }
    const merged = new Uint8Array(received);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    fullBuffer = merged.buffer;
  } else {
    fullBuffer = await res.arrayBuffer();
  }

  if (onProgress) {
    onProgress({ receivedBytes: fullBuffer.byteLength, totalBytes: fullBuffer.byteLength, pct: 99, stage: 'verifying' });
  }

  // Strict SHA-256 integrity verification before persisting or loading WASM model
  if (EXPECTED_MODEL_SHA256 && !EXPECTED_MODEL_SHA256.startsWith('__')) {
    const actualHash = await computeSha256Hex(fullBuffer);
    if (actualHash !== EXPECTED_MODEL_SHA256.toLowerCase()) {
      throw new Error('بررسی امنیت فایل مدل (SHA-256) ناموفق بود. لطفاً دوباره امتحان کنید.');
    }
  }

  await saveCachedModelBuffer(fullBuffer);
  if (onProgress) {
    onProgress({ receivedBytes: fullBuffer.byteLength, totalBytes: fullBuffer.byteLength, pct: 100, stage: 'done' });
  }
  return fullBuffer.byteLength;
}

function loadVoskScript() {
  if (window.Vosk) return Promise.resolve(window.Vosk);
  if (scriptLoadPromise) return scriptLoadPromise;
  scriptLoadPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = VOICE_SCRIPT_URL;
    s.async = true;
    s.onload = () => {
      if (window.Vosk) resolve(window.Vosk);
      else reject(new Error('کتابخانه Vosk بارگذاری نشد.'));
    };
    s.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('خطا در بارگذاری موتور آفلاین Vosk.'));
    };
    document.head.appendChild(s);
  });
  return scriptLoadPromise;
}

function resetIdleTimer() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!isRecording) releaseModelFromRam();
  }, IDLE_TIMEOUT_MS);
}

export function releaseModelFromRam() {
  stopRecordingInternal();
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
  try {
    if (activeRecognizer && typeof activeRecognizer.remove === 'function') {
      activeRecognizer.remove();
    }
  } catch { /* ignore */ }
  try {
    if (activeModel && typeof activeModel.terminate === 'function') {
      activeModel.terminate();
    }
  } catch { /* ignore */ }
  if (activeBlobUrl) {
    try { URL.revokeObjectURL(activeBlobUrl); } catch { /* ignore */ }
  }
  activeRecognizer = null;
  activeModel = null;
  activeBlobUrl = null;
}

function stopRecordingInternal() {
  isRecording = false;
  if (activeProcessor) {
    try { activeProcessor.disconnect(); } catch { /* ignore */ }
    activeProcessor.onaudioprocess = null;
    activeProcessor = null;
  }
  if (activeSource) {
    try { activeSource.disconnect(); } catch { /* ignore */ }
    activeSource = null;
  }
  if (activeStream) {
    try { activeStream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
    activeStream = null;
  }
  if (activeAudioCtx) {
    try { activeAudioCtx.close(); } catch { /* ignore */ }
    activeAudioCtx = null;
  }
}

async function ensureModelLoaded() {
  if (activeModel) {
    resetIdleTimer();
    return activeModel;
  }
  const buf = await getCachedModelBuffer();
  if (!buf) {
    throw new Error('مدل آفلاین هنوز دانلود نشده است.');
  }
  const Vosk = await loadVoskScript();
  const blob = new Blob([buf], { type: 'application/gzip' });
  activeBlobUrl = URL.createObjectURL(blob);
  activeModel = await Vosk.createModel(activeBlobUrl);
  resetIdleTimer();
  return activeModel;
}

// Push-to-Talk session controller
export async function startPushToTalk({ useFinanceGrammar = true, onPartial, onFinal, onError }) {
  if (isRecording) return;
  try {
    const model = await ensureModelLoaded();
    const sampleRate = 16000;

    if (activeRecognizer && typeof activeRecognizer.remove === 'function') {
      try { activeRecognizer.remove(); } catch { /* ignore */ }
      activeRecognizer = null;
    }

    // Create recognizer with optional constrained finance grammar for higher Persian accuracy
    const grammarJson = useFinanceGrammar ? JSON.stringify(FINANCE_GRAMMAR_WORDS) : undefined;
    activeRecognizer = grammarJson
      ? new model.KaldiRecognizer(sampleRate, grammarJson)
      : new model.KaldiRecognizer(sampleRate);

    const accumulatedParts = [];
    let lastPartial = '';

    activeRecognizer.on('partialresult', (msg) => {
      const p = (msg?.result?.partial || '').trim();
      lastPartial = p;
      if (onPartial) onPartial([...accumulatedParts, p].filter(Boolean).join(' '));
    });
    activeRecognizer.on('result', (msg) => {
      const txt = (msg?.result?.text || '').trim();
      if (txt && txt !== '[unk]') {
        accumulatedParts.push(txt.replace(/\[unk\]/g, '').trim());
        lastPartial = '';
        if (onPartial) onPartial(accumulatedParts.join(' '));
      }
    });

    activeStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        channelCount: 1,
        sampleRate
      }
    });

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    activeAudioCtx = new AudioCtx({ sampleRate });
    activeSource = activeAudioCtx.createMediaStreamSource(activeStream);
    activeProcessor = activeAudioCtx.createScriptProcessor(4096, 1, 1);

    isRecording = true;
    activeProcessor.onaudioprocess = (ev) => {
      if (!isRecording || !activeRecognizer) return;
      try {
        activeRecognizer.acceptWaveform(ev.inputBuffer);
      } catch {
        // Ignore transient decode frame issues
      }
    };

    activeSource.connect(activeProcessor);
    activeProcessor.connect(activeAudioCtx.destination);

    // Return stop function for releasing Push-to-Talk
    return () => {
      if (!isRecording) return;
      stopRecordingInternal();
      try {
        if (activeRecognizer && typeof activeRecognizer.retrieveFinalResult === 'function') {
          activeRecognizer.retrieveFinalResult();
        }
      } catch { /* ignore */ }
      setTimeout(() => {
        const finalStr = [...accumulatedParts, lastPartial].filter(Boolean).join(' ').replace(/\[unk\]/g, '').replace(/\s+/g, ' ').trim();
        resetIdleTimer();
        if (onFinal) onFinal(finalStr);
      }, 220);
    };
  } catch (err) {
    stopRecordingInternal();
    if (onError) onError(err?.message || 'خطا در شروع ضبط صدا.');
    return null;
  }
}

// Immediately release microphone & RAM when app goes to background (battery protection)
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      releaseModelFromRam();
    }
  });
}

export function isVoiceModelLoadedInRam() {
  return Boolean(activeModel);
}

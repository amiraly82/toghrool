// Offline Persian Speech-to-Text engine using self-hosted vosk-browser + vosk-model-small-fa-0.42.
// Security: audio stays 100% in RAM inside a Web Worker; NEVER saved or sent to any server.
// Battery: Push-to-Talk only + automatic idle model termination (90s) & tab-hide cleanup.
// Zero VPN: both vosk.js and model tar.gz are served directly from /smart-finance/voice/.

const VOICE_SCRIPT_URL = '/smart-finance/voice/vosk.js';
const MODEL_MANIFEST_URL = '/smart-finance/voice/model-manifest.json';
const MODEL_BASE_URL = '/smart-finance/voice/';
const MODEL_KEY = 'vosk-model-small-fa-0.42-v1';
// Verified SHA-256 of assembled vosk-model-small-fa-0.42.tar.gz:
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

  const mRes = await fetch(`${MODEL_MANIFEST_URL}?_t=${Date.now()}`, { cache: 'no-store' });
  if (!mRes.ok) {
    throw new Error(`دریافت فهرست فایل مدل ناموفق بود (HTTP ${mRes.status})`);
  }
  const manifest = await mRes.json();
  if (!manifest || !Array.isArray(manifest.chunks) || manifest.chunks.length === 0) {
    throw new Error('فهرست فایل‌های مدل نامعتبر است.');
  }

  const totalBytes = Number(manifest.totalBytes || 0);
  if (totalBytes <= 0 || totalBytes > 120_000_000) {
    throw new Error('اندازه مدل نامعتبر است.');
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;

  for (let i = 0; i < manifest.chunks.length; i++) {
    const ch = manifest.chunks[i];
    if (!/^[a-zA-Z0-9._-]+$/.test(ch.file || '')) {
      throw new Error('نام قطعه مدل نامعتبر است.');
    }

    let chunkBuf = null;
    let lastErr = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(`${MODEL_BASE_URL}${ch.file}`, { cache: 'force-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        if (ch.size && buf.byteLength !== Number(ch.size)) {
          throw new Error(`اندازه ناقص قطعه ${i + 1}`);
        }
        if (ch.sha256) {
          const cHash = await computeSha256Hex(buf);
          if (cHash !== String(ch.sha256).toLowerCase()) {
            throw new Error(`خطای امنیت SHA-256 در قطعه ${i + 1}`);
          }
        }
        chunkBuf = buf;
        break;
      } catch (err) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    }

    if (!chunkBuf) {
      throw new Error(`دانلود قطعه ${i + 1} از ${manifest.chunks.length} ناموفق بود (${lastErr?.message || 'خطای شبکه'}).`);
    }

    const bytes = new Uint8Array(chunkBuf);
    if (offset + bytes.byteLength > totalBytes) {
      throw new Error('اندازه تجمیعی مدل بیش از حد مجاز است.');
    }
    merged.set(bytes, offset);
    offset += bytes.byteLength;

    if (onProgress) {
      const pct = Math.min(98, Math.round((offset / totalBytes) * 100));
      onProgress({ receivedBytes: offset, totalBytes, pct, stage: 'downloading' });
    }
  }

  if (onProgress) {
    onProgress({ receivedBytes: offset, totalBytes, pct: 99, stage: 'verifying' });
  }

  const fullBuffer = merged.buffer;
  const expectedFinalHash = String(EXPECTED_MODEL_SHA256 || manifest.sha256 || '').toLowerCase();
  const actualHash = await computeSha256Hex(fullBuffer);
  if (actualHash !== expectedFinalHash) {
    throw new Error('بررسی امنیت نهایی فایل مدل (SHA-256) ناموفق بود.');
  }

  await saveCachedModelBuffer(fullBuffer);
  if (onProgress) {
    onProgress({ receivedBytes: offset, totalBytes, pct: 100, stage: 'done' });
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

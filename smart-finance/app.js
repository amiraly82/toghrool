// Toghrol Smart Finance — Modular zero-build ES app
// Security: ZERO innerHTML with untrusted data (100% DOM textContent construction).
// Battery: Zero polling, zero background services, lazy-loaded RAM-only offline voice.
// Network: 100% same-origin (/api.php & /smart-finance/voice/) — zero VPN required!

import { callApi, hasAuthToken, setAuthToken } from './api.js';
import {
  formatNumberFa,
  formatToman,
  formatCompactToman,
  formatPersianDate,
  formatShortPersianDate,
  toLatinDigits,
  toPersianDigits,
  todayTehranIso
} from './jalali.js';
import { parseBankSmsBlock } from './iranBankSmsParser.js';
import { parsePersianExpenseText, TOGHROOL_CATEGORIES } from './persianExpenseParser.js';
import {
  detectVoiceCapability,
  isModelCached,
  downloadAndCacheModel,
  deleteCachedModel,
  startPushToTalk,
  releaseModelFromRam,
  isVoiceModelLoadedInRam,
  EXPECTED_MODEL_SIZE_MB
} from './offlineVoice.js';

// Safe DOM builder — prevents XSS by never using innerHTML
function el(tag, attrs = null, children = []) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = String(v);
      else if (k === 'checked') node.checked = Boolean(v);
      else if (k === 'disabled') node.disabled = Boolean(v);
      else if (k === 'value') node.value = String(v);
      else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else {
        node.setAttribute(k, String(v));
      }
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const ch of list) {
    if (ch === null || ch === undefined || ch === false) continue;
    if (typeof ch === 'string' || typeof ch === 'number') {
      node.appendChild(document.createTextNode(String(ch)));
    } else {
      node.appendChild(ch);
    }
  }
  return node;
}

const DEFAULT_QUICK_CHIPS = [
  { label: 'نان', amount: 30000, category: 'غذا و خوراکی', scope: 'personal' },
  { label: 'اسنپ', amount: 120000, category: 'حمل و نقل و بنزین', scope: 'personal' },
  { label: 'قهوه', amount: 150000, category: 'غذا و خوراکی', scope: 'personal' },
  { label: 'بنزین', amount: 150000, category: 'حمل و نقل و بنزین', scope: 'personal' },
  { label: 'سوپرمارکت', amount: 350000, category: 'غذا و خوراکی', scope: 'shared' }
];

const state = {
  tab: 'home', // home | inbox | plan | settings
  loggedIn: hasAuthToken(),
  loading: false,
  overview: null,
  unlabeled: { personal: [], shared: [], totalCount: 0 },
  rules: [],
  suggestions: [],
  drafts: [],
  otpBlockedCount: 0,
  detectedSmsBalance: null,
  quickText: '',
  reconcileInput: '',
  reconcileRecordAdj: true,
  reconcileResult: null,
  simAmount: '',
  simScope: 'personal',
  simSharePct: 50,
  simResult: null,
  paydayIncomeInput: '',
  manualUsdRate: '',
  manualGoldRate: '',
  voiceSupported: detectVoiceCapability(),
  voiceCached: false,
  voiceDownloading: false,
  voiceProgressPct: 0,
  voiceProgressStage: '',
  voiceGrammar: true,
  voiceRecording: false,
  voicePartial: '',
  stopPttFn: null,
  toastTimer: null
};

function showToast(msg, isError = false) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.className = isError ? 'toast error' : 'toast';
  if (state.toastTimer) clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => {
    t.className = 'toast hidden';
  }, 3400);
}

function parseNumericInput(val) {
  const clean = toLatinDigits(val).replace(/[^\d.]/g, '');
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

async function loadAllData() {
  if (!state.loggedIn) return;
  state.loading = true;
  render();
  const [ov, ul, rl, sg, cached] = await Promise.all([
    callApi('getFinanceSmartOverview'),
    callApi('getUnlabeledTransactions'),
    callApi('getMerchantRules'),
    callApi('getSmartBudgetSuggestions'),
    isModelCached()
  ]);
  state.loading = false;
  if (ov?.status === 'success') state.overview = ov;
  if (ul?.status === 'success') state.unlabeled = ul;
  if (rl?.status === 'success') state.rules = rl.rules || [];
  if (sg?.status === 'success') state.suggestions = sg.suggestions || [];
  state.voiceCached = cached;
  render();
}

async function handleShareTargetParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    const sharedText = params.get('shared_text') || '';
    const sharedTitle = params.get('shared_title') || '';
    const combined = [sharedTitle, sharedText].filter(Boolean).join('\n').trim();
    if (!combined) return;
    // Immediately clean URL so shared SMS text does not remain in browser history
    window.history.replaceState({}, document.title, '/smart-finance/');
    if (state.loggedIn) {
      await analyzeRawInput(combined, true);
    } else {
      state.quickText = combined;
    }
  } catch { /* ignore */ }
}

async function analyzeRawInput(raw, forceSmsMode = false, sourceOverride = null) {
  const text = String(raw || '').trim();
  if (!text) {
    showToast('اول یک متن یا پیامک بانکی وارد کن.', true);
    return;
  }

  const looksLikeSms = forceSmsMode || /(?:برداشت|واریز|مانده|موجودی|رمز|پویا|کد\s*تایید|otp|ریال)/i.test(text);
  state.otpBlockedCount = 0;
  state.detectedSmsBalance = null;

  if (looksLikeSms) {
    const res = await parseBankSmsBlock(text);
    state.otpBlockedCount = res.blockedOtpCount;
    if (res.latestBalance) {
      state.detectedSmsBalance = res.latestBalance;
      state.reconcileInput = String(res.latestBalance.amountToman);
    }
    if (res.drafts.length > 0) {
      state.drafts = [...res.drafts, ...state.drafts];
      state.quickText = '';
      showToast(`${formatNumberFa(res.drafts.length)} پیش‌نویس پیامک آماده تایید شد.`);
      render();
      return;
    }
    if (res.blockedOtpCount > 0) {
      state.quickText = '';
      showToast('پیامک رمز/OTP به‌صورت محلی مسدود و پاک شد.', true);
      render();
      return;
    }
  }

  // Fallback / natural language Persian parsing
  const nlpDrafts = await parsePersianExpenseText(text, state.rules);
  if (nlpDrafts.length === 0) {
    showToast('مبلغ معتبری تشخیص داده نشد. مثال: «۴۵۰ اسنپ دیروز»', true);
    return;
  }
  const finalSource = sourceOverride || (state.voicePartial ? 'voice' : 'manual');
  const tagged = nlpDrafts.map((d) => ({ ...d, source: finalSource }));
  state.drafts = [...tagged, ...state.drafts];
  state.quickText = '';
  state.voicePartial = '';
  showToast(`${formatNumberFa(tagged.length)} پیش‌نویس آماده تایید شد.`);
  render();
}

async function handlePasteClipboard() {
  try {
    if (!navigator.clipboard?.readText) {
      showToast('دسترسی کلیپ‌بورد فعال نیست؛ متن را دستی Paste کن.', true);
      return;
    }
    const clip = await navigator.clipboard.readText();
    if (!clip || !clip.trim()) {
      showToast('کلیپ‌بورد خالی است.', true);
      return;
    }
    await analyzeRawInput(clip, true);
  } catch {
    showToast('اجازه خواندن کلیپ‌بورد داده نشد؛ دستی داخل کادر بچسبان.', true);
  }
}

async function handleConfirmAllDrafts() {
  if (state.drafts.length === 0) return;
  const payloadItems = state.drafts.map((d) => ({
    scope: d.scope,
    type: d.type,
    amount: Number(d.amount),
    category: d.category,
    description: d.description,
    date: d.date,
    splitMode: d.splitMode || 'equal',
    payerSharePercent: Number(d.payerSharePercent ?? 50),
    source: d.source || 'manual',
    needsLabel: Boolean(d.needsLabel),
    matchKey: d.matchKey || '',
    dedupeHash: d.dedupeHash || null
  }));

  const res = await callApi('batchAddTransactions', { items: payloadItems });
  if (res?.status !== 'success') {
    showToast(res?.message || 'خطا در ثبت تراکنش‌ها', true);
    return;
  }
  state.drafts = [];
  const dupNote = res.skippedDuplicates > 0 ? ` (${formatNumberFa(res.skippedDuplicates)} تکراری رد شد)` : '';
  showToast(`${formatNumberFa(res.createdCount)} تراکنش ثبت شد${dupNote}.`);
  await loadAllData();
}

async function handleDownloadVoiceModel() {
  if (state.voiceDownloading) return;
  state.voiceDownloading = true;
  state.voiceProgressPct = 0;
  state.voiceProgressStage = 'downloading';
  render();
  let lastRenderedPct = -1;
  let lastRenderedStage = '';
  try {
    await downloadAndCacheModel(({ pct, stage }) => {
      state.voiceProgressPct = pct;
      state.voiceProgressStage = stage;
      if (stage !== lastRenderedStage || pct === 100 || pct - lastRenderedPct >= 2) {
        lastRenderedPct = pct;
        lastRenderedStage = stage;
        render();
      }
    });
    state.voiceCached = true;
    showToast('مدل آفلاین فارسی با موفقیت روی گوشی ذخیره و تایید امنیتی شد!');
  } catch (err) {
    showToast(err?.message || 'خطا در دانلود مدل آفلاین.', true);
  } finally {
    state.voiceDownloading = false;
    render();
  }
}

async function handleToggleVoiceRecording() {
  if (!state.voiceSupported.supported) {
    showToast(state.voiceSupported.message, true);
    return;
  }
  if (!state.voiceCached) {
    showToast('ابتدا مدل آفلاین (~۵۱ مگابایت) را یک‌بار دانلود کن.', true);
    state.tab = 'settings';
    render();
    return;
  }
  if (state.voiceRecording && state.stopPttFn) {
    state.voiceRecording = false;
    const stop = state.stopPttFn;
    state.stopPttFn = null;
    render();
    stop();
    return;
  }

  state.voicePartial = '';
  state.voiceRecording = true;
  render();
  const stopFn = await startPushToTalk({
    useFinanceGrammar: state.voiceGrammar,
    onPartial: (p) => {
      state.voicePartial = p;
      const box = document.getElementById('voice-live-text');
      if (box) box.textContent = p || 'در حال شنیدن...';
    },
    onFinal: async (finalText) => {
      state.voiceRecording = false;
      state.stopPttFn = null;
      if (!finalText) {
        showToast('صدایی تشخیص داده نشد؛ دوباره واضح‌تر بگو.', true);
        render();
        return;
      }
      state.quickText = finalText;
      await analyzeRawInput(finalText, false, 'voice');
    },
    onError: (msg) => {
      state.voiceRecording = false;
      state.stopPttFn = null;
      showToast(msg, true);
      render();
    }
  });
  state.stopPttFn = stopFn;
}

// --- VIEW RENDERERS ---
function renderLoginView() {
  const emailInput = el('input', { type: 'email', placeholder: 'ایمیل حساب طغرل', autocomplete: 'username', dir: 'ltr' });
  const passInput = el('input', { type: 'password', placeholder: 'رمز عبور', autocomplete: 'current-password', dir: 'ltr' });
  const submitBtn = el('button', { type: 'submit', class: 'btn btn-dark btn-block mt-12', text: 'ورود به مالی هوشمند' });

  const form = el('form', {
    class: 'stack-sm mt-12',
    onSubmit: async (e) => {
      e.preventDefault();
      submitBtn.disabled = true;
      const res = await callApi('login', {
        email: emailInput.value.trim(),
        password: passInput.value
      });
      submitBtn.disabled = false;
      if (res?.status === 'success' && res.token) {
        setAuthToken(res.token);
        state.loggedIn = true;
        showToast('خوش آمدی!');
        await loadAllData();
        await handleShareTargetParams();
      } else {
        showToast(res?.message || 'ایمیل یا رمز عبور اشتباه است.', true);
      }
    }
  }, [
    el('div', { class: 'field' }, [el('label', { text: 'ایمیل' }), emailInput]),
    el('div', { class: 'field' }, [el('label', { text: 'رمز عبور' }), passInput]),
    submitBtn
  ]);

  return el('div', { class: 'login-wrap' }, [
    el('div', { class: 'card' }, [
      el('div', { class: 'brand-group' }, [
        el('div', { class: 'brand-badge', text: 'ط' }),
        el('div', null, [
          el('h1', { class: 'brand-title', text: 'مالی هوشمند طغرل' }),
          el('p', { class: 'brand-sub', text: 'با همان حساب اصلی طغرل وارد شو (بدون نیاز به فیلترشکن)' })
        ])
      ]),
      form,
      el('a', { href: '/', class: 'btn btn-block mt-8', text: 'بازگشت به اپ اصلی طغرل' })
    ])
  ]);
}

function renderHomeTab() {
  const wrap = el('div', { class: 'stack-sm' });
  const ov = state.overview;
  const s = ov?.summary;
  const cyc = ov?.cycle;

  // 1. Safe-to-Spend Hero Card
  const hero = el('div', { class: 'card card-hero' });
  if (s && cyc) {
    const srcLabel = s.balanceSource === 'reconciled'
      ? 'موجودی تطبیق‌شده'
      : s.balanceSource === 'fixed_income_plan'
        ? 'بر اساس درآمد ثابت'
        : 'خالص چرخه فعلی';

    const dailyVal = Number(s.safeToSpendDaily || 0);
    const runwayText = s.runwayDays === null
      ? 'ثابت'
      : `${formatNumberFa(s.runwayDays)} روز`;

    hero.appendChild(el('div', { class: 'card-header' }, [
      el('h2', { class: 'card-title', text: 'قابل خرج امن امروز' }),
      el('span', { class: `pill ${s.balanceSource === 'reconciled' ? 'pill-mint' : 'pill-lemon'}`, text: srcLabel })
    ]));

    hero.appendChild(el('div', { class: `hero-amount ${dailyVal < 0 ? 'negative' : ''}` }, [
      formatNumberFa(dailyVal),
      el('span', { class: 'hero-unit', text: 'تومان' })
    ]));

    hero.appendChild(el('div', { class: 'muted' }, [
      `تا حقوق بعدی (${formatShortPersianDate(cyc.nextPayday)}) ${formatNumberFa(cyc.remainingDays)} روز باقی مانده — قابل خرج هفته: `,
      el('strong', { text: formatToman(s.safeToSpendWeekly) })
    ]));

    hero.appendChild(el('div', { class: 'kpi-grid' }, [
      el('div', { class: 'kpi-box' }, [
        el('span', { class: 'kpi-label', text: 'موجودی موثر' }),
        el('span', { class: 'kpi-value', text: formatCompactToman(s.effectiveBalance) })
      ]),
      el('div', { class: 'kpi-box' }, [
        el('span', { class: 'kpi-label', text: 'اقساط باقی‌مانده' }),
        el('span', { class: 'kpi-value', text: formatCompactToman(s.unpaidBills?.totalUnpaid || 0) })
      ]),
      el('div', { class: 'kpi-box' }, [
        el('span', { class: 'kpi-label', text: 'دوام پول (Runway)' }),
        el('span', { class: 'kpi-value', text: runwayText })
      ])
    ]));

    if (s.balanceSource !== 'reconciled') {
      hero.appendChild(el('div', { class: 'tiny mt-8', text: 'نکته: یک‌بار موجودی کارتت را پایین ثبت کن تا عدد بالا ۱۰۰٪ دقیق شود.' }));
    }
  } else {
    hero.appendChild(el('p', { class: 'muted', text: state.loading ? 'در حال محاسبه برنامه مالی...' : 'اطلاعات هنوز دریافت نشده است.' }));
  }
  wrap.appendChild(hero);

  // 2. Digest Banner (VPN-free fallback for Web Push)
  if (ov?.digestPending) {
    const parts = [];
    if ((ov.inbox?.unlabeledTotal || 0) > 0) parts.push(`${formatNumberFa(ov.inbox.unlabeledTotal)} تراکنش بی‌نام`);
    if ((s?.unpaidBills?.dueSoonCount || 0) > 0) parts.push(`${formatNumberFa(s.unpaidBills.dueSoonCount)} قسط نزدیک سررسید`);
    wrap.appendChild(el('div', { class: 'banner card-lemon' }, [
      el('span', { text: `یادآور: ${parts.join(' و ')} داری.` }),
      el('button', {
        class: 'btn btn-sm btn-dark',
        text: 'بستن',
        onClick: () => { state.tab = 'inbox'; render(); }
      })
    ]));
  }

  // 3. Quick Smart Input Bar (Natural Persian + Offline Voice + SMS Paste)
  const quickArea = el('textarea', {
    id: 'quick-input-area',
    placeholder: 'مثال: ۴۵۰ اسنپ دیروز، ۱۸۰ قهوه با سارا نصف‌نصف — یا پیامک بانکی را اینجا بچسبان...',
    value: state.quickText,
    onInput: (e) => { state.quickText = e.target.value; }
  });

  const voiceBtnLabel = state.voiceRecording
    ? 'توقف و تبدیل'
    : state.voiceCached
      ? 'ویس آفلاین'
      : 'فعال‌سازی ویس';

  const quickCard = el('div', { class: 'card' }, [
    el('div', { class: 'card-header' }, [
      el('h2', { class: 'card-title', text: 'ثبت فوق‌سریع (زیر ۳ ثانیه)' }),
      el('span', { class: 'pill pill-mint', text: 'آفلاین و بدون VPN' })
    ]),
    quickArea,
    state.voiceRecording ? el('div', { id: 'voice-live-text', class: 'card-soft mt-8 muted', text: state.voicePartial || 'در حال شنیدن...' }) : null,
    el('div', { class: 'action-row' }, [
      el('button', {
        class: 'btn btn-dark',
        text: 'تحلیل و پیش‌نمایش',
        onClick: () => analyzeRawInput(state.quickText, false)
      }),
      el('button', {
        class: 'btn btn-sky',
        text: 'Paste پیامک بانکی',
        onClick: handlePasteClipboard
      }),
      el('button', {
        class: `btn ${state.voiceRecording ? 'btn-recording' : 'btn-lemon'}`,
        text: voiceBtnLabel,
        onClick: handleToggleVoiceRecording
      })
    ]),
    !state.voiceSupported.supported
      ? el('p', { class: 'tiny mt-8', text: state.voiceSupported.message })
      : el('p', { class: 'tiny mt-8', text: 'پیامک بانکی و صوت روی خود گوشی پردازش می‌شوند؛ رمز پویا/OTP بلافاصله رد و پاک می‌شود.' }),
    el('div', { class: 'chips-row' }, DEFAULT_QUICK_CHIPS.map((c) => el('button', {
      class: 'chip',
      text: `+ ${c.label}`,
      onClick: () => {
        state.drafts = [{
          scope: c.scope,
          type: 'expense',
          amount: c.amount,
          category: c.category,
          description: c.label,
          date: todayTehranIso(),
          splitMode: 'equal',
          payerSharePercent: 50,
          source: 'manual',
          needsLabel: false
        }, ...state.drafts];
        showToast(`پیش‌نویس «${c.label}» اضافه شد.`);
        render();
      }
    })))
  ]);
  wrap.appendChild(quickCard);

  // OTP blocked security banner
  if (state.otpBlockedCount > 0) {
    wrap.appendChild(el('div', { class: 'banner card-coral' }, [
      el('span', { text: `${formatNumberFa(state.otpBlockedCount)} پیامک رمز پویا/OTP شناسایی شد و برای امنیت تو کاملاً نادیده گرفته و پاک شد.` }),
      el('button', { class: 'btn btn-sm', text: 'باشه', onClick: () => { state.otpBlockedCount = 0; render(); } })
    ]));
  }

  // Auto-detected bank balance suggestion banner
  if (state.detectedSmsBalance) {
    wrap.appendChild(el('div', { class: 'banner card-sky-soft' }, [
      el('span', { text: `مانده پیامک بانکی تشخیص داده شد: ${formatToman(state.detectedSmsBalance.amountToman)}` }),
      el('button', {
        class: 'btn btn-sm btn-dark',
        text: 'تطبیق موجودی',
        onClick: async () => {
          const res = await callApi('reconcileBalance', {
            currentBalance: state.detectedSmsBalance.amountToman,
            date: state.detectedSmsBalance.dateIso,
            recordAdjustment: true,
            note: 'تطبیق خودکار از مانده پیامک'
          });
          if (res?.status === 'success') {
            state.reconcileResult = res;
            state.detectedSmsBalance = null;
            showToast('موجودی با مانده پیامک تطبیق داده شد.');
            await loadAllData();
          } else {
            showToast(res?.message || 'خطا در تطبیق موجودی', true);
          }
        }
      })
    ]));
  }

  // 4. Draft Preview List (NEVER commits without user confirmation!)
  if (state.drafts.length > 0) {
    const draftCard = el('div', { class: 'card card-mint-soft' }, [
      el('div', { class: 'card-header' }, [
        el('h2', { class: 'card-title', text: `پیش‌نویس‌های آماده تایید (${formatNumberFa(state.drafts.length)})` }),
        el('button', {
          class: 'btn btn-sm',
          text: 'پاک کردن همه',
          onClick: () => { state.drafts = []; render(); }
        })
      ]),
      el('div', { class: 'list' }, state.drafts.map((d, idx) => {
        const amtInput = el('input', {
          type: 'text',
          value: String(d.amount),
          onInput: (e) => {
            const n = parseNumericInput(e.target.value);
            if (n !== null) state.drafts[idx].amount = n;
          }
        });
        const descInput = el('input', {
          type: 'text',
          value: d.description || '',
          placeholder: 'عنوان کوتاه...',
          onInput: (e) => {
            state.drafts[idx].description = e.target.value;
            state.drafts[idx].needsLabel = !e.target.value.trim();
          }
        });
        const catSelect = el('select', {
          onChange: (e) => { state.drafts[idx].category = e.target.value; }
        }, (d.type === 'income'
          ? ['حقوق', 'پروژه', 'درآمد متفرقه', ...TOGHROOL_CATEGORIES]
          : TOGHROOL_CATEGORIES
        ).map((c) => el('option', { value: c, selected: c === d.category ? 'selected' : false, text: c })));
        const scopeSelect = el('select', {
          onChange: (e) => { state.drafts[idx].scope = e.target.value; }
        }, [
          el('option', { value: 'personal', selected: d.scope === 'personal' ? 'selected' : false, text: 'شخصی (محرمانه)' }),
          el('option', { value: 'shared', selected: d.scope === 'shared' ? 'selected' : false, text: 'مشترک (۵۰/۵۰)' })
        ]);
        const typeSelect = el('select', {
          onChange: (e) => { state.drafts[idx].type = e.target.value; }
        }, [
          el('option', { value: 'expense', selected: d.type === 'expense' ? 'selected' : false, text: 'هزینه' }),
          el('option', { value: 'income', selected: d.type === 'income' ? 'selected' : false, text: 'درآمد' })
        ]);

        return el('div', { class: 'item-row' }, [
          el('div', { class: 'item-top' }, [
            el('div', { class: 'item-main' }, [
              el('span', { class: `pill ${d.type === 'income' ? 'pill-mint' : 'pill-amber'}`, text: d.type === 'income' ? 'واریز' : 'برداشت' }),
              ' ',
              el('span', { class: 'tiny', text: `${formatPersianDate(d.date)}${d.currencyNote ? ` • ${d.currencyNote}` : ''}` })
            ]),
            el('button', {
              class: 'btn btn-sm btn-danger',
              text: 'حذف',
              onClick: () => { state.drafts.splice(idx, 1); render(); }
            })
          ]),
          el('div', { class: 'form-grid' }, [
            el('div', { class: 'field' }, [el('label', { text: 'مبلغ (تومان)' }), amtInput]),
            el('div', { class: 'field' }, [el('label', { text: 'نوع' }), typeSelect]),
            el('div', { class: 'field' }, [el('label', { text: 'عنوان' }), descInput]),
            el('div', { class: 'field' }, [el('label', { text: 'دسته‌بندی' }), catSelect]),
            el('div', { class: 'field' }, [el('label', { text: 'دفترچه' }), scopeSelect])
          ])
        ]);
      })),
      el('button', {
        class: 'btn btn-dark btn-block mt-12',
        text: `تایید و ثبت همه (${formatNumberFa(state.drafts.length)} مورد)`,
        onClick: handleConfirmAllDrafts
      })
    ]);
    wrap.appendChild(draftCard);
  }

  // 5. Balance Check Card (Anti-Forgotten Mode!)
  const balInput = el('input', {
    type: 'text',
    inputmode: 'numeric',
    placeholder: 'موجودی فعلی کارت به تومان (مثال: 12500000)',
    value: state.reconcileInput,
    onInput: (e) => { state.reconcileInput = e.target.value; }
  });
  const adjCheck = el('input', {
    type: 'checkbox',
    checked: state.reconcileRecordAdj,
    onChange: (e) => { state.reconcileRecordAdj = e.target.checked; }
  });

  const recCard = el('div', { class: 'card' }, [
    el('div', { class: 'card-header' }, [
      el('h2', { class: 'card-title', text: 'تطبیق موجودی (ضد فراموشی)' }),
      el('span', { class: 'tiny', text: ov?.settings?.lastBalanceDate ? `آخرین: ${formatShortPersianDate(ov.settings.lastBalanceDate)}` : 'هنوز تنظیم نشده' })
    ]),
    el('p', { class: 'muted', text: 'فقط موجودی الان کارتت را بزن؛ اختلاف با تراکنش‌های ثبت‌شده به‌عنوان «خرج ثبت‌نشده» محاسبه می‌شود.' }),
    el('div', { class: 'stack-sm mt-8' }, [
      balInput,
      el('label', { class: 'checkbox-row' }, [adjCheck, 'ثبت خودکار اختلاف به‌عنوان تراکنش تعدیل']),
      el('button', {
        class: 'btn btn-mint',
        text: 'ثبت و محاسبه اختلاف',
        onClick: async () => {
          const val = parseNumericInput(state.reconcileInput);
          if (val === null) {
            showToast('موجودی معتبر وارد کن.', true);
            return;
          }
          const res = await callApi('reconcileBalance', {
            currentBalance: val,
            date: todayTehranIso(),
            recordAdjustment: state.reconcileRecordAdj,
            note: 'تطبیق موجودی (خرج ثبت‌نشده)'
          });
          if (res?.status === 'success') {
            state.reconcileResult = res;
            showToast(res.isBaseline ? 'موجودی پایه ثبت شد.' : 'تطبیق موجودی انجام شد.');
            await loadAllData();
          } else {
            showToast(res?.message || 'خطا در تطبیق موجودی', true);
          }
        }
      })
    ]),
    state.reconcileResult ? el('div', { class: 'card-soft mt-8' }, [
      state.reconcileResult.isBaseline
        ? el('div', { class: 'muted', text: `موجودی پایه ذخیره شد: ${formatToman(state.reconcileResult.currentBalance)}` })
        : el('div', { class: 'muted', text: `انتظار قبلی: ${formatToman(state.reconcileResult.expectedBalance)} | موجودی واقعی: ${formatToman(state.reconcileResult.currentBalance)} | اختلاف (${state.reconcileResult.untrackedKind === 'expense' ? 'خرج ثبت‌نشده' : state.reconcileResult.untrackedKind === 'income' ? 'واریز ثبت‌نشده' : 'بدون اختلاف'}): ${formatToman(Math.abs(state.reconcileResult.untrackedDifference))}` })
    ]) : null
  ]);
  wrap.appendChild(recCard);

  return wrap;
}

function renderInboxTab() {
  const wrap = el('div', { class: 'stack-sm' });
  const allUnlabeled = [
    ...(state.unlabeled.personal || []),
    ...(state.unlabeled.shared || [])
  ];

  const inboxCard = el('div', { class: 'card' }, [
    el('div', { class: 'card-header' }, [
      el('h2', { class: 'card-title', text: 'صندوق تراکنش‌های بی‌نام' }),
      el('span', { class: 'pill pill-amber', text: formatNumberFa(allUnlabeled.length) })
    ]),
    allUnlabeled.length === 0
      ? el('p', { class: 'muted', text: 'عالی! هیچ تراکنش بی‌نامی نداری.' })
      : el('div', { class: 'list' }, allUnlabeled.map((tx) => {
          const descInput = el('input', { type: 'text', value: tx.description || '', placeholder: 'این پول برای چی بوده؟' });
          const catSelect = el('select', null, TOGHROOL_CATEGORIES.map((c) => el('option', { value: c, selected: c === tx.category ? 'selected' : false, text: c })));
          const matchInput = el('input', { type: 'text', value: tx.description || '', placeholder: 'کلید یادگیری (مثلاً نانوایی یا ۴ رقم آخر)' });
          const rememberCheck = el('input', { type: 'checkbox', checked: true });

          return el('div', { class: 'item-row' }, [
            el('div', { class: 'item-top' }, [
              el('div', { class: 'item-main' }, [
                el('span', { class: 'pill', text: tx.scope === 'shared' ? 'مشترک' : 'شخصی' }),
                ' ',
                el('span', { class: 'tiny', text: formatPersianDate(tx.date) })
              ]),
              el('span', { class: `item-amt ${tx.type}`, text: formatToman(tx.amount) })
            ]),
            el('div', { class: 'form-grid' }, [
              el('div', { class: 'field' }, [el('label', { text: 'عنوان' }), descInput]),
              el('div', { class: 'field' }, [el('label', { text: 'دسته‌بندی' }), catSelect])
            ]),
            el('div', { class: 'field' }, [el('label', { text: 'کلیدواژه برای یادگیری دفعات بعد (هش می‌شود)' }), matchInput]),
            el('label', { class: 'checkbox-row' }, [rememberCheck, 'یادت بمونه برای دفعه بعد']),
            el('button', {
              class: 'btn btn-mint btn-sm',
              text: 'ذخیره برچسب',
              onClick: async () => {
                const res = await callApi('labelTransaction', {
                  id: tx.id,
                  scope: tx.scope,
                  category: catSelect.value,
                  description: descInput.value.trim(),
                  rememberRule: rememberCheck.checked,
                  matchKey: matchInput.value.trim(),
                  matchDisplay: matchInput.value.trim()
                });
                if (res?.status === 'success') {
                  showToast('برچسب ذخیره شد.');
                  await loadAllData();
                } else {
                  showToast(res?.message || 'خطا در ذخیره برچسب', true);
                }
              }
            })
          ]);
        }))
  ]);
  wrap.appendChild(inboxCard);

  // Merchant Rules Manager
  const mKey = el('input', { type: 'text', placeholder: 'کلید تطبیق (مثلاً اسنپ یا ****4512)' });
  const mLabel = el('input', { type: 'text', placeholder: 'برچسب نمایشی' });
  const mCat = el('select', null, TOGHROOL_CATEGORIES.map((c) => el('option', { value: c, text: c })));
  const mScope = el('select', null, [
    el('option', { value: 'personal', text: 'شخصی' }),
    el('option', { value: 'shared', text: 'مشترک' })
  ]);

  wrap.appendChild(el('div', { class: 'card' }, [
    el('div', { class: 'card-header' }, [
      el('h2', { class: 'card-title', text: 'حافظه فروشنده / قوانین خودکار' }),
      el('span', { class: 'pill', text: `${formatNumberFa(state.rules.length)} قانون` })
    ]),
    el('div', { class: 'form-grid' }, [
      el('div', { class: 'field' }, [el('label', { text: 'کلید تطبیق' }), mKey]),
      el('div', { class: 'field' }, [el('label', { text: 'عنوان' }), mLabel]),
      el('div', { class: 'field' }, [el('label', { text: 'دسته‌بندی' }), mCat]),
      el('div', { class: 'field' }, [el('label', { text: 'دفترچه' }), mScope])
    ]),
    el('button', {
      class: 'btn btn-dark btn-sm mt-8',
      text: 'افزودن قانون',
      onClick: async () => {
        const res = await callApi('saveMerchantRule', {
          matchKey: mKey.value.trim(),
          matchDisplay: mKey.value.trim(),
          label: mLabel.value.trim(),
          category: mCat.value,
          defaultScope: mScope.value
        });
        if (res?.status === 'success') {
          showToast('قانون ذخیره شد.');
          await loadAllData();
        } else {
          showToast(res?.message || 'خطا در ذخیره قانون', true);
        }
      }
    }),
    el('div', { class: 'divider' }),
    state.rules.length === 0
      ? el('p', { class: 'muted', text: 'هنوز قانونی یاد نگرفته‌ام. با برچسب زدن تراکنش‌ها خودکار پر می‌شود.' })
      : el('div', { class: 'list' }, state.rules.map((r) => el('div', { class: 'item-row' }, [
          el('div', { class: 'item-top' }, [
            el('div', { class: 'item-main' }, [
              el('p', { class: 'item-title', text: `${r.matchDisplay} → ${r.label}` }),
              el('span', { class: 'tiny', text: `${r.category} • ${r.defaultScope === 'shared' ? 'مشترک' : 'شخصی'} • ${formatNumberFa(r.hitCount)} بار استفاده` })
            ]),
            el('button', {
              class: 'btn btn-sm btn-danger',
              text: 'حذف',
              onClick: async () => {
                const res = await callApi('deleteMerchantRule', { id: r.id });
                if (res?.status === 'success') {
                  showToast('قانون حذف شد.');
                  await loadAllData();
                }
              }
            })
          ])
        ])))
  ]));

  return wrap;
}

function renderPlanTab() {
  const wrap = el('div', { class: 'stack-sm' });
  const goals = state.overview?.goalPacing || [];
  const usdRate = parseNumericInput(state.manualUsdRate);
  const goldRate = parseNumericInput(state.manualGoldRate);

  // 1. Goal Pacing + Optional manual USD/Gold equivalent
  const goalCard = el('div', { class: 'card' }, [
    el('div', { class: 'card-header' }, [
      el('h2', { class: 'card-title', text: 'ریتم قلک‌های مشترک (Goal Pacing)' }),
      el('span', { class: 'pill pill-lavender-soft', text: `${formatNumberFa(goals.length)} قلک` })
    ]),
    el('div', { class: 'form-grid' }, [
      el('div', { class: 'field' }, [
        el('label', { text: 'نرخ دلار اختیاری (تومان)' }),
        el('input', {
          type: 'text',
          inputmode: 'numeric',
          placeholder: 'مثلاً 85000',
          value: state.manualUsdRate,
          onInput: (e) => { state.manualUsdRate = e.target.value; }
        })
      ]),
      el('div', { class: 'field' }, [
        el('label', { text: 'نرخ هر گرم طلای ۱۸ (تومان)' }),
        el('input', {
          type: 'text',
          inputmode: 'numeric',
          placeholder: 'مثلاً 6500000',
          value: state.manualGoldRate,
          onInput: (e) => { state.manualGoldRate = e.target.value; }
        })
      ])
    ]),
    el('button', { class: 'btn btn-sm mt-8', text: 'بروزرسانی معادل‌ها', onClick: () => render() }),
    el('div', { class: 'divider' }),
    goals.length === 0
      ? el('p', { class: 'muted', text: 'هنوز قلک مشترکی در اپ اصلی ثبت نشده است.' })
      : el('div', { class: 'list' }, goals.map((g) => {
          const statusMap = {
            completed: { label: 'تکمیل‌شده', cls: 'pill-mint' },
            on_track: { label: 'روی برنامه', cls: 'pill-mint' },
            behind: { label: 'عقب از برنامه', cls: 'pill-amber' },
            overdue: { label: 'سررسید گذشته', cls: 'pill-danger' },
            no_target_date: { label: 'بدون تاریخ هدف', cls: '' }
          };
          const st = statusMap[g.status] || statusMap.no_target_date;
          const eqParts = [];
          if (usdRate && usdRate > 0) eqParts.push(`≈ $${toPersianDigits((g.targetAmount / usdRate).toFixed(0))}`);
          if (goldRate && goldRate > 0) eqParts.push(`≈ ${toPersianDigits((g.targetAmount / goldRate).toFixed(2))} گرم طلا`);

          return el('div', { class: 'item-row' }, [
            el('div', { class: 'item-top' }, [
              el('p', { class: 'item-title', text: `${g.emoji || '🐷'} ${g.title}` }),
              el('span', { class: `pill ${st.cls}`, text: st.label })
            ]),
            el('div', { class: 'tiny', text: `${formatToman(g.currentAmount)} از ${formatToman(g.targetAmount)} (${formatNumberFa(g.progressPct)}٪)${eqParts.length ? ` • ${eqParts.join(' | ')}` : ''}` }),
            el('div', { class: 'progress-track' }, [
              el('div', { class: `progress-fill ${g.status === 'behind' || g.status === 'overdue' ? 'amber' : ''}`, style: `width: ${g.progressPct}%` })
            ]),
            g.requiredPerPartnerWeekly
              ? el('div', { class: 'muted mt-8', text: `برای رسیدن به موقع (${formatNumberFa(g.daysLeft)} روز مانده): هر نفر هفته‌ای ${formatToman(g.requiredPerPartnerWeekly)}` })
              : null
          ]);
        }))
  ]);
  wrap.appendChild(goalCard);

  // 2. Payday Split Calculator
  const s = state.overview?.summary;
  const incomeInputVal = parseNumericInput(state.paydayIncomeInput || String(state.overview?.settings?.fixedMonthlyIncome || ''));
  const billsAmt = s?.unpaidBills?.totalUnpaid || 0;
  const savingsAmt = state.overview?.settings?.plannedMonthlySavings || 0;
  const reserveAmt = state.overview?.settings?.emergencyReserve || 0;
  const freePool = incomeInputVal !== null ? (incomeInputVal - billsAmt - savingsAmt - reserveAmt) : null;

  wrap.appendChild(el('div', { class: 'card' }, [
    el('div', { class: 'card-header' }, [
      el('h2', { class: 'card-title', text: 'تقسیم هوشمند حقوق (Payday Split)' }),
      el('span', { class: 'pill pill-lemon', text: '۱-کلیکی' })
    ]),
    el('div', { class: 'field' }, [
      el('label', { text: 'درآمد/حقوق این دوره (تومان)' }),
      el('input', {
        type: 'text',
        inputmode: 'numeric',
        placeholder: 'مثال: 35000000',
        value: state.paydayIncomeInput || (state.overview?.settings?.fixedMonthlyIncome ? String(state.overview.settings.fixedMonthlyIncome) : ''),
        onInput: (e) => { state.paydayIncomeInput = e.target.value; }
      })
    ]),
    el('button', { class: 'btn btn-sm btn-dark mt-8', text: 'محاسبه پاکت‌ها', onClick: () => render() }),
    freePool !== null ? el('div', { class: 'kpi-grid-2 mt-12' }, [
      el('div', { class: 'kpi-box' }, [el('span', { class: 'kpi-label', text: 'اقساط و قبوض' }), el('span', { class: 'kpi-value', text: formatCompactToman(billsAmt) })]),
      el('div', { class: 'kpi-box' }, [el('span', { class: 'kpi-label', text: 'قلک و پس‌انداز' }), el('span', { class: 'kpi-value', text: formatCompactToman(savingsAmt) })]),
      el('div', { class: 'kpi-box' }, [el('span', { class: 'kpi-label', text: 'ذخیره اضطراری' }), el('span', { class: 'kpi-value', text: formatCompactToman(reserveAmt) })]),
      el('div', { class: 'kpi-box' }, [el('span', { class: 'kpi-label', text: 'آزاد برای خرج ماه' }), el('span', { class: 'kpi-value', text: formatCompactToman(freePool) })])
    ]) : null
  ]));

  // 3. Wishlist Purchase Simulator
  const simAmtInput = el('input', {
    type: 'text',
    inputmode: 'numeric',
    placeholder: 'مبلغ خرید احتمالی (تومان)',
    value: state.simAmount,
    onInput: (e) => { state.simAmount = e.target.value; }
  });
  const simScopeSel = el('select', {
    onChange: (e) => { state.simScope = e.target.value; }
  }, [
    el('option', { value: 'personal', selected: state.simScope === 'personal' ? 'selected' : false, text: '۱۰۰٪ خودم' }),
    el('option', { value: 'shared', selected: state.simScope === 'shared' ? 'selected' : false, text: 'مشترک (۵۰/۵۰)' })
  ]);

  wrap.appendChild(el('div', { class: 'card' }, [
    el('h2', { class: 'card-title', text: 'شبیه‌ساز خرید قبل از خرج (ویش‌لیست)' }),
    el('div', { class: 'form-grid mt-8' }, [
      el('div', { class: 'field' }, [el('label', { text: 'قیمت' }), simAmtInput]),
      el('div', { class: 'field' }, [el('label', { text: 'سهم پرداخت' }), simScopeSel])
    ]),
    el('button', {
      class: 'btn btn-sky btn-sm mt-8',
      text: 'بررسی اثر روی بودجه و قلک‌ها',
      onClick: async () => {
        const amt = parseNumericInput(state.simAmount);
        if (!amt) { showToast('مبلغ معتبری وارد کن.', true); return; }
        const res = await callApi('simulateWishlistPurchase', {
          amount: amt,
          scope: state.simScope,
          payerSharePercent: state.simScope === 'shared' ? 50 : 100
        });
        if (res?.status === 'success') {
          state.simResult = res;
          render();
        } else {
          showToast(res?.message || 'خطا در شبیه‌سازی', true);
        }
      }
    }),
    state.simResult ? el('div', { class: `card-soft mt-8 ${state.simResult.wouldGoNegative ? 'card-coral' : 'card-mint-soft'}` }, [
      el('div', { class: 'muted', text: `سهم تو: ${formatToman(state.simResult.yourShareCost)} | قابل خرج روزانه: از ${formatToman(state.simResult.safeToSpendDailyBefore)} می‌رسد به ${formatToman(state.simResult.safeToSpendDailyAfter)}` }),
      state.simResult.wouldGoNegative
        ? el('div', { class: 'tiny mt-8', text: 'هشدار: این خرید قابل خرج امن دوره را منفی می‌کند!' })
        : null,
      ...(state.simResult.goalsImpact || []).map((gi) => el('div', {
        class: 'tiny mt-8',
        text: `قلک «${gi.title}»: ${gi.estimatedDelayWeeks !== null ? `حدود ${toPersianDigits(gi.estimatedDelayWeeks)} هفته عقب می‌افتد` : 'بدون روند اخیر برای برآورد'}`
      }))
    ]) : null
  ]));

  // 4. Smart Budget Suggestions
  wrap.appendChild(el('div', { class: 'card' }, [
    el('h2', { class: 'card-title', text: 'پیشنهاد تعدیل بودجه (میانگین ۹۰ روز)' }),
    state.suggestions.length === 0
      ? el('p', { class: 'muted mt-8', text: 'بودجه‌ات متعادل است یا هنوز سابقه کافی ثبت نشده.' })
      : el('div', { class: 'list mt-8' }, state.suggestions.map((sg) => el('div', { class: 'item-row' }, [
          el('div', { class: 'item-top' }, [
            el('span', { class: 'item-title', text: sg.category }),
            el('span', { class: `pill ${sg.action === 'increase' ? 'pill-amber' : 'pill-mint'}`, text: sg.action === 'increase' ? 'افزایش سقف' : sg.action === 'decrease' ? 'کاهش سقف' : 'تنظیم سقف' })
          ]),
          el('span', { class: 'tiny', text: `میانگین واقعی: ${formatToman(sg.avgMonthlySpent)} | فعلی: ${formatToman(sg.currentLimit)} | پیشنهادی: ${formatToman(sg.suggestedLimit)}` })
        ])))
  ]));

  return wrap;
}

function renderSettingsTab() {
  const wrap = el('div', { class: 'stack-sm' });
  const st = state.overview?.settings || {};

  // 1. Offline Voice Model Manager
  const voiceCard = el('div', { class: 'card' }, [
    el('div', { class: 'card-header' }, [
      el('h2', { class: 'card-title', text: 'مدل آفلاین وویس فارسی (Vosk)' }),
      el('span', { class: `pill ${state.voiceCached ? 'pill-mint' : ''}`, text: state.voiceCached ? 'نصب‌شده روی گوشی' : 'نصب‌نشده' })
    ]),
    !state.voiceSupported.supported
      ? el('p', { class: 'muted', text: state.voiceSupported.message })
      : el('div', { class: 'stack-sm' }, [
          el('p', { class: 'muted', text: `حجم یک‌باره: حدود ${formatNumberFa(EXPECTED_MODEL_SIZE_MB)} مگابایت. مستقیم از سرور طغرل (بدون نیاز به فیلترشکن) دانلود، با SHA-256 تایید امنیتی و فقط در حافظه گوشی ذخیره می‌شود. صدا هیچ‌وقت از گوشی خارج نمی‌شود.` }),
          state.voiceDownloading ? el('div', null, [
            el('div', { class: 'tiny', text: state.voiceProgressStage === 'verifying' ? 'در حال بررسی امضای امنیتی SHA-256...' : `در حال دانلود... ${formatNumberFa(state.voiceProgressPct)}٪` }),
            el('div', { class: 'progress-track' }, [el('div', { class: 'progress-fill sky', style: `width: ${state.voiceProgressPct}%` })])
          ]) : null,
          el('label', { class: 'checkbox-row' }, [
            el('input', {
              type: 'checkbox',
              checked: state.voiceGrammar,
              onChange: (e) => { state.voiceGrammar = e.target.checked; }
            }),
            'محدودسازی واژگان مالی (دقت بالاتر و خطای کمتر)'
          ]),
          el('div', { class: 'action-row' }, [
            el('button', {
              class: 'btn btn-dark',
              disabled: state.voiceDownloading,
              text: state.voiceCached ? 'بروزرسانی / تایید مجدد مدل' : 'دانلود یک‌باره مدل آفلاین',
              onClick: handleDownloadVoiceModel
            }),
            isVoiceModelLoadedInRam() ? el('button', {
              class: 'btn btn-sm',
              text: 'آزادسازی RAM',
              onClick: () => { releaseModelFromRam(); showToast('حافظه مدل آزاد شد.'); render(); }
            }) : null,
            state.voiceCached ? el('button', {
              class: 'btn btn-danger btn-sm',
              text: 'حذف مدل از گوشی',
              onClick: async () => {
                await deleteCachedModel();
                state.voiceCached = false;
                showToast('مدل آفلاین حذف شد.');
                render();
              }
            }) : null
          ])
        ])
  ]);
  wrap.appendChild(voiceCard);

  // 2. Planning Settings
  const dayIn = el('input', { type: 'number', min: 1, max: 31, value: String(st.paydayDay ?? 1) });
  const calSel = el('select', null, [
    el('option', { value: 'jalali', selected: (st.paydayCalendar || 'jalali') === 'jalali' ? 'selected' : false, text: 'تقویم شمسی' }),
    el('option', { value: 'gregorian', selected: st.paydayCalendar === 'gregorian' ? 'selected' : false, text: 'تقویم میلادی' })
  ]);
  const modeSel = el('select', null, [
    el('option', { value: 'fixed', selected: (st.incomeMode || 'fixed') === 'fixed' ? 'selected' : false, text: 'درآمد ثابت (حقوقی)' }),
    el('option', { value: 'variable', selected: st.incomeMode === 'variable' ? 'selected' : false, text: 'درآمد متغیر (فریلنسری)' })
  ]);
  const incIn = el('input', { type: 'text', inputmode: 'numeric', value: String(st.fixedMonthlyIncome ?? 0) });
  const savIn = el('input', { type: 'text', inputmode: 'numeric', value: String(st.plannedMonthlySavings ?? 0) });
  const resIn = el('input', { type: 'text', inputmode: 'numeric', value: String(st.emergencyReserve ?? 0) });
  const digCheck = el('input', { type: 'checkbox', checked: st.digestEnabled !== false });
  const digHour = el('input', { type: 'number', min: 0, max: 23, value: String(st.digestHour ?? 21) });

  wrap.appendChild(el('div', { class: 'card' }, [
    el('h2', { class: 'card-title', text: 'تنظیمات چرخه حقوق و یادآور شبانه' }),
    el('div', { class: 'form-grid mt-8' }, [
      el('div', { class: 'field' }, [el('label', { text: 'روز واریز حقوق (۱ تا ۳۱)' }), dayIn]),
      el('div', { class: 'field' }, [el('label', { text: 'تقویم چرخه' }), calSel]),
      el('div', { class: 'field' }, [el('label', { text: 'نوع درآمد' }), modeSel]),
      el('div', { class: 'field' }, [el('label', { text: 'درآمد ثابت ماهانه (تومان)' }), incIn]),
      el('div', { class: 'field' }, [el('label', { text: 'پس‌انداز هدف ماهانه' }), savIn]),
      el('div', { class: 'field' }, [el('label', { text: 'ذخیره اضطراری (دست‌نخورده)' }), resIn]),
      el('div', { class: 'field' }, [el('label', { text: 'ساعت جمع‌بندی شبانه (۰ تا ۲۳)' }), digHour])
    ]),
    el('label', { class: 'checkbox-row mt-8' }, [digCheck, 'فعال بودن یادآور جمع‌بندی شبانه']),
    el('button', {
      class: 'btn btn-dark btn-block mt-12',
      text: 'ذخیره تنظیمات',
      onClick: async () => {
        const res = await callApi('saveFinanceSettings', {
          settings: {
            paydayDay: Number(dayIn.value) || 1,
            paydayCalendar: calSel.value,
            incomeMode: modeSel.value,
            fixedMonthlyIncome: parseNumericInput(incIn.value) ?? 0,
            plannedMonthlySavings: parseNumericInput(savIn.value) ?? 0,
            emergencyReserve: parseNumericInput(resIn.value) ?? 0,
            digestEnabled: digCheck.checked,
            digestHour: Number(digHour.value) || 21
          }
        });
        if (res?.status === 'success') {
          showToast('تنظیمات مالی ذخیره شد.');
          await loadAllData();
        } else {
          showToast(res?.message || 'خطا در ذخیره تنظیمات', true);
        }
      }
    })
  ]));

  wrap.appendChild(el('div', { class: 'card' }, [
    el('div', { class: 'action-row' }, [
      el('a', { href: '/', class: 'btn btn-mint', text: 'بازگشت به اپ اصلی طغرل' }),
      el('button', {
        class: 'btn btn-danger',
        text: 'خروج از حساب',
        onClick: () => {
          releaseModelFromRam();
          setAuthToken(null);
          state.loggedIn = false;
          render();
        }
      })
    ])
  ]));

  return wrap;
}

function render() {
  const root = document.getElementById('app');
  if (!root) return;
  root.replaceChildren();

  if (!state.loggedIn) {
    root.appendChild(renderLoginView());
    return;
  }

  const shell = el('div', { class: 'app-shell' }, [
    el('header', { class: 'topbar' }, [
      el('div', { class: 'brand-group' }, [
        el('div', { class: 'brand-badge', text: 'ط' }),
        el('div', null, [
          el('h1', { class: 'brand-title', text: 'مالی هوشمند طغرل' }),
          el('p', { class: 'brand-sub', text: 'امن، کم‌مصرف، بدون نیاز به فیلترشکن' })
        ])
      ]),
      el('a', { href: '/', class: 'back-link', text: 'اپ اصلی' })
    ])
  ]);

  if (state.tab === 'home') shell.appendChild(renderHomeTab());
  else if (state.tab === 'inbox') shell.appendChild(renderInboxTab());
  else if (state.tab === 'plan') shell.appendChild(renderPlanTab());
  else shell.appendChild(renderSettingsTab());

  root.appendChild(shell);

  const inboxCount = state.unlabeled?.totalCount || 0;
  const nav = el('nav', { class: 'bottom-nav', 'aria-label': 'ناوبری مالی هوشمند' }, [
    el('button', { class: `nav-btn ${state.tab === 'home' ? 'active' : ''}`, text: 'امروز', onClick: () => { state.tab = 'home'; render(); } }),
    el('button', {
      class: `nav-btn ${state.tab === 'inbox' ? 'active' : ''}`,
      onClick: () => { state.tab = 'inbox'; render(); }
    }, ['صندوق', inboxCount > 0 ? el('span', { class: 'nav-badge', text: formatNumberFa(inboxCount) }) : null]),
    el('button', { class: `nav-btn ${state.tab === 'plan' ? 'active' : ''}`, text: 'برنامه', onClick: () => { state.tab = 'plan'; render(); } }),
    el('button', { class: `nav-btn ${state.tab === 'settings' ? 'active' : ''}`, text: 'تنظیمات', onClick: () => { state.tab = 'settings'; render(); } })
  ]);
  root.appendChild(nav);
}

window.addEventListener('sf:unauthorized', () => {
  state.loggedIn = false;
  showToast('نشست منقضی شده؛ دوباره وارد شو.', true);
  render();
});

// Boot
render();
if (state.loggedIn) {
  loadAllData().then(handleShareTargetParams);
} else {
  handleShareTargetParams();
}

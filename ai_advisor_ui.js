// ============================================================================
// نظام مصنع العاصمة — واجهة المستشار الذكي (Gemini AI Advisor UI — v295)
// ----------------------------------------------------------------------------
// - يفهم العامية المصرية والكلمات الشبيهة ويوجهك للشاشة المطلوبة بضغطة زر.
// - يراجع حساب أي عميل ويطابق الفواتير والدفعات والطبالي (حسب صلاحية المستخدم فقط).
// - رادار كشف أخطاء وتلاعب المخزن والحسابات (للشركاء فقط: عبد المنعم / وهدان).
// - يجهّز عروض الأسعار ويرسلها عبر واتساب (على واتسابك للمراجعة أولاً أو للعميل).
// - مفتاح Gemini محفوظ على السيرفر السحابي فقط (لا يظهر في الواجهة العامة أبداً).
// ============================================================================

let _aiAdvisorHistory = [];
let _aiAdvisorStatus = null;
let _aiAdvisorLoading = false;
let _aiAdvisorLastQuotationDraft = null;
let _aiAdvisorListening = false;
let _aiAdvisorRecognition = null;
let _aiLiveCallActive = false;
let _aiActiveAudioEl = null;
let _aiSharedAudioEl = null;
let _aiActiveBlobUrl = '';
let _aiLastVoiceEngineLabel = '';
let _aiAudioUnlocked = false;
let _aiIsSpeakingNow = false;
let _aiCapturedScreenCtx = null;
let _aiFloatingToastDismissed = false;
let _aiPendingImage = null;

function formatAiModelDisplayLabel(modelId) {
  const m = String(modelId || 'gemini-2.5-flash').trim();
  if (m === 'gemini-3.1-pro-preview') return 'Gemini 3.1 Pro';
  if (m === 'gemini-3-pro-preview') return 'Gemini 3 Pro';
  if (m === 'gemini-2.5-pro') return 'Gemini 2.5 Pro';
  if (m === 'gemini-3.8-flash') return 'Gemini 3.8 Flash';
  if (m === 'gemini-3.6-flash') return 'Gemini 3.6 Flash';
  if (m === 'gemini-2.5-flash') return 'Gemini 2.5 Flash';
  if (m === 'gemini-2.5-flash-lite') return 'Gemini 2.5 Flash-Lite';
  if (m === 'gemini-3.5-flash') return 'Gemini 3.5 Flash';
  if (m === 'gemini-3.5-flash-lite') return 'Gemini 3.5 Flash-Lite';
  if (m === 'gemini-2.0-flash') return 'Gemini 2.0 Flash';
  return m || 'Gemini AI';
}

const AI_TOOL_AR_LABELS = {
  get_monthly_operating_cost: 'التكلفة التشغيلية الشهرية',
  get_sales_and_pricing_analytics: 'تحليل المبيعات ومتوسط الأسعار',
  get_custody_or_treasury_ledger: 'كشف العهدة/الخزينة',
  get_production_and_efficiency: 'تحليل الإنتاج والكفاءة',
  get_client_statement: 'كشف حساب العميل',
  get_finished_stock: 'رصيد المخزن التام',
  get_banks_and_fx_balances: 'البنوك والعملة',
  get_workforce_and_timesheet: 'العمالة والتايم شيت',
  get_orders_and_dispatches: 'الطلبيات والتحميل',
  get_logs_and_containers: 'الجذوع والحاويات',
  get_day_activity_report: 'تقرير اليوم',
  run_audit_radar: 'رادار المراجعة',
  run_safe_readonly_query: 'استعلام برمجي معزول',
  propose_accounting_correction: 'مسودة تصحيح'
};

async function approveAndApplyAiCorrectionDraft(msgIdx, draftId) {
  if (typeof isFullAdmin !== 'function' || !isFullAdmin(currentUser)) {
    alert('⛔ تنفيذ التصحيحات المحاسبية مخصص للشركاء (عبد المنعم / وهدان) فقط.');
    return;
  }
  const msgObj = _aiAdvisorHistory[msgIdx];
  const draft = msgObj?.correctionDraft;
  if (!draft || draft.applied) return;
  if (!confirm(`⚠️ تأكيد اعتماد وتنفيذ التصحيح المحاسبي التالي:\n\n${draft.title}\n${draft.reason}\n\nهل تريد التنفيذ الآن وتسجيله في سجل المراجعة؟`)) {
    return;
  }
  const statusEl = document.getElementById(`ai-cor-status-${msgIdx}`);
  const btnEl = document.getElementById(`ai-cor-btn-${msgIdx}`);
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳ جاري التنفيذ والحفظ...'; }
  if (statusEl) { statusEl.style.display = 'block'; statusEl.style.color = '#0369a1'; statusEl.textContent = '⏳ جاري تطبيق التصحيح المعتمد ورفعه للسحابة...'; }
  try {
    let base = getAiAdvisorBridgeBaseUrl();
    if (!base) base = await refreshAiBridgeUrlFromFirebase();
    if (!base) throw new Error('السيرفر السحابي غير متصل حالياً.');
    const res = await fetch(`${base}/api/ai/apply-correction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: currentUser?.id || '', draftId })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'تعذر تنفيذ التصحيح');
    draft.applied = true;
    draft.appliedSummary = data.summary || 'تم التنفيذ بنجاح';
    if (statusEl) {
      statusEl.style.color = '#047857';
      statusEl.textContent = `✅ تم التنفيذ والحفظ بنجاح: ${draft.appliedSummary} — اعمل تحديث سريع للصفحة لرؤية الرقم الجديد فوراً.`;
    }
    if (btnEl) btnEl.textContent = '✅ تم الاعتماد والتنفيذ';
  } catch (err) {
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = '✅ اعتمد ونفّذ التصحيح الآن (للشركاء فقط)'; }
    if (statusEl) { statusEl.style.color = '#dc2626'; statusEl.textContent = `❌ ${err.message}`; }
  }
}

function compressImageFileForAiAdvisor(file) {
  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || '').startsWith('image/')) {
      return reject(new Error('يرجى اختيار ملف صورة (JPG / PNG / WebP).'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ملف الصورة غير صالح أو تالف.'));
      img.onload = () => {
        try {
          const maxDim = 1280;
          let w = img.naturalWidth || img.width || 800;
          let h = img.naturalHeight || img.height || 600;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          const commaIdx = dataUrl.indexOf(',');
          const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
          const sizeKb = Math.max(1, Math.round((base64.length * 3) / 4 / 1024));
          resolve({
            dataUrl,
            base64,
            mimeType: 'image/jpeg',
            fileName: String(file.name || 'screenshot.jpg').slice(0, 60),
            sizeKb,
            width: w,
            height: h
          });
        } catch (err) {
          reject(new Error('تعذر ضغط الصورة قبل الإرسال.'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function renderAiAdvisorPendingImagePreview() {
  const host = document.getElementById('ai-advisor-image-preview');
  if (!host) return;
  if (!_aiPendingImage) {
    host.style.display = 'none';
    host.innerHTML = '';
    return;
  }
  host.style.display = 'flex';
  host.innerHTML = `
    <img src="${_aiPendingImage.dataUrl}" alt="معاينة الصورة" style="width:52px;height:52px;object-fit:cover;border-radius:8px;border:1.5px solid #7c3aed;flex-shrink:0;" />
    <div style="flex:1;min-width:0;">
      <div style="font-weight:900;font-size:0.8rem;color:#5b21b6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        📷 ${escapeAiHtml(_aiPendingImage.fileName)} (${_aiPendingImage.sizeKb} KB)
      </div>
      <div style="font-size:0.73rem;color:var(--text-muted);font-weight:700;">
        اكتب سؤالك عن الصورة أو اضغط «إرسال» مباشرة ليقرأها Gemini ويطابقها مع المصنع
      </div>
    </div>
    <button type="button" class="btn btn-sm btn-outline" style="color:#dc2626;border-color:#fca5a5;font-weight:900;flex-shrink:0;" onclick="clearAiAdvisorPendingImage()">✕ إزالة</button>
  `;
}

function clearAiAdvisorPendingImage() {
  _aiPendingImage = null;
  const inp = document.getElementById('ai-advisor-image-input');
  if (inp) inp.value = '';
  renderAiAdvisorPendingImagePreview();
}

function triggerAiAdvisorImagePicker() {
  const inp = document.getElementById('ai-advisor-image-input');
  if (inp) inp.click();
}

async function handleAiAdvisorImageInputChange(ev) {
  const file = ev?.target?.files?.[0];
  if (!file) return;
  try {
    _aiPendingImage = await compressImageFileForAiAdvisor(file);
    renderAiAdvisorPendingImagePreview();
    setTimeout(() => document.getElementById('ai-advisor-text-input')?.focus(), 40);
  } catch (err) {
    alert(`⚠️ ${err.message || 'تعذر قراءة الصورة'}`);
  }
}

async function handleAiAdvisorPasteEvent(ev) {
  try {
    const items = ev?.clipboardData?.items;
    if (!items || !items.length) return;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it && it.kind === 'file' && String(it.type || '').startsWith('image/')) {
        const file = it.getAsFile();
        if (file) {
          ev.preventDefault();
          _aiPendingImage = await compressImageFileForAiAdvisor(file);
          renderAiAdvisorPendingImagePreview();
          return;
        }
      }
    }
  } catch (err) {
    console.warn('AI paste image error:', err);
  }
}

const _AI_SILENT_WAV_DATA_URI = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function unlockAiAdvisorAudioElement() {
  try {
    if (!_aiSharedAudioEl) {
      _aiSharedAudioEl = new Audio();
      _aiSharedAudioEl.preload = 'auto';
    }
    if (!_aiAudioUnlocked) {
      _aiSharedAudioEl.src = _AI_SILENT_WAV_DATA_URI;
      const p = _aiSharedAudioEl.play();
      if (p && typeof p.then === 'function') {
        p.then(() => { _aiAudioUnlocked = true; }).catch(() => {});
      } else {
        _aiAudioUnlocked = true;
      }
    }
  } catch (_) {}
}

function getAiAdvisorVoiceGender() {
  try {
    return localStorage.getItem('al_asimah_ai_voice_gender') === 'male' ? 'male' : 'female';
  } catch (_) {
    return 'female';
  }
}

function toggleAiAdvisorVoiceGender() {
  const next = getAiAdvisorVoiceGender() === 'male' ? 'female' : 'male';
  try { localStorage.setItem('al_asimah_ai_voice_gender', next); } catch (_) {}
  const btn = document.getElementById('ai-advisor-voice-gender-btn');
  if (btn) btn.textContent = next === 'male' ? '👨 صوت: شاكر' : '👩 صوت: سلمى';
}

function isAiAdvisorModalCurrentlyOpen() {
  return Boolean(document.getElementById('ai-advisor-messages-box'));
}

function captureCurrentScreenContextForAi() {
  try {
    const tab = typeof activeTab !== 'undefined' ? String(activeTab || '') : '';
    const modalRoot = document.getElementById('modal-root');
    const hasOtherOpenModal = Boolean(modalRoot && modalRoot.innerHTML.trim() && !isAiAdvisorModalCurrentlyOpen());
    const activeContainer = hasOtherOpenModal
      ? (modalRoot.querySelector('.modal-box') || modalRoot)
      : (document.querySelector('.content-container') || document.querySelector('main'));
    const titleEl = activeContainer ? (activeContainer.querySelector('.card-title, h1, h2, h3') || null) : null;
    const title = titleEl ? String(titleEl.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160) : tab;
    const rawTxt = activeContainer ? String(activeContainer.innerText || activeContainer.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 900) : '';
    _aiCapturedScreenCtx = {
      tab,
      isModalOpen: hasOtherOpenModal,
      title,
      snippet: rawTxt
    };
  } catch (_) {
    _aiCapturedScreenCtx = null;
  }
}

function stopAiAdvisorAudioAndMic(endLiveCall = false) {
  if (endLiveCall) _aiLiveCallActive = false;
  _aiIsSpeakingNow = false;
  try {
    if (_aiActiveAudioEl) {
      _aiActiveAudioEl.onended = null;
      _aiActiveAudioEl.onerror = null;
      _aiActiveAudioEl.pause();
      if (_aiActiveAudioEl !== _aiSharedAudioEl) {
        _aiActiveAudioEl.src = '';
      }
      _aiActiveAudioEl = null;
    }
  } catch (_) {}
  try {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  } catch (_) {}
  try {
    if (_aiAdvisorRecognition) {
      _aiAdvisorRecognition.onend = null;
      _aiAdvisorRecognition.stop();
    }
  } catch (_) {}
  _aiAdvisorListening = false;
  updateAiLiveCallUiState();
}

function updateAiLiveCallUiState() {
  const liveBtn = document.getElementById('ai-advisor-live-call-btn');
  const micBtn = document.getElementById('ai-advisor-mic-btn');
  const bar = document.getElementById('ai-live-call-banner');

  if (liveBtn) {
    if (_aiLiveCallActive) {
      liveBtn.style.background = '#dc2626';
      liveBtn.textContent = '🔴 إنهاء المكالمة اللايف';
    } else {
      liveBtn.style.background = 'linear-gradient(135deg,#16a34a,#047857)';
      liveBtn.textContent = '📞 مكالمة لايف';
    }
  }
  if (micBtn) {
    micBtn.textContent = _aiAdvisorListening ? '🔴 سامعك...' : '🎙️ تكلم';
  }
  if (bar) {
    if (_aiLiveCallActive) {
      bar.style.display = 'flex';
      const stTxt = _aiAdvisorLoading
        ? '🧠 بفكّر وبراجع بيانات المصنع...'
        : _aiIsSpeakingNow
          ? '🔊 المستشار بيتكلم معاك دلوقتي... (اضغط قاطع لو عايز تتكلم)'
          : _aiAdvisorListening
            ? '🎙️ المكالمة اللايف شغالة — أنا سامعك، اتفضل اتكلم بدون ضغط!'
            : '📞 جاري فتح الميكروفون للاستماع تلقائياً...';
      const span = document.getElementById('ai-live-call-status-text');
      if (span) span.textContent = stTxt;
    } else {
      bar.style.display = 'none';
    }
  }
  renderFloatingAiAdvisorWidget();
}

function startFloatingLiveCallDirectly() {
  if (!canCurrentUserAccessAiAdvisor(currentUser)) return;
  unlockAiAdvisorAudioElement();
  captureCurrentScreenContextForAi();
  if (typeof aiTtsEnabled !== 'undefined') aiTtsEnabled = true;
  _aiLiveCallActive = true;
  _aiFloatingToastDismissed = false;
  if (!_aiAdvisorStatus) fetchAiAdvisorStatus().catch(() => {});
  updateAiLiveCallUiState();
  startAiAdvisorSpeechRecognition();
}

const AI_FAB_POS_STORAGE_KEY = 'al_asimah_ai_fab_pos_v1';
let _aiFabJustDraggedAt = 0;

function loadSavedAiFabPos() {
  try {
    const raw = localStorage.getItem(AI_FAB_POS_STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (p && typeof p.left === 'number' && typeof p.top === 'number' && Number.isFinite(p.left) && Number.isFinite(p.top)) {
      return p;
    }
  } catch (_) {}
  return null;
}

function saveAiFabPos(left, top) {
  try {
    localStorage.setItem(AI_FAB_POS_STORAGE_KEY, JSON.stringify({ left: Math.round(left), top: Math.round(top) }));
  } catch (_) {}
}

function applyAiFabPosition(host, isSmallMob) {
  if (!host) return;
  const isChatTabOpen = (typeof activeTab !== 'undefined' && activeTab === 'chat');
  const saved = loadSavedAiFabPos();
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 768;
  // v331: On Chat tab, never allow default or bottom-left saved position to cover the green "إرسال" send button!
  const savedCoversChatSend = Boolean(saved && isChatTabOpen && saved.left < 270 && saved.top > (vh - 135));
  if (saved && !savedCoversChatSend) {
    const rect = host.getBoundingClientRect();
    const w = Math.max(rect.width || 180, 120);
    const h = Math.max(rect.height || 46, 40);
    const clampedLeft = Math.max(8, Math.min(vw - w - 8, saved.left));
    const clampedTop = Math.max(8, Math.min(vh - h - 8, saved.top));
    host.style.left = clampedLeft + 'px';
    host.style.top = clampedTop + 'px';
    host.style.bottom = 'auto';
    host.style.right = 'auto';
  } else {
    host.style.top = 'auto';
    host.style.right = 'auto';
    host.style.bottom = isChatTabOpen ? (isSmallMob ? '118px' : '112px') : (isSmallMob ? '10px' : '16px');
    host.style.left = isSmallMob ? '10px' : '16px';
  }
}

function bindAiFabDragHandlers(host) {
  if (!host || host.dataset.dragBound === '1') return;
  host.dataset.dragBound = '1';

  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;

  const onStart = (ev) => {
    const pt = ev.touches ? ev.touches[0] : ev;
    if (!pt) return;
    if (ev.button !== undefined && ev.button !== 0) return;
    // Allow dragging from anywhere inside the floating pill bar (buttons or drag handle)
    const rect = host.getBoundingClientRect();
    dragging = true;
    moved = false;
    startX = pt.clientX;
    startY = pt.clientY;
    origLeft = rect.left;
    origTop = rect.top;
  };

  const onMove = (ev) => {
    if (!dragging) return;
    const pt = ev.touches ? ev.touches[0] : ev;
    if (!pt) return;
    const dx = pt.clientX - startX;
    const dy = pt.clientY - startY;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    moved = true;
    if (ev.cancelable) ev.preventDefault();
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    const rect = host.getBoundingClientRect();
    const w = Math.max(rect.width || 180, 100);
    const h = Math.max(rect.height || 46, 36);
    const nextLeft = Math.max(8, Math.min(vw - w - 8, origLeft + dx));
    const nextTop = Math.max(8, Math.min(vh - h - 8, origTop + dy));
    host.style.left = nextLeft + 'px';
    host.style.top = nextTop + 'px';
    host.style.bottom = 'auto';
    host.style.right = 'auto';
  };

  const onEnd = () => {
    if (!dragging) return;
    dragging = false;
    if (moved) {
      _aiFabJustDraggedAt = Date.now();
      const rect = host.getBoundingClientRect();
      saveAiFabPos(rect.left, rect.top);
    }
  };

  host.addEventListener('mousedown', onStart, { passive: true });
  window.addEventListener('mousemove', onMove, { passive: false });
  window.addEventListener('mouseup', onEnd, { passive: true });
  host.addEventListener('touchstart', onStart, { passive: true });
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('touchend', onEnd, { passive: true });
  // Cancel accidental button click right after a drag gesture
  host.addEventListener('click', (ev) => {
    if (Date.now() - _aiFabJustDraggedAt < 350) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  }, true);
  window.addEventListener('resize', () => {
    try { applyAiFabPosition(host, window.innerWidth <= 640); } catch (_) {}
  });
}

function renderFloatingAiAdvisorWidget() {
  try {
    let host = document.getElementById('al-asimah-floating-ai-widget');
    if (typeof isEmbeddedWindowPaneMode === 'function' && isEmbeddedWindowPaneMode()) {
      if (host) host.style.display = 'none';
      return;
    }
    const canShow = typeof currentUser !== 'undefined' && currentUser && canCurrentUserAccessAiAdvisor(currentUser);
    if (!canShow) {
      if (host) host.style.display = 'none';
      return;
    }
    if (!host) {
      host = document.createElement('div');
      host.id = 'al-asimah-floating-ai-widget';
      host.style.cssText = 'position:fixed;bottom:16px;left:16px;z-index:10050;direction:rtl;display:flex;flex-direction:column;align-items:flex-end;gap:8px;max-width:min(380px,calc(100vw - 24px));pointer-events:none;touch-action:none;user-select:none;';
      document.body.appendChild(host);
    }
    bindAiFabDragHandlers(host);
    host.style.display = 'flex';

    const modalOpen = isAiAdvisorModalCurrentlyOpen();
    if (modalOpen) {
      host.innerHTML = '';
      return;
    }

    const isSmallMob = typeof window !== 'undefined' && window.innerWidth <= 640;

    if (_aiLiveCallActive) {
      const stTxt = _aiAdvisorLoading
        ? '🧠 بفكّر وبراجع البيانات...'
        : _aiIsSpeakingNow
          ? '🔊 المستشار بيتكلم...'
          : _aiAdvisorListening
            ? '🎙️ لايف شغال — سامعك!'
            : '📞 مستعد للاستماع...';
      const lastAssist = _aiAdvisorHistory.slice().reverse().find(m => m && m.role === 'assistant');
      const toastHtml = (lastAssist && !_aiFloatingToastDismissed) ? `
        <div style="pointer-events:auto;background:#ffffff;color:#0f172a;border:2px solid #7c3aed;border-radius:14px;padding:10px 12px;box-shadow:0 12px 32px rgba(15,23,42,0.22);font-size:0.82rem;line-height:1.55;max-height:220px;overflow-y:auto;width:100%;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
            <strong style="color:#5b21b6;font-size:0.78rem;">🤖 المستشار الذكي (يقرأ الشاشة الحالية)</strong>
            <button type="button" onclick="_aiFloatingToastDismissed=true;renderFloatingAiAdvisorWidget();" style="border:none;background:transparent;cursor:pointer;font-weight:900;color:#64748b;padding:0 4px;">✕</button>
          </div>
          <div>${formatAiReplyHtml(String(lastAssist.text || '').slice(0, 380))}</div>
          ${(Array.isArray(lastAssist.actions) && lastAssist.actions.length > 0) ? `
            <div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;">
              ${lastAssist.actions.map(act => `
                <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-weight:900;font-size:0.74rem;padding:4px 8px;border-radius:8px;" onclick="executeAiAdvisorNavigationAction('${escapeAiHtml(act.target || '')}')">
                  ${escapeAiHtml(act.label || 'فتح الشاشة')}
                </button>
              `).join('')}
            </div>
          ` : ''}
        </div>
      ` : '';

      host.innerHTML = `
        ${toastHtml}
        <div style="pointer-events:auto;cursor:grab;display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:linear-gradient(135deg,#065f46,#047857);color:#fff;padding:8px 12px;border-radius:999px;box-shadow:0 10px 28px rgba(4,120,87,0.42);border:2px solid #34d399;">
          <span title="اسحب لنقل الزر لأي مكان" style="cursor:grab;opacity:0.85;font-weight:900;font-size:0.9rem;padding:0 2px;">⠿</span>
          <span style="width:10px;height:10px;border-radius:50%;background:${_aiAdvisorListening ? '#ef4444' : '#4ade80'};display:inline-block;box-shadow:0 0 0 3px rgba(255,255,255,0.25);"></span>
          <span style="font-weight:900;font-size:0.8rem;white-space:nowrap;">${stTxt}</span>
          <button type="button" onclick="openGeminiAiAdvisorModal()" style="border:none;background:rgba(255,255,255,0.2);color:#fff;border-radius:999px;padding:4px 9px;font-weight:900;font-size:0.74rem;cursor:pointer;">💬 الشات</button>
          <button type="button" onclick="interruptAiAndListenNow()" style="border:none;background:#0284c7;color:#fff;border-radius:999px;padding:4px 9px;font-weight:900;font-size:0.74rem;cursor:pointer;">🎙️ قاطع</button>
          <button type="button" onclick="stopAiAdvisorAudioAndMic(true)" style="border:none;background:#dc2626;color:#fff;border-radius:999px;padding:4px 9px;font-weight:900;font-size:0.74rem;cursor:pointer;">🔴 إنهاء</button>
        </div>
      `;
      applyAiFabPosition(host, isSmallMob);
      return;
    }

    host.innerHTML = isSmallMob ? `
      <div style="pointer-events:auto;display:flex;align-items:center;gap:4px;opacity:0.95;cursor:grab;">
        <span title="اسحب لنقل الزر لأي مكان" style="display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,0.75);color:#fff;width:24px;height:32px;border-radius:999px;font-size:0.85rem;cursor:grab;border:1px solid rgba(255,255,255,0.35);">⠿</span>
        <button type="button" onclick="openGeminiAiAdvisorModal()" title="افتح المستشار الذكي (أو اسحب لنقل الزر)" style="display:flex;align-items:center;gap:4px;border:1.5px solid rgba(255,255,255,0.45);background:linear-gradient(135deg,#6d28d9,#7c3aed);color:#fff;padding:7px 11px;border-radius:999px;font-weight:900;font-size:0.74rem;cursor:pointer;box-shadow:0 6px 16px rgba(109,40,217,0.38);">
          <span style="font-size:0.95rem;">🤖</span>
          <span>المستشار</span>
        </button>
        <button type="button" onclick="startFloatingLiveCallDirectly()" title="مكالمة صوتية لايف" style="display:flex;align-items:center;justify-content:center;border:1.5px solid rgba(255,255,255,0.5);background:linear-gradient(135deg,#16a34a,#047857);color:#fff;width:36px;height:36px;border-radius:50%;font-weight:900;font-size:0.9rem;cursor:pointer;box-shadow:0 6px 16px rgba(22,163,74,0.36);">
          📞
        </button>
      </div>
    ` : `
      <div style="pointer-events:auto;display:flex;align-items:center;gap:4px;cursor:grab;">
        <span title="اسحب بالماوس لنقل الزر لأي مكان على الشاشة" style="display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,0.78);color:#fff;width:22px;height:32px;border-radius:999px;font-size:0.85rem;cursor:grab;border:1.5px solid rgba(255,255,255,0.35);box-shadow:0 4px 10px rgba(0,0,0,0.22);">⠿</span>
        <button type="button" onclick="openGeminiAiAdvisorModal()" title="افتح المستشار الذكي (أو اسحب لنقل الزر)" style="display:flex;align-items:center;gap:5px;border:1.5px solid rgba(255,255,255,0.45);background:linear-gradient(135deg,#6d28d9,#7c3aed);color:#fff;padding:6px 12px;border-radius:999px;font-weight:900;font-size:0.78rem;cursor:pointer;box-shadow:0 6px 18px rgba(109,40,217,0.38);">
          <span style="font-size:0.95rem;">🤖</span>
          <span>المستشار الذكي</span>
        </button>
        <button type="button" onclick="startFloatingLiveCallDirectly()" title="ابدأ مكالمة صوتية لايف مباشرة فوق هذه الشاشة" style="display:flex;align-items:center;gap:4px;border:1.5px solid rgba(255,255,255,0.5);background:linear-gradient(135deg,#16a34a,#047857);color:#fff;padding:6px 10px;border-radius:999px;font-weight:900;font-size:0.76rem;cursor:pointer;box-shadow:0 6px 18px rgba(22,163,74,0.35);">
          <span>📞</span>
          <span>لايف</span>
        </button>
      </div>
    `;
    applyAiFabPosition(host, isSmallMob);
  } catch (_) {}
}

const DEFAULT_AI_ADVISOR_ALLOWED_USERS = ['u-1', 'u-2', 'u-3', 'u-4'];

function getAiAdvisorAllowedUserIds() {
  if (Array.isArray(state?.factoryInfo?.aiAdvisorAllowedUsers)) {
    return Array.from(new Set(['u-1', 'u-2', ...state.factoryInfo.aiAdvisorAllowedUsers]));
  }
  if (Array.isArray(_aiAdvisorStatus?.allowedUserIds)) {
    return Array.from(new Set(['u-1', 'u-2', ..._aiAdvisorStatus.allowedUserIds]));
  }
  return DEFAULT_AI_ADVISOR_ALLOWED_USERS.slice();
}

function canCurrentUserAccessAiAdvisor(user = currentUser) {
  if (!user) return false;
  if (typeof isFullAdmin === 'function' && isFullAdmin(user)) return true;
  return getAiAdvisorAllowedUserIds().includes(user.id);
}

function getAiAdvisorBridgeBaseUrl() {
  try {
    const isHttps = typeof location !== 'undefined' && location.protocol === 'https:';
    const bridgeUrl = String(state?.whatsappBridge?.bridgeUrl || '').trim().replace(/\/+$/, '');
    if (bridgeUrl && (!isHttps || bridgeUrl.startsWith('https://'))) {
      return bridgeUrl;
    }
    if (!isHttps && typeof location !== 'undefined' && location.origin && location.origin.startsWith('http')) {
      return location.origin;
    }
  } catch (_) {}
  return '';
}

function escapeAiHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatAiInlineMarkdown(raw) {
  return escapeAiHtml(raw)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code style="background:rgba(15,23,42,0.08);padding:1px 5px;border-radius:5px;font-size:0.82em;font-weight:800;">$1</code>');
}

function formatAiReplyHtml(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;

  const isTableSep = (ln) => /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(ln);
  const splitRow = (ln) => {
    let s = ln.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|')) s = s.slice(0, -1);
    return s.split('|').map(c => c.trim());
  };

  while (i < lines.length) {
    const ln = lines[i];

    // Markdown horizontal rule (--- or ***)
    if (/^\s*([-*_])\1{2,}\s*$/.test(ln)) {
      out.push('<hr style="border:none;border-top:1.5px dashed #cbd5e1;margin:8px 0;" />');
      i++;
      continue;
    }

    // Markdown table block -> responsive RTL HTML table
    if (ln.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const headers = splitRow(ln);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        bodyRows.push(splitRow(lines[i]));
        i++;
      }
      const thHtml = headers.map(h => `<th style="padding:6px 8px;background:#0f766e;color:#fff;font-weight:900;font-size:0.78rem;text-align:right;border:1px solid #0d9488;white-space:nowrap;">${formatAiInlineMarkdown(h)}</th>`).join('');
      const trHtml = bodyRows.map((cells, rIdx) => {
        const bg = rIdx % 2 === 0 ? '#ffffff' : '#f8fafc';
        return `<tr style="background:${bg};">${headers.map((_, cIdx) => `<td style="padding:5px 8px;border:1px solid #cbd5e1;font-size:0.8rem;font-weight:700;color:#0f172a;vertical-align:top;">${formatAiInlineMarkdown(cells[cIdx] || '')}</td>`).join('')}</tr>`;
      }).join('');
      out.push(`<div style="overflow-x:auto;margin:8px 0;border-radius:10px;border:1.5px solid #0d9488;"><table data-no-auto-total="1" style="width:100%;border-collapse:collapse;direction:rtl;"><thead><tr>${thHtml}</tr></thead><tbody>${trHtml}</tbody></table></div>`);
      continue;
    }

    // Markdown heading (###, ##, #)
    const hMatch = ln.match(/^\s*#{1,4}\s+(.+)$/);
    if (hMatch) {
      out.push(`<div style="font-weight:900;color:#5b21b6;font-size:0.92rem;margin:8px 0 4px;padding-bottom:3px;border-bottom:1.5px dashed rgba(124,58,237,0.3);">${formatAiInlineMarkdown(hMatch[1])}</div>`);
      i++;
      continue;
    }

    // Bullet item (- or * or •)
    const bMatch = ln.match(/^\s*[-*•]\s+(.+)$/);
    if (bMatch) {
      out.push(`<div style="padding-right:10px;margin:2px 0;">• ${formatAiInlineMarkdown(bMatch[1])}</div>`);
      i++;
      continue;
    }

    if (ln.trim() === '') {
      out.push('<div style="height:5px;"></div>');
    } else {
      out.push(`<div>${formatAiInlineMarkdown(ln)}</div>`);
    }
    i++;
  }
  return out.join('');
}

function buildAiMessageOfficialReportPayload(msgIdx) {
  const m = _aiAdvisorHistory[msgIdx];
  if (!m || m.role === 'user') return null;
  let questionText = '';
  for (let k = msgIdx - 1; k >= 0; k--) {
    if (_aiAdvisorHistory[k]?.role === 'user') {
      questionText = String(_aiAdvisorHistory[k].text || '').trim();
      break;
    }
  }
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const logoSrc = typeof getFactoryLogoSrc === 'function' ? getFactoryLogoSrc() : '';
  const factoryName = (typeof state !== 'undefined' && state?.factoryInfo?.name) ? state.factoryInfo.name : 'مصنع العاصمة للصناعات المتخصصة';
  const shortQ = questionText ? questionText.slice(0, 72) : 'تقرير المستشار الذكي';
  const docTitle = `تقرير المستشار الذكي - ${shortQ} - ${dateStr}`;
  const toolsArr = Array.isArray(m.toolsUsed) ? m.toolsUsed : [];
  const toolsText = toolsArr.length > 0
    ? toolsArr.map(t => AI_TOOL_AR_LABELS[t] || t).join(' + ')
    : 'تحليل مباشر من سجلات النظام';

  const docHtml = `
    <div class="pdf-report-wrap" style="border:2px solid #0f172a;border-radius:10px;padding:14px 18px;background:#ffffff;color:#0f172a;direction:rtl;font-family:Tahoma,Arial,'Segoe UI',sans-serif;line-height:1.65;">
      <div class="pdf-report-header" style="display:flex;justify-content:space-between;align-items:center;gap:14px;border-bottom:2.5px solid #0f766e;padding-bottom:10px;margin-bottom:12px;">
        <div style="display:flex;align-items:center;gap:12px;">
          ${logoSrc ? `<img src="${logoSrc}" alt="شعار المصنع" style="width:58px;height:58px;object-fit:contain;border-radius:8px;border:1px solid #cbd5e1;background:#fff;padding:2px;" />` : ''}
          <div>
            <div style="font-size:17px;font-weight:900;color:#0f172a;">${escapeAiHtml(factoryName)}</div>
            <div style="font-size:13px;font-weight:800;color:#0f766e;margin-top:2px;">تقرير تحليلي معتمد — المستشار الذكي</div>
          </div>
        </div>
        <div style="text-align:left;font-size:11.5px;font-weight:700;color:#334155;line-height:1.55;">
          <div><strong>التاريخ:</strong> ${dateStr} — ${timeStr}</div>
          <div><strong>المستخدم:</strong> ${escapeAiHtml(currentUser?.name || '-')}</div>
          <div><strong>المصدر:</strong> ${escapeAiHtml(toolsText)}</div>
        </div>
      </div>

      ${questionText ? `
        <div style="background:#f0fdfa;border:1.5px solid #0d9488;border-radius:8px;padding:8px 12px;margin-bottom:12px;font-size:12.5px;font-weight:800;color:#115e59;">
          الطلب / الاستفسار: ${escapeAiHtml(questionText)}
        </div>
      ` : ''}

      <div style="font-size:12.5px;font-weight:600;color:#0f172a;line-height:1.7;">
        ${formatAiReplyHtml(m.text)}
      </div>

      <div class="pdf-report-footer" style="display:flex;justify-content:space-between;align-items:center;margin-top:14px;padding-top:8px;border-top:1.5px dashed #64748b;font-size:10.5px;font-weight:700;color:#475569;">
        <span>نظام مصنع العاصمة للصناعات المتخصصة — جميع الأرقام مستخرجة برمجياً من قاعدة البيانات الحية</span>
        <span>${dateStr} ${timeStr}</span>
      </div>
    </div>
  `;

  return { docHtml, docTitle, dateStr };
}

function openAiMessageAsOfficialPrintDoc(msgIdx) {
  const payload = buildAiMessageOfficialReportPayload(msgIdx);
  if (!payload) return;
  if (typeof openUniversalPrintDocument === 'function') {
    openUniversalPrintDocument(payload.docHtml, payload.docTitle, false);
  } else {
    alert('⚠️ تعذر فتح معاينة الطباعة حالياً.');
  }
}

function sendAiMessageReportViaWhatsApp(msgIdx, defaultMode = 'image') {
  const payload = buildAiMessageOfficialReportPayload(msgIdx);
  if (!payload) return;
  if (typeof sendReportViaWhatsApp === 'function') {
    sendReportViaWhatsApp(() => openAiMessageAsOfficialPrintDoc(msgIdx), '', '', defaultMode);
  } else {
    openAiMessageAsOfficialPrintDoc(msgIdx);
  }
}

async function downloadAiMessageReportFile(msgIdx, format = 'png', btnEl = null) {
  const payload = buildAiMessageOfficialReportPayload(msgIdx);
  if (!payload) return;
  const oldText = btnEl ? btnEl.textContent : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = format === 'pdf' ? '⏳ جاري تجهيز PDF...' : '⏳ جاري تجهيز الصورة...';
  }
  const tmpHost = document.createElement('div');
  tmpHost.id = '__ai_report_offscreen_host__';
  tmpHost.setAttribute('dir', 'rtl');
  tmpHost.style.cssText = 'position:fixed;left:-99999px;top:0;width:860px;background:#ffffff;color:#0f172a;padding:0;margin:0;z-index:-9999;';
  tmpHost.innerHTML = payload.docHtml;
  document.body.appendChild(tmpHost);

  try {
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 60)));
    const safePdfName = (typeof buildCleanAsciiPdfFileName === 'function')
      ? buildCleanAsciiPdfFileName(payload.docTitle)
      : `Al-Asimah-AI-Report-${payload.dateStr}.pdf`;

    if (format === 'pdf') {
      if (typeof buildCenteredJsPdfFromElement !== 'function') {
        throw new Error('أداة إنشاء PDF غير جاهزة بعد — جرّب معاينة / طباعة.');
      }
      const pdfObj = await buildCenteredJsPdfFromElement(tmpHost, false, safePdfName);
      if (!pdfObj) throw new Error('تعذر توليد ملف PDF للتقرير.');
      pdfObj.save(safePdfName);
    } else {
      if (typeof captureReportElementToCenteredCanvas !== 'function') {
        throw new Error('أداة تصوير التقرير غير جاهزة بعد — جرّب معاينة / طباعة.');
      }
      const canvas = await captureReportElementToCenteredCanvas(tmpHost, false, { skipSmartPageSplits: true });
      if (!canvas || !canvas.width || !canvas.height) throw new Error('تعذر تصوير التقرير كصورة PNG.');
      const safePngName = safePdfName.replace(/\.pdf$/i, '.png');
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = safePngName;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => link.remove(), 250);
    }
    if (btnEl) {
      btnEl.textContent = format === 'pdf' ? '✅ تم حفظ PDF' : '✅ تم حفظ الصورة';
      setTimeout(() => { if (btnEl) btnEl.textContent = oldText; }, 2200);
    }
  } catch (err) {
    alert(`⚠️ ${err?.message || 'تعذر حفظ التقرير'}`);
    if (btnEl) btnEl.textContent = oldText;
  } finally {
    try { tmpHost.remove(); } catch (_) {}
    if (btnEl) btnEl.disabled = false;
  }
}

async function refreshAiBridgeUrlFromFirebase() {
  try {
    const fbUrl = 'https://elite-grand-8a6c3-default-rtdb.firebaseio.com/al_asimah_factory_clean/whatsappBridge/bridgeUrl.json';
    const r = await fetch(fbUrl, { cache: 'no-store' });
    if (!r.ok) return '';
    const fresh = String((await r.json()) || '').trim().replace(/\/+$/, '');
    if (fresh && fresh.startsWith('https://')) {
      if (typeof state !== 'undefined' && state) {
        state.whatsappBridge = state.whatsappBridge || {};
        state.whatsappBridge.bridgeUrl = fresh;
      }
      return fresh;
    }
  } catch (_) {}
  return '';
}

async function fetchAiAdvisorStatus(allowRetry = true) {
  let base = getAiAdvisorBridgeBaseUrl();
  if (!base) {
    base = await refreshAiBridgeUrlFromFirebase();
  }
  if (!base) {
    _aiAdvisorStatus = { ok: false, configured: false, offlineBridge: true };
    return _aiAdvisorStatus;
  }
  try {
    const res = await fetch(`${base}/api/ai/status`, { cache: 'no-store' });
    if (res.ok) {
      _aiAdvisorStatus = await res.json();
      return _aiAdvisorStatus;
    }
  } catch (_) {}
  if (allowRetry) {
    const fresh = await refreshAiBridgeUrlFromFirebase();
    if (fresh && fresh !== base) {
      try {
        const res2 = await fetch(`${fresh}/api/ai/status`, { cache: 'no-store' });
        if (res2.ok) {
          _aiAdvisorStatus = await res2.json();
          return _aiAdvisorStatus;
        }
      } catch (_) {}
    }
  }
  _aiAdvisorStatus = { ok: false, configured: false, offlineBridge: true };
  return _aiAdvisorStatus;
}

function pickNaturalEdgeEgyptianVoice() {
  try {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const wantMale = getAiAdvisorVoiceGender() === 'male';
    const naturalAr = voices.filter(v => {
      if (!v || !v.lang || !v.lang.toLowerCase().startsWith('ar')) return false;
      const n = String(v.name || '').toLowerCase();
      return n.includes('natural') || n.includes('neural') || n.includes('online');
    });
    if (naturalAr.length === 0) return null;
    const preferred = naturalAr.find(v => {
      const n = String(v.name || '').toLowerCase();
      return wantMale ? n.includes('shakir') : n.includes('salma');
    });
    if (preferred) return preferred;
    const egyptian = naturalAr.find(v => String(v.lang || '').toLowerCase() === 'ar-eg');
    return egyptian || naturalAr[0];
  } catch (_) {
    return null;
  }
}

function pickBestNaturalArabicVoice() {
  try {
    const voices = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
    const arVoices = voices.filter(v => v && v.lang && v.lang.toLowerCase().startsWith('ar'));
    if (arVoices.length === 0) return null;
    const wantMale = getAiAdvisorVoiceGender() === 'male';
    const score = (v) => {
      const name = String(v.name || '').toLowerCase();
      const lang = String(v.lang || '').toLowerCase();
      let s = 0;
      if (name.includes('natural') || name.includes('neural') || name.includes('online')) s += 100;
      if (!wantMale && name.includes('salma')) s += 70;
      if (wantMale && name.includes('shakir')) s += 70;
      if (lang === 'ar-eg') s += 45;
      if (name.includes('google')) s += 35;
      if (name.includes('hoda') && lang === 'ar-eg') s += 15;
      return s;
    };
    arVoices.sort((a, b) => score(b) - score(a));
    return arVoices[0] || null;
  } catch (_) {
    return null;
  }
}

function base64AudioToBlobUrl(base64Str, mimeType = 'audio/mpeg') {
  const binStr = atob(base64Str);
  const len = binStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
  const blob = new Blob([bytes], { type: mimeType || 'audio/mpeg' });
  return URL.createObjectURL(blob);
}

function updateAiVoiceEngineBadge(engine, voiceName) {
  let lbl = '';
  if (engine === 'gemini_live') lbl = `✨ صوت بشري: Gemini Live (${voiceName || 'Aoede'})`;
  else if (engine === 'edge_neural_eg') lbl = `🎙️ صوت سحابي: ${voiceName || 'Ava'}`;
  else if (engine === 'google_tts') lbl = '🔊 صوت احتياطي';
  else if (engine === 'browser') lbl = '🔇 صوت المتصفح';
  _aiLastVoiceEngineLabel = lbl;
  const el = document.getElementById('ai-advisor-voice-engine-tag');
  if (el && lbl) {
    el.textContent = lbl;
    el.style.display = 'inline-block';
  }
}

async function speakAiAdvisorNaturally(rawText) {
  const onDone = () => {
    _aiIsSpeakingNow = false;
    try {
      if (_aiActiveBlobUrl) {
        URL.revokeObjectURL(_aiActiveBlobUrl);
        _aiActiveBlobUrl = '';
      }
    } catch (_) {}
    updateAiLiveCallUiState();
    // In Live Call Mode, keep listening seamlessly whether chat modal is open OR minimized to floating pill!
    if (_aiLiveCallActive && !_aiAdvisorLoading) {
      setTimeout(() => {
        if (_aiLiveCallActive && !_aiIsSpeakingNow && !_aiAdvisorLoading && !_aiAdvisorListening) {
          startAiAdvisorSpeechRecognition();
        }
      }, 360);
    }
  };

  if (typeof aiTtsEnabled !== 'undefined' && !aiTtsEnabled) {
    onDone();
    return;
  }
  const clean = String(rawText || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\uFFFD+/g, '')
    .replace(/ج\.م/g, ' جنيه ')
    .replace(/م³/g, ' متر مكعب ')
    .replace(/%/g, ' في المية ')
    .replace(/[•▪◦★☆*#_`~|<>[\]{}()\/\\]/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) {
    onDone();
    return;
  }

  // Stop any previous audio or mic before speaking
  try {
    if (_aiAdvisorRecognition && _aiAdvisorListening) {
      _aiAdvisorRecognition.onend = null;
      _aiAdvisorRecognition.stop();
      _aiAdvisorListening = false;
    }
  } catch (_) {}
  try {
    if (_aiActiveAudioEl) {
      _aiActiveAudioEl.onended = null;
      _aiActiveAudioEl.onerror = null;
      _aiActiveAudioEl.pause();
      _aiActiveAudioEl = null;
    }
    if (_aiActiveBlobUrl) {
      URL.revokeObjectURL(_aiActiveBlobUrl);
      _aiActiveBlobUrl = '';
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  } catch (_) {}

  _aiIsSpeakingNow = true;
  updateAiLiveCallUiState();

  // Tier 1 (PRIMARY ALWAYS): Cloud Human Voice (Gemini Live 1 Conversational Egyptian -> Edge AvaMultilingualNeural)!
  let base = getAiAdvisorBridgeBaseUrl();
  if (!base) base = await refreshAiBridgeUrlFromFirebase();
  if (base) {
    const tryPlayCloudTts = async (targetBase) => {
      const res = await fetch(`${targetBase}/api/ai/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: currentUser?.id || '',
          text: clean.slice(0, 620),
          voice: getAiAdvisorVoiceGender()
        })
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (data?.ok && data.audioBase64) {
        updateAiVoiceEngineBadge(data.engine || '', data.voice || '');
        const blobUrl = base64AudioToBlobUrl(data.audioBase64, data.mimeType || 'audio/mpeg');
        _aiActiveBlobUrl = blobUrl;
        const audio = _aiSharedAudioEl || new Audio();
        _aiSharedAudioEl = audio;
        _aiActiveAudioEl = audio;
        audio.onended = onDone;
        audio.onerror = onDone;
        audio.src = blobUrl;
        audio.load();
        await audio.play();
        return true;
      }
      return false;
    };
    try {
      if (await tryPlayCloudTts(base)) return;
      const fresh = await refreshAiBridgeUrlFromFirebase();
      if (fresh && fresh !== base && (await tryPlayCloudTts(fresh))) return;
    } catch (playErr) {
      console.warn('AI Cloud TTS playback error:', playErr?.message || playErr);
      // Try once more with a brand-new Audio instance if shared element failed
      try {
        const fresh = await refreshAiBridgeUrlFromFirebase();
        const useBase = fresh || base;
        if (useBase && (await tryPlayCloudTts(useBase))) return;
      } catch (_) {}
    }
  }

  // Tier 2 Fallback (ONLY when cloud server is completely unreachable): Browser TTS
  updateAiVoiceEngineBadge('browser', '');
  try {
    if (!('speechSynthesis' in window)) {
      onDone();
      return;
    }
    const utter = new SpeechSynthesisUtterance(clean.slice(0, 420));
    const bestVoice = pickNaturalEdgeEgyptianVoice() || pickBestNaturalArabicVoice();
    if (bestVoice) {
      utter.voice = bestVoice;
      utter.lang = bestVoice.lang || 'ar-EG';
    } else {
      utter.lang = 'ar-EG';
    }
    utter.rate = 1.03;
    utter.pitch = 1.0;
    utter.onend = onDone;
    utter.onerror = onDone;
    window.speechSynthesis.speak(utter);
  } catch (_) {
    onDone();
  }
}

function executeAiAdvisorNavigationAction(target) {
  const t = String(target || '').trim();
  if (!t) return;
  // IMPORTANT: Do NOT kill Live Call when navigating! Keep the floating Live Call Pill active!
  if (typeof closeModal === 'function') closeModal();

  setTimeout(() => {
    try {
      if (t === 'open_partner_custody_wahdan') {
        if (typeof openPartnerCustodyForCurrentUser === 'function') {
          openPartnerCustodyForCurrentUser('wahdan');
        } else if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
          if (typeof _partnerCustodySelectedKey !== 'undefined') _partnerCustodySelectedKey = 'wahdan';
          openAccountsManagerBreakEvenWindowModal('partner_custody');
        }
      } else if (t === 'open_partner_custody_abdelmonem') {
        if (typeof openPartnerCustodyForCurrentUser === 'function') {
          openPartnerCustodyForCurrentUser('abdelmonem');
        } else if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
          if (typeof _partnerCustodySelectedKey !== 'undefined') _partnerCustodySelectedKey = 'abdelmonem';
          openAccountsManagerBreakEvenWindowModal('partner_custody');
        }
      } else if (t === 'open_partner_custody') {
        if (typeof openPartnerCustodyForCurrentUser === 'function') {
          openPartnerCustodyForCurrentUser();
        } else if (typeof openAccountsManagerBreakEvenWindowModal === 'function') {
          openAccountsManagerBreakEvenWindowModal('partner_custody');
        }
      } else if (t === 'open_banks_visa' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
        if (typeof _followUpLedgerSubTab !== 'undefined') _followUpLedgerSubTab = 'bank';
        if (typeof _bankDirectFormExpanded !== 'undefined') _bankDirectFormExpanded = true;
        openAccountsManagerBreakEvenWindowModal('followup_ledgers');
      } else if (t === 'open_fx_vault' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
        if (typeof _followUpLedgerSubTab !== 'undefined') _followUpLedgerSubTab = 'fx_vault';
        openAccountsManagerBreakEvenWindowModal('followup_ledgers');
      } else if (t === 'open_breakeven' && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
        openAccountsManagerBreakEvenWindowModal('payroll');
      } else if ((t === 'open_treasury_settlement' || t === 'open_treasury_advances') && typeof openAccountsManagerBreakEvenWindowModal === 'function') {
        openAccountsManagerBreakEvenWindowModal('treasury_settlement');
      } else if (t === 'open_admin_custody_cash' && typeof openAdminCustodyAndTimesheetWindowModal === 'function') {
        openAdminCustodyAndTimesheetWindowModal('custody');
      } else if ((t === 'open_admin_timesheet' || t === 'open_admin_custody') && typeof openAdminCustodyAndTimesheetWindowModal === 'function') {
        openAdminCustodyAndTimesheetWindowModal('timesheet');
      } else if (t === 'open_cash_handover' && typeof openClientCashHandoverModal === 'function') {
        openClientCashHandoverModal();
      } else if (t === 'open_pnl' && typeof openMonthlyPnlStatementModal === 'function') {
        openMonthlyPnlStatementModal();
      } else if (t === 'open_daily_briefing' && typeof openExecutiveDailyBriefingModal === 'function') {
        openExecutiveDailyBriefingModal();
      } else if (t === 'open_price_share' && typeof openQuickClientPriceShareModal === 'function') {
        openQuickClientPriceShareModal('');
      } else if (t === 'open_quotations' && typeof openPriceQuotationsWindowModal === 'function') {
        openPriceQuotationsWindowModal('list');
      } else if (t === 'open_portal_admin' && typeof openClientPortalAdminModal === 'function') {
        openClientPortalAdminModal();
      } else if (t === 'open_new_order' && typeof openNewProductionOrderModal === 'function') {
        openNewProductionOrderModal();
      } else if (t === 'open_multi_prod' && typeof openMultiProductionEntryModal === 'function') {
        openMultiProductionEntryModal();
      } else if (t === 'open_add_pallet' && typeof openAddPalletModal === 'function') {
        openAddPalletModal();
      } else if (t === 'open_delayed_approvals' && typeof openDelayedApprovalsWindowModal === 'function') {
        openDelayedApprovalsWindowModal();
      } else if (t === 'open_global_search' && typeof openGlobalSmartSearchModal === 'function') {
        openGlobalSmartSearchModal();
      } else if (t === 'open_wa_groups' && typeof openWhatsAppGroupsManagerModal === 'function') {
        openWhatsAppGroupsManagerModal();
      } else if (t === 'open_audit_radar' && typeof openMonthlyAuditRadarModal === 'function') {
        openMonthlyAuditRadarModal();
      } else if (t.startsWith('tab_') && typeof setTab === 'function') {
        setTab(t.replace(/^tab_/, ''));
      }
      setTimeout(() => {
        captureCurrentScreenContextForAi();
        renderFloatingAiAdvisorWidget();
      }, 220);
    } catch (err) {
      console.warn('AI nav action error:', err);
    }
  }, 60);
}

function openAiDraftInOfficialQuotationsModal() {
  const q = _aiAdvisorLastQuotationDraft;
  if (!q || typeof openPriceQuotationsWindowModal !== 'function') {
    if (typeof openPriceQuotationsWindowModal === 'function') openPriceQuotationsWindowModal('form');
    return;
  }
  if (typeof closeModal === 'function') closeModal();
  setTimeout(() => {
    try {
      openPriceQuotationsWindowModal('form');
      setTimeout(() => {
        const nameEl = document.getElementById('pq-client-name');
        const phoneEl = document.getElementById('pq-client-phone');
        const notesEl = document.getElementById('pq-notes');
        if (nameEl && q.clientName) nameEl.value = q.clientName;
        if (phoneEl && q.clientPhone) phoneEl.value = q.clientPhone;
        if (notesEl && q.notes) notesEl.value = q.notes;
      }, 150);
    } catch (_) {}
  }, 60);
}

async function sendAiDraftQuotationWhatsApp(msgIdx, targetMode) {
  const msgObj = _aiAdvisorHistory[msgIdx];
  const draft = msgObj?.quotationDraft || _aiAdvisorLastQuotationDraft;
  if (!draft) return;

  const base = getAiAdvisorBridgeBaseUrl();
  if (!base) {
    alert('⚠️ السيرفر السحابي للواتساب غير متصل حالياً.');
    return;
  }

  const textEl = document.getElementById(`ai-quote-text-${msgIdx}`);
  const phoneEl = document.getElementById(`ai-quote-phone-${msgIdx}`);
  const statusEl = document.getElementById(`ai-quote-status-${msgIdx}`);
  const finalText = (textEl ? textEl.value : draft.whatsappText || '').trim();
  const phoneVal = (phoneEl ? phoneEl.value : draft.clientPhone || '').trim();

  if (targetMode === 'client') {
    if (!phoneVal) {
      alert('يرجى إدخال رقم واتساب العميل أولاً.');
      if (phoneEl) phoneEl.focus();
      return;
    }
    if (!confirm(`هل أنت متأكد من إرسال عرض السعر الآن على واتساب العميل (${draft.clientName} — ${phoneVal})؟`)) {
      return;
    }
  }

  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.style.color = '#0369a1';
    statusEl.textContent = targetMode === 'self'
      ? '⏳ جاري إرسال عرض السعر إلى واتسابك الشخصي للمراجعة...'
      : `⏳ جاري إرسال عرض السعر إلى العميل (${phoneVal})...`;
  }

  try {
    const res = await fetch(`${base}/api/ai/send-quotation-wa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: currentUser?.id || '',
        targetMode,
        phone: phoneVal,
        text: finalText
      })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'تعذر الإرسال عبر الواتساب');
    }
    if (statusEl) {
      statusEl.style.color = '#047857';
      statusEl.textContent = targetMode === 'self'
        ? '✅ تم إرسال عرض السعر على واتسابك الشخصي بنجاح — راجعه وحوّله للعميل وقت ما تحب!'
        : `✅ تم إرسال عرض السعر بنجاح إلى ${data.targetLabel || phoneVal}!`;
    }
  } catch (err) {
    if (statusEl) {
      statusEl.style.color = '#dc2626';
      statusEl.textContent = `❌ ${err.message}`;
    }
  }
}

function openAiAdvisorConfigModal() {
  if (!isFullAdmin(currentUser)) {
    alert('⛔ إعداد مفتاح Gemini AI مخصص للشركاء (عبد المنعم / وهدان) فقط.');
    return;
  }
  const st = _aiAdvisorStatus || {};
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;

  modalRoot.innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)openSmartAiAssistantModal()">
      <div class="modal-box" style="max-width:560px;">
        <div class="card-header" style="border-bottom:2px solid #7c3aed;padding-bottom:10px;">
          <div>
            <div class="card-title" style="color:#5b21b6;">⚙️ إعداد المستشار الذكي (Gemini AI المجاني)</div>
            <small style="color:var(--text-muted);font-weight:700;">المفتاح يُحفظ بأمان على السيرفر السحابي فقط ولا يظهر لأي مستخدم أو في أي ملف عام</small>
          </div>
          <button type="button" class="btn btn-sm btn-outline" onclick="openSmartAiAssistantModal()">↩️ رجوع</button>
        </div>

        <div style="background:rgba(124,58,237,0.08);border:1.5px solid #7c3aed;border-radius:10px;padding:10px 12px;margin:10px 0;font-size:0.82rem;line-height:1.6;">
          <strong>🆓 كيف تجيب مفتاح Gemini المجاني في 30 ثانية:</strong><br/>
          1) افتح الرابط: <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" style="color:#0369a1;font-weight:900;text-decoration:underline;">aistudio.google.com/apikey</a> بحسابك في جوجل.<br/>
          2) اضغط <strong>Create API key</strong> وانسخ المفتاح (يبدأ بـ <code>AIza...</code>) والصقه هنا.
        </div>

        <form onsubmit="submitAiAdvisorConfigForm(event)">
          <div class="form-group">
            <label style="font-weight:900;">🔑 مفتاح Gemini API ${st.configured ? '<span class="badge badge-success">مفعّل حالياً</span>' : '<span class="badge badge-warning">غير مفعّل بعد</span>'}</label>
            <input id="ai-cfg-apikey" name="gemini_api_key_nofill" type="text" autocomplete="off" spellcheck="false" readonly onfocus="this.removeAttribute('readonly')" class="form-control" dir="ltr" value="" placeholder="${st.configured ? 'مفتاحك محفوظ بالفعل — اتركه فارغاً للإبقاء عليه أو الصق مفتاح جديد (AIza...)' : 'AIzaSy...'}" />
          </div>

          <div class="form-grid">
            <div class="form-group">
              <label style="font-weight:900;color:#5b21b6;">⚡ وضع التشغيل (مجاني أم هجين ذكي)</label>
              <select id="ai-cfg-routing-mode" class="form-control" style="font-weight:800;">
                <option value="free" ${(st.routingMode || 'free') === 'free' ? 'selected' : ''}>🆓 الوضع المجاني (0 جنيه — الأدوات الـ 11 على Flash)</option>
                <option value="hybrid" ${st.routingMode === 'hybrid' ? 'selected' : ''}>⚡ الوضع الهجين الذكي (Flash للعادي + 2.5 Pro للتحليلي للشركاء فقط)</option>
              </select>
            </div>
            <div class="form-group">
              <label style="font-weight:800;">🛡️ سقف أسئلة Pro اليومي (للشركاء فقط)</label>
              <input id="ai-cfg-pro-limit" type="number" min="1" max="200" class="form-control" value="${st.dailyProLimit || 15}" required style="font-weight:900;" />
            </div>
          </div>

          <div style="background:#f0fdf4;border:1.5px solid #16a34a;border-radius:10px;padding:9px 12px;margin:8px 0;font-size:0.8rem;line-height:1.65;">
            <strong style="color:#166534;">📊 عدّاد الاستهلاك والتكلفة التقديرية (مقيد: Pro للشركاء عبد المنعم ووهدان فقط):</strong><br/>
            • <strong>اليوم:</strong> Flash (${Number(st.usageStatsToday?.flashCalls || 0)}) • Pro (${Number(st.usageStatsToday?.proCalls || 0)}/${st.dailyProLimit || 15}) — التكلفة التقديرية: <strong>${Number(st.usageStatsToday?.estimatedEgp || 0).toFixed(2)} ج.م</strong> (\$${Number(st.usageStatsToday?.estimatedUsd || 0).toFixed(4)})<br/>
            • <strong>هذا الشهر:</strong> Flash (${Number(st.usageStatsThisMonth?.flashCalls || 0)}) • Pro (${Number(st.usageStatsThisMonth?.proCalls || 0)}) — الإجمالي التقديري: <strong>${Number(st.usageStatsThisMonth?.estimatedEgp || 0).toFixed(2)} ج.م</strong> (\$${Number(st.usageStatsThisMonth?.estimatedUsd || 0).toFixed(4)})
          </div>

          <div class="form-grid">
            <div class="form-group">
              <label style="font-weight:800;">🧠 موديل المسار السريع (Flash)</label>
              <select id="ai-cfg-model" class="form-control" style="font-weight:800;">
                <option value="gemini-2.5-flash" ${(st.model || 'gemini-2.5-flash') === 'gemini-2.5-flash' ? 'selected' : ''}>Gemini 2.5 Flash (الأذكى والأسرع ⭐)</option>
                <option value="gemini-2.5-flash-lite" ${st.model === 'gemini-2.5-flash-lite' ? 'selected' : ''}>Gemini 2.5 Flash-Lite (أخف وأوفر)</option>
                <option value="gemini-3.5-flash" ${st.model === 'gemini-3.5-flash' ? 'selected' : ''}>Gemini 3.5 Flash</option>
                <option value="gemini-3.5-flash-lite" ${st.model === 'gemini-3.5-flash-lite' ? 'selected' : ''}>Gemini 3.5 Flash-Lite</option>
                <option value="gemini-2.0-flash" ${st.model === 'gemini-2.0-flash' ? 'selected' : ''}>Gemini 2.0 Flash</option>
              </select>
            </div>
            <div class="form-group">
              <label style="font-weight:800;">🛡️ السقف اليومي الإجمالي للطلبات</label>
              <input id="ai-cfg-limit" type="number" min="10" max="2000" class="form-control" value="${st.dailyLimit || 200}" required style="font-weight:900;" />
            </div>
          </div>

          <div class="form-group">
            <label style="font-weight:900;color:#0f766e;">👥 المستخدمون المسموح لهم بفتح المستشار الذكي (يمكنك الفتح أو القفل لأي موظف بضغطة زر):</label>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px;background:var(--bg-elevated);padding:10px;border-radius:10px;border:1.5px solid var(--border-color);">
              ${(state?.users || []).filter(Boolean).map(u => {
                const isPartner = typeof isFullAdmin === 'function' && isFullAdmin(u);
                const checked = isPartner || getAiAdvisorAllowedUserIds().includes(u.id);
                return `
                  <label style="display:flex;align-items:center;gap:7px;padding:5px 8px;border-radius:8px;background:var(--bg-card);border:1px solid var(--border-color);cursor:${isPartner ? 'default' : 'pointer'};font-weight:800;font-size:0.8rem;">
                    <input type="checkbox" class="ai-cfg-user-chk" value="${escapeAiHtml(u.id)}" ${checked ? 'checked' : ''} ${isPartner ? 'disabled' : ''} />
                    <span>${escapeAiHtml(u.name)}${isPartner ? ' (دائم)' : ''}</span>
                  </label>
                `;
              }).join('')}
            </div>
            <small style="color:var(--text-muted);font-weight:700;display:block;margin-top:4px;">* الافتراضي مفتوح للشركاء والمحاسب ومدير الحسابات فقط، ومقفول عن باقي المستخدمين حتى تفتحه لهم من هنا.</small>
          </div>

          <div class="form-group">
            <label style="font-weight:800;">📱 رقم واتسابك لاستلام مسودات عروض الأسعار (اختياري — لو فارغ بيبعت تلقائياً على رقم جلستك المتصلة)</label>
            <input id="ai-cfg-owner-phone" type="text" class="form-control" dir="ltr" placeholder="مثال: 010xxxxxxxx (أو اتركه فارغاً للتلقائي)" />
          </div>

          <div id="ai-cfg-msg" style="display:none;padding:8px 12px;border-radius:8px;font-weight:800;font-size:0.84rem;margin:10px 0;"></div>

          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
            <button type="button" class="btn btn-outline" onclick="openSmartAiAssistantModal()">إلغاء</button>
            <button id="ai-cfg-submit-btn" type="submit" class="btn btn-primary" style="font-weight:900;">💾 حفظ واختبار الاتصال مع Gemini</button>
          </div>
        </form>
      </div>
    </div>
  `;
}

async function submitAiAdvisorConfigForm(e) {
  e.preventDefault();
  const base = getAiAdvisorBridgeBaseUrl();
  const msgEl = document.getElementById('ai-cfg-msg');
  const btn = document.getElementById('ai-cfg-submit-btn');
  if (!base) {
    if (msgEl) {
      msgEl.style.display = 'block';
      msgEl.style.background = '#fee2e2';
      msgEl.style.color = '#b91c1c';
      msgEl.textContent = '❌ السيرفر السحابي غير متصل حالياً.';
    }
    return;
  }

  let apiKey = (document.getElementById('ai-cfg-apikey')?.value || '').trim();
  if (apiKey && !apiKey.startsWith('AIza')) {
    // Protect against browser password autofill accidentally overwriting a saved Gemini key
    if (_aiAdvisorStatus?.configured) {
      apiKey = '';
    } else {
      if (msgEl) {
        msgEl.style.display = 'block';
        msgEl.style.background = '#fee2e2';
        msgEl.style.color = '#b91c1c';
        msgEl.textContent = '⚠️ مفتاح Gemini API الصحيح يبدأ بـ AIza... — تأكد من لصقه بشكل صحيح.';
      }
      return;
    }
  }
  const model = document.getElementById('ai-cfg-model')?.value || 'gemini-2.5-flash';
  const routingMode = document.getElementById('ai-cfg-routing-mode')?.value || 'free';
  const dailyProLimit = Number(document.getElementById('ai-cfg-pro-limit')?.value || 15);
  const dailyLimit = Number(document.getElementById('ai-cfg-limit')?.value || 200);
  const ownerWhatsappPhone = (document.getElementById('ai-cfg-owner-phone')?.value || '').trim();
  const allowedUserIds = Array.from(document.querySelectorAll('.ai-cfg-user-chk'))
    .filter(el => el.checked)
    .map(el => el.value);
  if (!allowedUserIds.includes('u-1')) allowedUserIds.push('u-1');
  if (!allowedUserIds.includes('u-2')) allowedUserIds.push('u-2');

  // Persist allowed users immediately in factoryInfo so every user's UI shows/hides the AI button instantly!
  if (state) {
    state.factoryInfo = state.factoryInfo || {};
    state.factoryInfo.aiAdvisorAllowedUsers = allowedUserIds;
    state.factoryInfo.aiAdvisorAllowedUpdatedAt = new Date().toISOString();
    if (typeof saveState === 'function') {
      saveState(`🤖 تحديث صلاحيات الوصول للمستشار الذكي (${allowedUserIds.length} مستخدمين مفعّلين)`);
    }
  }

  if (btn) { btn.disabled = true; btn.textContent = '⏳ جاري اختبار المفتاح وحفظ الإعدادات...'; }
  if (msgEl) { msgEl.style.display = 'none'; }

  try {
    const res = await fetch(`${base}/api/ai/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: currentUser?.id || '',
        apiKey,
        model,
        routingMode,
        dailyProLimit,
        dailyLimit,
        allowedUserIds,
        ownerWhatsappPhone,
        enabled: true,
        testConnection: Boolean(apiKey)
      })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || 'فشل حفظ الإعدادات');
    _aiAdvisorStatus = data.status;
    if (msgEl) {
      msgEl.style.display = 'block';
      msgEl.style.background = '#dcfce7';
      msgEl.style.color = '#166534';
      msgEl.textContent = '✅ تم الاتصال بـ Gemini AI وحفظ الإعدادات بنجاح!';
    }
    setTimeout(() => openSmartAiAssistantModal(), 900);
  } catch (err) {
    if (msgEl) {
      msgEl.style.display = 'block';
      msgEl.style.background = '#fee2e2';
      msgEl.style.color = '#b91c1c';
      msgEl.textContent = `❌ ${err.message}`;
    }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '💾 حفظ واختبار الاتصال مع Gemini'; }
  }
}

const AI_MEMORY_CAT_LABELS = {
  general: '📌 قاعدة عامة',
  terminology: '🏷️ مصطلح مصنع',
  clients: '🤝 عملاء',
  financials: '💰 مالي وأسعار (سري)',
  style: '🗣️ أسلوب كلام'
};

async function aiMemoryApiFetch(path, options = {}) {
  let base = getAiAdvisorBridgeBaseUrl();
  if (!base) base = await refreshAiBridgeUrlFromFirebase();
  if (!base) throw new Error('السيرفر السحابي غير متصل حالياً.');
  try {
    const res = await fetch(`${base}${path}`, options);
    const data = await res.json();
    return { res, data };
  } catch (err) {
    const fresh = await refreshAiBridgeUrlFromFirebase();
    if (fresh && fresh !== base) {
      const res2 = await fetch(`${fresh}${path}`, options);
      const data2 = await res2.json();
      return { res: res2, data: data2 };
    }
    throw err;
  }
}

function toggleAiInlineCorrectBox(idx) {
  const box = document.getElementById(`ai-correct-box-${idx}`);
  if (!box) return;
  const open = box.style.display === 'block';
  box.style.display = open ? 'none' : 'block';
  if (!open) {
    setTimeout(() => document.getElementById(`ai-correct-input-${idx}`)?.focus(), 40);
  }
}

async function submitAiInlineCorrection(idx) {
  const inp = document.getElementById(`ai-correct-input-${idx}`);
  const catEl = document.getElementById(`ai-correct-cat-${idx}`);
  const statusEl = document.getElementById(`ai-correct-status-${idx}`);
  const rule = String(inp?.value || '').trim();
  const category = catEl?.value || 'general';
  if (rule.length < 4) {
    if (statusEl) { statusEl.style.display = 'block'; statusEl.style.color = '#dc2626'; statusEl.textContent = '⚠️ اكتب القاعدة أو التصحيح بوضوح (4 حروف على الأقل).'; }
    return;
  }
  if (statusEl) { statusEl.style.display = 'block'; statusEl.style.color = '#0369a1'; statusEl.textContent = '⏳ جاري الحفظ في ذاكرة المصنع الدائمة...'; }
  try {
    const { res, data } = await aiMemoryApiFetch('/api/ai/memory/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: currentUser?.id || '', rule, category })
    });
    if (!res.ok || !data.ok) throw new Error(data.error || 'تعذر حفظ القاعدة');
    if (data.status) _aiAdvisorStatus = data.status;
    if (_aiAdvisorHistory[idx]) _aiAdvisorHistory[idx].savedMemoryRule = data.item;
    refreshAiAdvisorBody();
  } catch (err) {
    if (statusEl) { statusEl.style.display = 'block'; statusEl.style.color = '#dc2626'; statusEl.textContent = `❌ ${err.message}`; }
  }
}

async function openAiAdvisorMemoryModal() {
  if (typeof isFullAdmin !== 'function' || !isFullAdmin(currentUser)) {
    alert('⛔ إدارة ذاكرة المصنع الدائمة متاحة للشركاء (عبد المنعم / وهدان) فقط.');
    return;
  }
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;
  modalRoot.innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this)openSmartAiAssistantModal()">
      <div class="modal-box" style="max-width:680px;max-height:90vh;display:flex;flex-direction:column;">
        <div class="card-header" style="border-bottom:2px solid #059669;padding-bottom:10px;">
          <div>
            <div class="card-title" style="color:#065f46;">🧠 ذاكرة المصنع الدائمة (ما تعلّمه المستشار الذكي)</div>
            <small style="color:var(--text-muted);font-weight:700;">كل قاعدة تُحفظ هنا يلتزم بها المستشار في كل المحادثات للأبد ولا ينساها بعد قفل الجهاز</small>
          </div>
          <button type="button" class="btn btn-sm btn-outline" onclick="openSmartAiAssistantModal()">↩️ رجوع للشات</button>
        </div>

        <form onsubmit="submitAiNewMemoryRuleForm(event)" style="margin:12px 0;background:rgba(5,150,105,0.07);border:1.5px solid #059669;border-radius:12px;padding:10px 12px;">
          <label style="font-weight:900;color:#065f46;font-size:0.84rem;display:block;margin-bottom:6px;">➕ علّم المستشار قاعدة جديدة أو مصطلح شغل:</label>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <input id="ai-mem-new-rule" type="text" class="form-control" style="flex:1;min-width:220px;font-weight:700;" placeholder="مثال: لما أقولك عميل الفلاني قصدي كود CL-104... أو خشب الحريق خاص بالغلاية" required />
            <select id="ai-mem-new-cat" class="form-control" style="max-width:170px;font-weight:800;">
              <option value="general">📌 قاعدة عامة</option>
              <option value="terminology">🏷️ مصطلح مصنع</option>
              <option value="clients">🤝 عملاء</option>
              <option value="financials">💰 مالي وأسعار (سري)</option>
              <option value="style">🗣️ أسلوب كلام</option>
            </select>
            <button id="ai-mem-add-btn" type="submit" class="btn" style="background:#059669;color:#fff;font-weight:900;">💾 حفظ دائم</button>
          </div>
          <div id="ai-mem-msg" style="display:none;margin-top:6px;font-weight:800;font-size:0.8rem;"></div>
        </form>

        <div id="ai-mem-list-box" style="flex:1;overflow-y:auto;padding:4px 0;">
          <div style="text-align:center;padding:24px;color:var(--text-muted);font-weight:800;">⏳ جاري تحميل ذاكرة المصنع من السيرفر...</div>
        </div>
      </div>
    </div>
  `;
  await reloadAiAdvisorMemoryList();
}

async function reloadAiAdvisorMemoryList() {
  const listEl = document.getElementById('ai-mem-list-box');
  if (!listEl) return;
  try {
    const { res, data } = await aiMemoryApiFetch(`/api/ai/memory?userId=${encodeURIComponent(currentUser?.id || '')}`, { cache: 'no-store' });
    if (!res.ok || !data.ok) throw new Error(data.error || 'تعذر قراءة الذاكرة');
    const items = Array.isArray(data.items) ? data.items : [];
    if (_aiAdvisorStatus) _aiAdvisorStatus.memoryCount = items.length;
    if (items.length === 0) {
      listEl.innerHTML = `
        <div style="text-align:center;padding:26px 12px;color:var(--text-muted);font-weight:700;line-height:1.7;">
          🧠 لا توجد قواعد مخصصة محفوظة بعد.<br/>
          أضف أول قاعدة من الخانة فوق، أو قل للمستشار في الشات: <strong>«احفظ عندك إن...»</strong> وسيسجلها هنا تلقائياً!
        </div>
      `;
      return;
    }
    listEl.innerHTML = items.map(m => `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;background:var(--bg-card);border:1.5px solid var(--border-color);border-radius:10px;padding:10px 12px;margin-bottom:8px;">
        <div style="flex:1;">
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
            <span style="font-size:0.72rem;font-weight:900;padding:2px 8px;border-radius:999px;background:#ecfdf5;color:#065f46;">
              ${AI_MEMORY_CAT_LABELS[m.category] || AI_MEMORY_CAT_LABELS.general}
            </span>
            <span style="font-size:0.7rem;color:var(--text-muted);font-weight:700;">
              بواسطة ${escapeAiHtml(m.addedBy || 'الإدارة')} • ${escapeAiHtml(String(m.createdAt || '').slice(0, 10))} ${m.source === 'auto' ? '• ✨ تعلّم تلقائي من الشات' : ''}
            </span>
          </div>
          <div style="font-weight:800;font-size:0.88rem;line-height:1.55;">${escapeAiHtml(m.rule)}</div>
        </div>
        <button type="button" class="btn btn-sm btn-outline" style="color:#dc2626;border-color:#fca5a5;font-weight:900;" onclick="deleteAiAdvisorMemoryRule('${escapeAiHtml(m.id)}')" title="حذف هذه القاعدة">🗑️</button>
      </div>
    `).join('');
  } catch (err) {
    listEl.innerHTML = `<div style="padding:14px;color:#dc2626;font-weight:800;">❌ ${escapeAiHtml(err.message)}</div>`;
  }
}

async function submitAiNewMemoryRuleForm(e) {
  e.preventDefault();
  const inp = document.getElementById('ai-mem-new-rule');
  const cat = document.getElementById('ai-mem-new-cat')?.value || 'general';
  const msg = document.getElementById('ai-mem-msg');
  const btn = document.getElementById('ai-mem-add-btn');
  const rule = String(inp?.value || '').trim();
  if (!rule) return;
  if (btn) { btn.disabled = true; btn.textContent = '⏳...'; }
  try {
    const { res, data } = await aiMemoryApiFetch('/api/ai/memory/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: currentUser?.id || '', rule, category: cat })
    });
    if (!res.ok || !data.ok) throw new Error(data.error || 'تعذر الحفظ');
    if (data.status) _aiAdvisorStatus = data.status;
    if (inp) inp.value = '';
    if (msg) { msg.style.display = 'block'; msg.style.color = '#065f46'; msg.textContent = '✅ تم حفظ القاعدة في ذاكرة المصنع الدائمة بنجاح!'; }
    await reloadAiAdvisorMemoryList();
  } catch (err) {
    if (msg) { msg.style.display = 'block'; msg.style.color = '#dc2626'; msg.textContent = `❌ ${err.message}`; }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '💾 حفظ دائم'; }
  }
}

async function deleteAiAdvisorMemoryRule(id) {
  if (!confirm('هل تريد حذف هذه القاعدة من ذاكرة المستشار الذكي؟')) return;
  try {
    const { res, data } = await aiMemoryApiFetch('/api/ai/memory/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: currentUser?.id || '', id })
    });
    if (!res.ok || !data.ok) throw new Error(data.error || 'تعذر الحذف');
    if (data.status) _aiAdvisorStatus = data.status;
    await reloadAiAdvisorMemoryList();
  } catch (err) {
    alert(`❌ ${err.message}`);
  }
}

function getAiAdvisorQuickChips() {
  const isAdmin = typeof isFullAdmin === 'function' && isFullAdmin(currentUser);
  const showPrices = typeof canSeeFinancialPrices === 'function' && canSeeFinancialPrices();

  if (!showPrices) {
    return [
      { label: '📦 إجمالي رصيد المخزن والأرصدة السالبة', text: 'إيه إجمالي رصيد المخزن دلوقتي وهل فيه أي تخانات رصيدها سالب؟' },
      { label: '⏳ الطلبيات المطلوب تجهيزها وتحميلها', text: 'إيه الطلبيات اللي مستنية تجهيز أو تحميل عربية دلوقتي؟' },
      { label: '🧭 فين أضيف إنتاج أو أغيّر رقم الإذن؟', text: 'فين أضيف إنتاج جديد للمخزن وأعدّل رقم إذن الإضافة؟' },
      { label: '🪵 رصيد الجذوع المتبقية للتشغيل', text: 'باقي كام جذع وكام متر مكعب خشب للتشغيل في المخزن؟' }
    ];
  }

  const chips = [
    { label: '📷 تحليل صورة فاتورة / تحويل', action: 'pick_image' },
    { label: '🧭 فين أبعت سعر تخانة أو جودة لعميل؟', text: 'عايز أبعت سعر تخانة معينة أو جودة معينة لعميل، أعملها منين؟' },
    { label: '📄 جهّزلي عرض سعر لعميل (مثال)', text: 'اعمل لي عرض سعر لمصنع الفنيه 500 وش 1.5 قص ABC+ و 500 وش 1.3 قص C بخصم 2.5% عشان أبعتهولي على الواتساب' },
    { label: '🔍 راجع حساب عميل معين', text: 'راجع حساب العميل محمد نفاد بالتفصيل وهل فيه أي ملاحظة أو فرق؟' },
    { label: '📊 موقف المبيعات والمديونيات والطبالي', text: 'اديني ملخص سريع لموقف المبيعات والمديونيات ومين أكتر عملاء عليهم مبالغ أو طبالي؟' }
  ];
  if (isAdmin) {
    chips.unshift({ label: '🛡️ فحص أخطاء وتلاعب المخزن والحسابات', mode: 'audit_radar', text: 'افحص المخزن والحسابات واكشف أي أخطاء أو فواتير مكررة أو خصومات عالية أو تعديلات مشبوهة' });
  }
  return chips;
}

function renderAiAdvisorMessagesHtml() {
  if (_aiAdvisorHistory.length === 0) {
    const showPrices = typeof canSeeFinancialPrices === 'function' && canSeeFinancialPrices();
    return `
      <div style="text-align:center;padding:24px 12px;color:var(--text-muted);">
        <div style="font-size:2.4rem;margin-bottom:6px;">🤖✨</div>
        <div style="font-weight:900;font-size:1rem;color:var(--text-main);margin-bottom:6px;">
          أهلاً بك يا ${escapeAiHtml(currentUser?.name || '')} — أنا المستشار الذكي لمصنع العاصمة
        </div>
        <div style="font-size:0.84rem;line-height:1.7;max-width:620px;margin:0 auto;">
          كلمني بالعامية المصرية (صوت أو كتابة) وأنا أساعدك فوراً:<br/>
          • <strong>أوصّلك لأي شاشة في النظام</strong> حتى لو نسيت اسمها.<br/>
          ${showPrices
            ? '• <strong>أراجع حساب أي عميل</strong> وأكشف أي أخطاء أو فواتير مكررة أو فروق في الطبالي.<br/>• <strong>أقرأ صور الفواتير والتحويلات</strong> (ارفق صورة 📷 أو الصقها بـ Ctrl+V) وأطابقها مع حسابات المصنع.<br/>• <strong>أجهّزلك عرض سعر</strong> وأبعتهولك على واتسابك الأول للمراجعة أو للعميل مباشرة.'
            : '• <strong>أراجع أرصدة المخزن والطلبيات والجذوع</strong> (الكميات فقط طبقاً لصلاحياتك).'}
        </div>
      </div>
    `;
  }

  const isPartnerAdmin = typeof isFullAdmin === 'function' && isFullAdmin(currentUser);
  return _aiAdvisorHistory.map((m, idx) => {
    const isUser = m.role === 'user';
    const actionsHtml = (!isUser && Array.isArray(m.actions) && m.actions.length > 0) ? `
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;padding-top:8px;border-top:1px dashed rgba(15,23,42,0.14);">
        ${m.actions.map(act => `
          <button type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-weight:900;border-radius:9px;" onclick="executeAiAdvisorNavigationAction('${escapeAiHtml(act.target || '')}')">
            ${escapeAiHtml(act.label || 'فتح الشاشة')}
          </button>
        `).join('')}
      </div>
    ` : '';

    const savedMemHtml = (!isUser && m.savedMemoryRule?.rule) ? `
      <div style="margin-top:8px;padding:6px 10px;border-radius:9px;background:#ecfdf5;border:1.5px solid #10b981;color:#065f46;font-size:0.78rem;font-weight:900;">
        🧠✅ تم حفظها في ذاكرة المصنع الدائمة: «${escapeAiHtml(m.savedMemoryRule.rule)}»
      </div>
    ` : '';

    const exportReportBarHtml = (!isUser && String(m.text || '').trim().length > 15) ? `
      <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:10px;padding-top:8px;border-top:1px dashed rgba(15,23,42,0.14);">
        <button type="button" onclick="sendAiMessageReportViaWhatsApp(${idx}, 'image')" style="border:none;background:linear-gradient(135deg,#25D366,#15803d);color:#fff;font-size:0.74rem;font-weight:900;padding:5px 10px;border-radius:8px;cursor:pointer;font-family:'Cairo',sans-serif;">
          📲 إرسال واتساب (صورة / PDF)
        </button>
        <button type="button" onclick="downloadAiMessageReportFile(${idx}, 'png', this)" style="border:none;background:linear-gradient(135deg,#0284c7,#0369a1);color:#fff;font-size:0.74rem;font-weight:900;padding:5px 10px;border-radius:8px;cursor:pointer;font-family:'Cairo',sans-serif;">
          🖼️ حفظ صورة PNG
        </button>
        <button type="button" onclick="downloadAiMessageReportFile(${idx}, 'pdf', this)" style="border:none;background:linear-gradient(135deg,#7c3aed,#6d28d9);color:#fff;font-size:0.74rem;font-weight:900;padding:5px 10px;border-radius:8px;cursor:pointer;font-family:'Cairo',sans-serif;">
          📄 حفظ ملف PDF
        </button>
        <button type="button" onclick="openAiMessageAsOfficialPrintDoc(${idx})" style="border:1px solid #cbd5e1;background:#f8fafc;color:#1e293b;font-size:0.74rem;font-weight:900;padding:4px 9px;border-radius:8px;cursor:pointer;font-family:'Cairo',sans-serif;">
          🖨️ معاينة / طباعة
        </button>
      </div>
    ` : '';

    const quickCorrectHtml = (!isUser && isPartnerAdmin) ? `
      <div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(15,23,42,0.07);">
        <button type="button" onclick="toggleAiInlineCorrectBox(${idx})" style="border:none;background:transparent;color:#059669;font-size:0.74rem;font-weight:900;cursor:pointer;padding:0;">
          ✏️ علّم / صحّح للمستشار (احفظها في الذاكرة الدائمة)
        </button>
        <div id="ai-correct-box-${idx}" style="display:none;margin-top:6px;background:#f8fafc;border:1.5px solid #10b981;border-radius:10px;padding:8px;">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <input id="ai-correct-input-${idx}" type="text" class="form-control" style="flex:1;min-width:190px;font-size:0.8rem;font-weight:700;padding:5px 8px;" placeholder="اكتب التصحيح أو القاعدة اللي عايزه يفتكرها للأبد..." />
            <select id="ai-correct-cat-${idx}" class="form-control" style="max-width:150px;font-size:0.76rem;font-weight:800;padding:4px 6px;">
              <option value="general">📌 قاعدة عامة</option>
              <option value="terminology">🏷️ مصطلح مصنع</option>
              <option value="clients">🤝 عملاء</option>
              <option value="financials">💰 مالي (سري)</option>
              <option value="style">🗣️ أسلوب كلام</option>
            </select>
            <button type="button" class="btn btn-sm" style="background:#059669;color:#fff;font-weight:900;" onclick="submitAiInlineCorrection(${idx})">💾 احفظ</button>
          </div>
          <div id="ai-correct-status-${idx}" style="display:none;margin-top:5px;font-size:0.76rem;font-weight:800;"></div>
        </div>
      </div>
    ` : '';

    const q = !isUser ? m.quotationDraft : null;
    const quoteCardHtml = q ? `
      <div style="margin-top:12px;background:#f0fdf4;border:2px solid #16a34a;border-radius:12px;padding:12px;">
        <div style="font-weight:900;color:#166534;font-size:0.9rem;margin-bottom:6px;">
          📄 مسودة عرض السعر جاهزة — العميل: ${escapeAiHtml(q.clientName)} (الصافي: ${Number(q.netTotal || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م)
        </div>
        <textarea id="ai-quote-text-${idx}" class="form-control" rows="7" style="font-size:0.82rem;font-weight:700;line-height:1.55;background:#fff;border-color:#16a34a;margin-bottom:8px;">${escapeAiHtml(q.whatsappText || '')}</textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px;">
          <label style="font-weight:800;font-size:0.78rem;margin:0;">📱 رقم واتساب العميل:</label>
          <input id="ai-quote-phone-${idx}" type="text" class="form-control" dir="ltr" value="${escapeAiHtml(q.clientPhone || '')}" placeholder="010xxxxxxxx" style="max-width:200px;font-weight:800;padding:5px 8px;" />
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          <button type="button" class="btn btn-sm" style="background:#0f766e;color:#fff;font-weight:900;" onclick="sendAiDraftQuotationWhatsApp(${idx}, 'self')">
            📲 ابعتهولي على واتسابي الأول للمراجعة
          </button>
          <button type="button" class="btn btn-sm" style="background:#25D366;color:#fff;font-weight:900;" onclick="sendAiDraftQuotationWhatsApp(${idx}, 'client')">
            📨 إرسال للعميل مباشرة على واتساب
          </button>
          <button type="button" class="btn btn-sm btn-outline" style="border-color:#0369a1;color:#0369a1;font-weight:900;" onclick="openAiDraftInOfficialQuotationsModal()">
            📝 فتحه في شاشة عروض الأسعار (PDF)
          </button>
        </div>
        <div id="ai-quote-status-${idx}" style="display:none;margin-top:8px;font-weight:900;font-size:0.82rem;"></div>
      </div>
    ` : '';

    const cd = (!isUser && isPartnerAdmin) ? m.correctionDraft : null;
    const correctionCardHtml = cd ? `
      <div style="margin-top:12px;background:#fffbeb;border:2px solid #d97706;border-radius:12px;padding:12px;">
        <div style="font-weight:900;color:#92400e;font-size:0.88rem;margin-bottom:6px;">
          🛠️ مسودة تصحيح محاسبي مقترحة (لا تُنفّذ إلا باعتمادك)
        </div>
        <div style="font-size:0.82rem;font-weight:800;color:#0f172a;line-height:1.6;margin-bottom:8px;">
          • <strong>العنوان:</strong> ${escapeAiHtml(cd.title || '')}<br/>
          • <strong>التفاصيل والأثر:</strong> ${escapeAiHtml(cd.reason || '')}<br/>
          ${cd.amountEgp > 0 ? `• <strong>المبلغ:</strong> ${Number(cd.amountEgp).toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م (${cd.direction === 'out' ? 'منصرف' : 'وارد'}) — بتاريخ ${escapeAiHtml(cd.date || '')}<br/>` : ''}
          ${cd.description ? `• <strong>البيان:</strong> ${escapeAiHtml(cd.description)}` : ''}
        </div>
        <button id="ai-cor-btn-${idx}" type="button" class="btn btn-sm" ${cd.applied ? 'disabled' : ''} style="background:linear-gradient(135deg,#059669,#047857);color:#fff;font-weight:900;border-radius:9px;" onclick="approveAndApplyAiCorrectionDraft(${idx}, '${escapeAiHtml(cd.draftId || '')}')">
          ${cd.applied ? '✅ تم الاعتماد والتنفيذ' : '✅ اعتمد ونفّذ التصحيح الآن (للشركاء فقط)'}
        </button>
        <div id="ai-cor-status-${idx}" style="display:${cd.applied ? 'block' : 'none'};margin-top:7px;font-weight:900;font-size:0.8rem;color:#047857;">
          ${cd.applied ? `✅ تم التنفيذ بنجاح: ${escapeAiHtml(cd.appliedSummary || '')}` : ''}
        </div>
      </div>
    ` : '';

    const toolsArr = !isUser && Array.isArray(m.toolsUsed) ? m.toolsUsed : [];
    const toolsBadgeHtml = toolsArr.length > 0 ? `
      <span style="display:inline-block;margin-right:6px;padding:1px 7px;border-radius:999px;background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;font-size:0.68rem;font-weight:900;">
        🧮 حُسب برمجياً: ${escapeAiHtml(toolsArr.map(t => AI_TOOL_AR_LABELS[t] || t).slice(0, 3).join(' + '))}
      </span>
    ` : '';

    const tu = (!isUser && isPartnerAdmin && m.turnUsage) ? m.turnUsage : null;
    const costBadgeHtml = tu ? `
      <span style="display:inline-block;margin-right:5px;padding:1px 7px;border-radius:999px;background:${tu.routingMode === 'hybrid' ? '#fef3c7' : '#e0f2fe'};color:${tu.routingMode === 'hybrid' ? '#92400e' : '#0369a1'};font-size:0.68rem;font-weight:900;">
        ${tu.routingMode === 'hybrid'
          ? `💰 التكلفة: ${Number(tu.costEgp || 0).toFixed(2)} ج.م`
          : '🆓 0 ج.م'}
      </span>
    ` : '';

    const isProMsg = !isUser && String(m.usedModel || '').includes('pro');

    return `
      <div style="display:flex;justify-content:${isUser ? 'flex-start' : 'flex-end'};margin-bottom:10px;">
        <div style="max-width:92%;padding:10px 14px;border-radius:14px;${isUser
          ? 'background:linear-gradient(135deg,#0f766e,#0d9488);color:#fff;border-bottom-right-radius:4px;'
          : `background:var(--bg-card);color:var(--text-main);border:1.5px solid ${isProMsg ? '#7c3aed' : 'var(--border-color)'};border-bottom-left-radius:4px;box-shadow:0 2px 8px rgba(15,23,42,0.06);`}">
          <div style="font-size:0.72rem;font-weight:800;opacity:0.92;margin-bottom:5px;display:flex;flex-wrap:wrap;align-items:center;gap:4px;">
            <span>${isUser
              ? `👤 ${escapeAiHtml(currentUser?.name || 'أنت')}${m.imageThumb ? ' • 📷 مرفق صورة' : ''}`
              : `${isProMsg ? '👑' : '🤖'} المستشار الذكي ${m.engine === 'gemini' ? `(${escapeAiHtml(formatAiModelDisplayLabel(m.usedModel || _aiAdvisorStatus?.model))}${m.analyzedImage ? ' • 📷 قرأ الصورة' : ''})` : '(محلي)'}`}</span>
            ${toolsBadgeHtml}
            ${costBadgeHtml}
          </div>
          ${(isUser && m.imageThumb) ? `
            <div style="margin-bottom:6px;">
              <img src="${m.imageThumb}" alt="صورة مرفقة" style="max-width:220px;max-height:170px;border-radius:10px;border:2px solid rgba(255,255,255,0.65);display:block;" />
            </div>
          ` : ''}
          <div style="font-size:0.88rem;line-height:1.65;font-weight:${isUser ? '700' : '600'};">
            ${isUser ? escapeAiHtml(m.text) : formatAiReplyHtml(m.text)}
          </div>
          ${actionsHtml}
          ${savedMemHtml}
          ${correctionCardHtml}
          ${quoteCardHtml}
          ${exportReportBarHtml}
          ${quickCorrectHtml}
        </div>
      </div>
    `;
  }).join('') + (_aiAdvisorLoading ? `
    <div style="display:flex;justify-content:flex-end;margin-bottom:10px;">
      <div style="padding:10px 14px;border-radius:14px;background:rgba(124,58,237,0.08);border:1.5px dashed #7c3aed;color:#5b21b6;font-weight:900;font-size:0.86rem;">
        🧠 جاري التحليل ومراجعة بيانات المصنع الحية عبر Gemini AI...
      </div>
    </div>
  ` : '');
}

function refreshAiAdvisorBody() {
  const box = document.getElementById('ai-advisor-messages-box');
  if (box) {
    box.innerHTML = renderAiAdvisorMessagesHtml();
    box.scrollTop = box.scrollHeight;
  }
  const badge = document.getElementById('ai-advisor-status-badge');
  if (badge && _aiAdvisorStatus) {
    if (_aiAdvisorStatus.configured) {
      const isHybrid = _aiAdvisorStatus.routingMode === 'hybrid';
      badge.style.background = isHybrid ? '#ede9fe' : '#dcfce7';
      badge.style.color = isHybrid ? '#5b21b6' : '#166534';
      const mdlLbl = isHybrid ? '⚡ هجين ذكي (Pro للشركاء)' : `${formatAiModelDisplayLabel(_aiAdvisorStatus.model)} مجاني`;
      const toolsTag = _aiAdvisorStatus.supportsFunctionCalling ? ' • 🧮 أدوات دقيقة' : '';
      const visTag = _aiAdvisorStatus.supportsVision ? ' • 📷 صور' : '';
      badge.textContent = `🟢 ${mdlLbl}${toolsTag}${visTag} (متبقي ${_aiAdvisorStatus.remainingToday}/${_aiAdvisorStatus.dailyLimit})`;
    } else if (_aiAdvisorStatus.offlineBridge) {
      badge.style.background = '#fef3c7';
      badge.style.color = '#92400e';
      badge.textContent = '📴 الوضع المحلي السريع (السيرفر السحابي غير متاح الآن)';
    } else {
      badge.style.background = '#fef3c7';
      badge.style.color = '#92400e';
      badge.textContent = '⚙️ بانتظار وضع مفتاح Gemini المجاني (يعمل محلياً مؤقتاً)';
    }
  }
  const memBtn = document.getElementById('ai-advisor-memory-btn');
  if (memBtn && _aiAdvisorStatus && typeof _aiAdvisorStatus.memoryCount === 'number') {
    memBtn.textContent = `🧠 الذاكرة (${_aiAdvisorStatus.memoryCount})`;
  }
}

function buildLiveErpSnapshotForAi() {
  try {
    const showPrices = typeof canSeeFinancialPrices === 'function' && canSeeFinancialPrices();
    if (!showPrices) {
      const pallets = Array.isArray(state?.pallets) ? state.pallets : [];
      const inStock = pallets.filter(p => p && p.status === 'in_stock');
      const totalStockSheets = inStock.reduce((s, p) => s + Number(p.sheetsCount || 0), 0);
      const orders = Array.isArray(state?.productionOrders) ? state.productionOrders : [];
      const readyForDispatchCount = orders.filter(o => o && (o.stage === 'ready_for_car_dispatch' || o.status === 'ready_for_car_dispatch')).length;
      const logsRemainingCount = (Array.isArray(state?.logItems) ? state.logItems : []).filter(l => l && l.status === 'in_stock').length;
      return {
        warehouseOnlySafe: {
          computedAt: new Date().toISOString(),
          totalStockSheets,
          readyForDispatchCount,
          logsRemainingCount
        }
      };
    }
    const snap = { computedAt: new Date().toISOString() };

    if (typeof computePartnerCustodyMetrics === 'function') {
      const ab = computePartnerCustodyMetrics('abdelmonem', 'unsettled');
      const wh = computePartnerCustodyMetrics('wahdan', 'unsettled');
      snap.partnerCustody = {
        abdelmonem: {
          partnerName: 'م. عبدالمنعم',
          liveBalanceEgp: Number(ab?.liveBalance ?? ab?.closingBalance ?? 0),
          initialOpeningBalanceEgp: Number(ab?.initialOpeningBalance || 0),
          openingBalanceEgp: Number(ab?.openingBalance || 0),
          openInflowsEgp: Number(ab?.totalIn || 0),
          openOutflowsEgp: Number(ab?.totalOut || 0),
          openTxsCount: Number(ab?.openTxsCount || 0),
          latestSettlementCode: ab?.latestClosed?.code || ''
        },
        wahdan: {
          partnerName: 'م. وهدان',
          liveBalanceEgp: Number(wh?.liveBalance ?? wh?.closingBalance ?? 0),
          initialOpeningBalanceEgp: Number(wh?.initialOpeningBalance || 0),
          openingBalanceEgp: Number(wh?.openingBalance || 0),
          openInflowsEgp: Number(wh?.totalIn || 0),
          openOutflowsEgp: Number(wh?.totalOut || 0),
          openTxsCount: Number(wh?.openTxsCount || 0),
          latestSettlementCode: wh?.latestClosed?.code || ''
        }
      };
    }

    if (typeof computeAccountsTreasurySettlementMetrics === 'function') {
      const at = computeAccountsTreasurySettlementMetrics('unsettled');
      snap.accountsTreasury = {
        liveBalanceEgp: Number(at?.closingBalance || 0),
        openingBalanceEgp: Number(at?.openingBalance || 0),
        openReceiptsEgp: Number(at?.totalReceipts || 0),
        openDisbursementsEgp: Number(at?.totalDisbursements || 0),
        openTxsCount: Number(at?.openTxsCount || 0),
        latestSettlementCode: at?.latestClosed?.code || ''
      };
    }

    if (typeof computeFxCurrencyVaultMetrics === 'function') {
      const fx = computeFxCurrencyVaultMetrics();
      snap.fxCurrencyVault = (fx?.summaries || []).map(x => ({
        currency: x.code,
        liveBalance: Number(x.liveBalance || 0),
        openingBalance: Number(x.openingBalance || 0),
        totalIn: Number(x.totalIn || 0),
        totalOut: Number(x.totalOut || 0)
      }));
    }

    if (typeof computePalletDepositVaultMetrics === 'function') {
      const pd = computePalletDepositVaultMetrics();
      snap.palletDepositVault = {
        liveVaultBalanceEgp: Number(pd?.liveVaultBalance || 0),
        openingBalanceEgp: Number(pd?.openingBalance || 0),
        totalCollectedCashEgp: Number(pd?.totalCollected || 0),
        totalRefundedCashEgp: Number(pd?.totalRefunded || 0),
        activeDepositClientsCount: Number(pd?.activeDepositClientsCount || 0),
        totalPalletsAtAllClients: Number(pd?.totalPalletsAtAllClients || 0)
      };
    }

    if (typeof computeCompanyCreditVisaSummary === 'function') {
      const cv = computeCompanyCreditVisaSummary();
      snap.companyCreditVisa = {
        totalPurchasesEgp: Number(cv?.totalPurchases || 0),
        totalSettledEgp: Number(cv?.totalSettled || 0),
        outstandingEgp: Number(cv?.outstanding || 0),
        nextDebitDateStr: cv?.nextDebitDateStr || '',
        daysUntilDebit: Number(cv?.daysUntilDebit || 0)
      };
    }

    if (typeof computeIndependentFollowUpLedgers === 'function') {
      const fl = computeIndependentFollowUpLedgers();
      snap.banksAccounts = (fl?.bankAccountsSummary || []).map(b => ({
        bankName: b.bankName,
        accountNumber: b.accountNumber || '',
        currency: b.currency || 'EGP',
        lastActualBalance: Number(b.lastActualBalanceAmount || 0),
        currentCalculatedBalance: Number(b.currentBalance || 0),
        totalDeposits: Number(b.totalDeposits || 0),
        totalWithdrawals: Number(b.totalWithdrawals || 0)
      }));
      snap.workerLoansRemainingEgp = Number(fl?.totalLoansRemaining || 0);
      snap.sisterCompaniesNetEgp = Number(fl?.sisterNet || 0);
      snap.assetsTotalOutEgp = Number(fl?.assetTotalOut || 0);
    }

    if (typeof computeAdminCustodyAndTimesheetMetrics === 'function') {
      try {
        const adm = computeAdminCustodyAndTimesheetMetrics('', 'unsettled');
        if (adm) {
          snap.adminManagerCustody = {
            liveBalanceEgp: Number(adm.netBalance ?? adm.closingBalance ?? adm.liveBalance ?? 0),
            openInflowsEgp: Number(adm.totalIn || 0),
            openOutflowsEgp: Number(adm.totalOut || 0)
          };
        }
      } catch (_) {}
    }

    if (Array.isArray(state?.clientCompensations)) {
      const comps = state.clientCompensations.filter(Boolean);
      const approved = comps.filter(c => c.status === 'approved');
      const pending = comps.filter(c => c.status === 'pending_partner_approval');
      snap.clientCompensations = {
        totalCount: comps.length,
        approvedCount: approved.length,
        pendingPartnerApprovalCount: pending.length,
        approvedFinancialEgp: +approved.filter(c => c.kind === 'financial').reduce((s, c) => s + Number(c.amountEgp || 0), 0).toFixed(2),
        approvedProductSheets: approved.filter(c => c.kind === 'product').reduce((s, c) => s + Number(c.totalSheets || 0), 0)
      };
    }

    const ordersList = Array.isArray(state?.productionOrders) ? state.productionOrders : [];
    snap.readyForCarDispatchCount = ordersList.filter(o => o && (o.stage === 'ready_for_car_dispatch' || o.status === 'ready_for_car_dispatch')).length;

    return snap;
  } catch (err) {
    console.warn('buildLiveErpSnapshotForAi error:', err);
    return null;
  }
}

async function sendAiAdvisorMessage(overrideText = '', mode = 'chat') {
  if (_aiAdvisorLoading) return;
  unlockAiAdvisorAudioElement();
  // Always capture the LIVE visible screen/modal right before sending!
  if (!isAiAdvisorModalCurrentlyOpen()) {
    captureCurrentScreenContextForAi();
  }
  const inp = document.getElementById('ai-advisor-text-input');
  const msgText = String(overrideText || inp?.value || '').trim();
  const attachedImg = _aiPendingImage ? { ..._aiPendingImage } : null;
  if (!msgText && !attachedImg && mode !== 'audit_radar') return;
  if (inp && !overrideText) inp.value = '';
  if (attachedImg) clearAiAdvisorPendingImage();

  const userDisplayText = msgText || (attachedImg ? `📷 تحليل الصورة المرفقة (${attachedImg.fileName})` : '🛡️ فحص أخطاء وتلاعب المخزن والحسابات الآن');
  _aiAdvisorHistory.push({
    role: 'user',
    text: userDisplayText,
    imageThumb: attachedImg ? attachedImg.dataUrl : ''
  });
  _aiAdvisorLoading = true;
  _aiFloatingToastDismissed = false;
  refreshAiAdvisorBody();
  updateAiLiveCallUiState();

  let base = getAiAdvisorBridgeBaseUrl();
  try {
    if (!base || _aiAdvisorStatus?.offlineBridge) {
      const fresh = await refreshAiBridgeUrlFromFirebase();
      if (fresh) base = fresh;
    }
    if (base) {
      if (attachedImg && _aiAdvisorStatus && _aiAdvisorStatus.supportsVision !== true) {
        _aiAdvisorHistory.push({
          role: 'assistant',
          engine: 'local',
          text: '⚠️ تم تفعيل Gemini 2.5 Flash للنصوص والحسابات بالفعل، لكن ميزة قراءة الصور تحتاج تحديث حزمة السيرفر السحابي (al_asimah_vps_v349.tar.gz) أولاً — بمجرد رفعها سأقرأ صور الفواتير والتحويلات تلقائياً!',
          actions: []
        });
        return;
      }
      const doChatCall = async (targetBase) => {
        const res = await fetch(`${targetBase}/api/ai/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: currentUser?.id || '',
            message: msgText,
            mode,
            activeScreen: _aiCapturedScreenCtx,
            liveErpSnapshot: buildLiveErpSnapshotForAi(),
            image: attachedImg ? {
              base64: attachedImg.base64,
              mimeType: attachedImg.mimeType,
              fileName: attachedImg.fileName
            } : null,
            history: _aiAdvisorHistory.slice(-7, -1).map(h => ({ role: h.role, text: h.text }))
          })
        });
        return { res, data: await res.json() };
      };

      let callOut = null;
      try {
        callOut = await doChatCall(base);
      } catch (netErr) {
        const fresh = await refreshAiBridgeUrlFromFirebase();
        if (fresh && fresh !== base) {
          base = fresh;
          callOut = await doChatCall(fresh);
        } else {
          throw netErr;
        }
      }
      const { res, data } = callOut;
      if (res.ok && data.ok) {
        if (data.status) _aiAdvisorStatus = data.status;
        if (data.quotationDraft) _aiAdvisorLastQuotationDraft = data.quotationDraft;
        _aiAdvisorHistory.push({
          role: 'assistant',
          engine: 'gemini',
          usedModel: data.usedModel || data.status?.model || 'gemini-2.5-flash',
          routedTier: data.routedTier || 'flash',
          toolsUsed: Array.isArray(data.toolsUsed) ? data.toolsUsed : [],
          turnUsage: data.turnUsage || null,
          analyzedImage: Boolean(data.analyzedImage),
          text: data.reply || '',
          actions: data.actions || [],
          quotationDraft: data.quotationDraft || null,
          correctionDraft: data.correctionDraft || null,
          savedMemoryRule: data.savedMemoryRule || null
        });
        if (data.spokenSummary || data.reply) {
          speakAiAdvisorNaturally(data.spokenSummary || data.reply);
        }
        return;
      }
      if (data?.error === 'AI_NOT_CONFIGURED') {
        _aiAdvisorStatus = { ...(_aiAdvisorStatus || {}), configured: false, offlineBridge: false };
        const adminHint = (typeof isFullAdmin === 'function' && isFullAdmin(currentUser))
          ? '\n\n💡 لتفعيل الذكاء الاصطناعي الكامل (Gemini المجاني)، اضغط زر «⚙️ إعداد Gemini» بالأعلى والصق مفتاحك المجاني من Google AI Studio.'
          : '';
        let fallbackReply = 'لم يتم تفعيل مفتاح Gemini AI على السيرفر السحابي بعد.' + adminHint;
        if (typeof runLocalSmartAiCommandFallback === 'function') {
          const localRes = runLocalSmartAiCommandFallback(msgText);
          if (localRes) fallbackReply = localRes + adminHint;
        }
        _aiAdvisorHistory.push({ role: 'assistant', engine: 'local', text: fallbackReply, actions: [] });
        return;
      }
      throw new Error(data?.error || 'تعذر الاتصال بالمستشار الذكي');
    }

    // Offline bridge fallback
    const localHint = '📴 تعذر الوصول للسيرفر السحابي لحظياً (ربما يتم إعادة تشغيل السيرفر الآن) — حاول مرة أخرى بعد 5 ثوانٍ أو اعمل تحديث للصفحة.';
    _aiAdvisorHistory.push({ role: 'assistant', engine: 'local', text: localHint, actions: [] });
  } catch (err) {
    _aiAdvisorHistory.push({ role: 'assistant', engine: 'local', text: `⚠️ ${err.message}`, actions: [] });
  } finally {
    _aiAdvisorLoading = false;
    refreshAiAdvisorBody();
    updateAiLiveCallUiState();
  }
}

function startAiAdvisorSpeechRecognition() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    alert('⚠️ متصفحك الحالي لا يدعم الإدخال الصوتي — استخدم متصفح Chrome أو Edge.');
    _aiLiveCallActive = false;
    updateAiLiveCallUiState();
    return;
  }
  try {
    if (_aiAdvisorRecognition && _aiAdvisorListening) {
      _aiAdvisorRecognition.onend = null;
      _aiAdvisorRecognition.stop();
    }
  } catch (_) {}
  try {
    const rec = new SpeechRec();
    _aiAdvisorRecognition = rec;
    rec.lang = 'ar-EG';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    _aiAdvisorListening = true;
    updateAiLiveCallUiState();

    let gotResult = false;
    rec.onresult = (ev) => {
      gotResult = true;
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      _aiAdvisorListening = false;
      updateAiLiveCallUiState();
      if (transcript.trim()) {
        sendAiAdvisorMessage(transcript.trim(), 'chat');
      } else if (_aiLiveCallActive) {
        setTimeout(() => { if (_aiLiveCallActive && !_aiIsSpeakingNow && !_aiAdvisorLoading) startAiAdvisorSpeechRecognition(); }, 400);
      }
    };
    rec.onerror = (ev) => {
      _aiAdvisorListening = false;
      const errCode = String(ev?.error || '');
      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        _aiLiveCallActive = false;
        alert('⚠️ يرجى السماح بصلاحية الميكروفون للمتصفح عشان تقدر تتكلم مع المستشار الذكي.');
      }
      updateAiLiveCallUiState();
    };
    rec.onend = () => {
      _aiAdvisorListening = false;
      updateAiLiveCallUiState();
      // Keep listening seamlessly across ANY screen or modal while Live Call is active!
      if (!gotResult && _aiLiveCallActive && !_aiIsSpeakingNow && !_aiAdvisorLoading) {
        setTimeout(() => {
          if (_aiLiveCallActive && !_aiIsSpeakingNow && !_aiAdvisorLoading && !_aiAdvisorListening) {
            startAiAdvisorSpeechRecognition();
          }
        }, 450);
      }
    };
    rec.start();
  } catch (_) {
    _aiAdvisorListening = false;
    updateAiLiveCallUiState();
  }
}

function toggleAiAdvisorVoiceInput() {
  unlockAiAdvisorAudioElement();
  if (_aiIsSpeakingNow) {
    stopAiAdvisorAudioAndMic(false);
    startAiAdvisorSpeechRecognition();
    return;
  }
  if (_aiAdvisorListening && _aiAdvisorRecognition) {
    try { _aiAdvisorRecognition.onend = null; _aiAdvisorRecognition.stop(); } catch (_) {}
    _aiAdvisorListening = false;
    updateAiLiveCallUiState();
    return;
  }
  startAiAdvisorSpeechRecognition();
}

function toggleAiAdvisorLiveCallMode() {
  unlockAiAdvisorAudioElement();
  if (_aiLiveCallActive) {
    stopAiAdvisorAudioAndMic(true);
    return;
  }
  if (typeof aiTtsEnabled !== 'undefined') aiTtsEnabled = true;
  _aiLiveCallActive = true;
  _aiFloatingToastDismissed = false;
  updateAiLiveCallUiState();
  startAiAdvisorSpeechRecognition();
}

function interruptAiAndListenNow() {
  unlockAiAdvisorAudioElement();
  stopAiAdvisorAudioAndMic(false);
  startAiAdvisorSpeechRecognition();
}

function closeAiAdvisorModalKeepLive() {
  // Closing the modal minimizes Live Call into the persistent floating pill instead of killing it!
  if (typeof closeModal === 'function') closeModal();
  setTimeout(() => renderFloatingAiAdvisorWidget(), 40);
}

async function openGeminiAiAdvisorModal() {
  if (!canCurrentUserAccessAiAdvisor(currentUser)) {
    alert('⛔ المستشار الذكي غير مفعّل لحسابك حالياً — يمكن للإدارة (عبد المنعم / وهدان) تفعيله لك من الإعدادات.');
    return;
  }
  unlockAiAdvisorAudioElement();
  captureCurrentScreenContextForAi();
  const modalRoot = document.getElementById('modal-root');
  if (!modalRoot) return;
  const isAdmin = typeof isFullAdmin === 'function' && isFullAdmin(currentUser);
  const chips = getAiAdvisorQuickChips();

  modalRoot.innerHTML = `
    <div class="modal-backdrop" onclick="if(event.target===this){closeAiAdvisorModalKeepLive();}">
      <div class="modal-box" style="max-width:860px;display:flex;flex-direction:column;max-height:92vh;">
        <div class="card-header" style="border-bottom:2px solid #7c3aed;padding-bottom:10px;flex-shrink:0;">
          <div>
            <div class="card-title" style="color:#5b21b6;display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span>🤖 المستشار الذكي — مصنع العاصمة (Gemini AI)</span>
              <span id="ai-advisor-status-badge" style="font-size:0.72rem;padding:3px 9px;border-radius:999px;background:#e0f2fe;color:#0369a1;font-weight:900;">
                ⏳ جاري فحص الاتصال...
              </span>
              <span id="ai-advisor-voice-engine-tag" style="display:${_aiLastVoiceEngineLabel ? 'inline-block' : 'none'};font-size:0.7rem;padding:3px 8px;border-radius:999px;background:#f3e8ff;color:#6b21a8;font-weight:900;">
                ${escapeAiHtml(_aiLastVoiceEngineLabel)}
              </span>
            </div>
            <small style="color:var(--text-muted);font-weight:700;">
              محادثة صوتية لايف مستمرة عبر كل الشاشات • يقرأ الشاشة المفتوحة • أرقام المصنع الحية حسب صلاحيتك (${escapeAiHtml(currentUser?.name || '')})
            </small>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button id="ai-advisor-live-call-btn" type="button" class="btn btn-sm" style="background:linear-gradient(135deg,#16a34a,#047857);color:#fff;font-weight:900;" onclick="toggleAiAdvisorLiveCallMode()" title="اضغط مرة واحدة للتحدث المستمر حتى لو فتحت شاشات تانية">
              📞 مكالمة لايف
            </button>
            <button id="ai-advisor-voice-gender-btn" type="button" class="btn btn-sm btn-outline" style="font-weight:800;" onclick="toggleAiAdvisorVoiceGender()" title="تبديل صوت المستشار بين سيدة أو رجل">
              ${getAiAdvisorVoiceGender() === 'male' ? '👨 صوت: شاكر' : '👩 صوت: سلمى'}
            </button>
            ${isAdmin ? `
              <button id="ai-advisor-memory-btn" type="button" class="btn btn-sm" style="background:#059669;color:#fff;font-weight:900;" onclick="openAiAdvisorMemoryModal()" title="إدارة ذاكرة المصنع الدائمة والقواعد التي تعلّمها المستشار">
                🧠 الذاكرة${typeof _aiAdvisorStatus?.memoryCount === 'number' ? ` (${_aiAdvisorStatus.memoryCount})` : ''}
              </button>
              <button type="button" class="btn btn-sm" style="background:#7c3aed;color:#fff;font-weight:900;" onclick="openAiAdvisorConfigModal()" title="إعداد مفتاح Gemini المجاني والسقف اليومي وصلاحيات المستخدمين">
                ⚙️ إعداد Gemini
              </button>
            ` : ''}
            <button type="button" class="btn btn-sm btn-outline" onclick="aiTtsEnabled=!aiTtsEnabled; if(!aiTtsEnabled) stopAiAdvisorAudioAndMic(false); this.textContent=aiTtsEnabled?'🔊 صوت: شغال':'🔇 صوت: صامت';" title="تشغيل أو إيقاف الصوت">
              ${typeof aiTtsEnabled !== 'undefined' && aiTtsEnabled ? '🔊 صوت: شغال' : '🔇 صوت: صامت'}
            </button>
            <button type="button" class="btn btn-sm btn-outline" onclick="_aiAdvisorHistory=[]; refreshAiAdvisorBody();" title="مسح المحادثة">🧹</button>
            <button type="button" class="btn btn-sm btn-outline" onclick="closeAiAdvisorModalKeepLive()" title="تصغير الشات (لو المكالمة اللايف شغالة هتفضل مكملة فوق الشاشة)">✕</button>
          </div>
        </div>

        <div id="ai-live-call-banner" style="display:none;align-items:center;justify-content:space-between;gap:10px;background:rgba(22,163,74,0.12);border:2px solid #16a34a;border-radius:10px;padding:8px 12px;margin-top:8px;flex-shrink:0;">
          <span id="ai-live-call-status-text" style="font-weight:900;color:#166534;font-size:0.86rem;">🎙️ المكالمة اللايف شغالة — اتفضل اتكلم!</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm" style="background:#0284c7;color:#fff;font-weight:900;" onclick="interruptAiAndListenNow()">🎙️ قاطع وتكلم الآن</button>
            <button type="button" class="btn btn-sm btn-danger" style="font-weight:900;" onclick="stopAiAdvisorAudioAndMic(true)">🔴 إنهاء</button>
          </div>
        </div>

        <div style="display:flex;gap:6px;flex-wrap:wrap;padding:8px 0;flex-shrink:0;">
          ${chips.map((c) => `
            <button type="button" class="btn btn-sm btn-outline" style="font-size:0.75rem;font-weight:800;border-color:${c.mode === 'audit_radar' ? '#dc2626' : (c.action === 'pick_image' ? '#0f766e' : '#7c3aed')};color:${c.mode === 'audit_radar' ? '#b91c1c' : (c.action === 'pick_image' ? '#0f766e' : '#5b21b6')};padding:4px 9px;" onclick="${c.action === 'pick_image' ? 'triggerAiAdvisorImagePicker()' : `sendAiAdvisorMessage('${escapeAiHtml(c.text).replace(/'/g, "\\'")}', '${c.mode || 'chat'}')`}">
              ${escapeAiHtml(c.label)}
            </button>
          `).join('')}
        </div>

        <div id="ai-advisor-messages-box" style="flex:1;min-height:280px;max-height:52vh;overflow-y:auto;background:var(--bg-elevated);border:1.5px solid var(--border-color);border-radius:12px;padding:12px;margin-bottom:8px;">
          ${renderAiAdvisorMessagesHtml()}
        </div>

        <div id="ai-advisor-image-preview" style="display:none;align-items:center;gap:10px;padding:7px 10px;margin-bottom:8px;border-radius:10px;background:rgba(124,58,237,0.08);border:1.5px solid #7c3aed;flex-shrink:0;"></div>

        <input id="ai-advisor-image-input" type="file" accept="image/*" style="display:none;" onchange="handleAiAdvisorImageInputChange(event)" />

        <form onsubmit="event.preventDefault(); sendAiAdvisorMessage();" style="display:flex;gap:6px;align-items:center;flex-shrink:0;flex-wrap:wrap;">
          <button id="ai-advisor-mic-btn" type="button" class="btn" style="background:#dc2626;color:#fff;font-weight:900;white-space:nowrap;" onclick="toggleAiAdvisorVoiceInput()">
            🎙️ تكلم
          </button>
          <button id="ai-advisor-img-btn" type="button" class="btn" style="background:#0f766e;color:#fff;font-weight:900;white-space:nowrap;" onclick="triggerAiAdvisorImagePicker()" title="أرفق صورة فاتورة أو تحويل أو لقطة شاشة ليقرأها المستشار (أو الصق بـ Ctrl+V)">
            📷 صورة
          </button>
          <input id="ai-advisor-text-input" type="text" class="form-control" onpaste="handleAiAdvisorPasteEvent(event)" placeholder="اسأل بالعامية أو الصق صورة (Ctrl+V)... مثال: راجع حساب الجيزة" style="flex:1;min-width:170px;font-weight:700;" autocomplete="off" />
          <button type="submit" class="btn btn-primary" style="font-weight:900;white-space:nowrap;">
            إرسال ➤
          </button>
        </form>
      </div>
    </div>
  `;

  await fetchAiAdvisorStatus();
  refreshAiAdvisorBody();
  updateAiLiveCallUiState();
  setTimeout(() => { document.getElementById('ai-advisor-text-input')?.focus(); }, 60);
}

// Seamlessly upgrade the existing Smart AI Assistant button + mount persistent floating widget on ALL screens!
(function hookGeminiAdvisorIntoExistingSmartAi() {
  const prevOpen = typeof window.openSmartAiAssistantModal === 'function' ? window.openSmartAiAssistantModal : null;
  window._legacyOpenSmartAiAssistantModal = prevOpen;
  window.openSmartAiAssistantModal = function() {
    openGeminiAiAdvisorModal();
  };

  if (typeof window.render === 'function' && !window._aiWrappedRender) {
    const origRender = window.render;
    window._aiWrappedRender = true;
    window.render = function(...args) {
      const res = origRender.apply(this, args);
      try { renderFloatingAiAdvisorWidget(); } catch (_) {}
      return res;
    };
  }
  if (typeof window.closeModal === 'function' && !window._aiWrappedCloseModal) {
    const origClose = window.closeModal;
    window._aiWrappedCloseModal = true;
    window.closeModal = function(...args) {
      const res = origClose.apply(this, args);
      setTimeout(() => { try { renderFloatingAiAdvisorWidget(); } catch (_) {} }, 30);
      return res;
    };
  }
  // Pre-warm speechSynthesis voices list (for Edge Salma Neural voice) + keep floating widget synced
  try { if ('speechSynthesis' in window) window.speechSynthesis.getVoices(); } catch (_) {}
  setTimeout(() => renderFloatingAiAdvisorWidget(), 350);
  setInterval(() => {
    try {
      const host = document.getElementById('al-asimah-floating-ai-widget');
      const canShow = typeof currentUser !== 'undefined' && currentUser && canCurrentUserAccessAiAdvisor(currentUser);
      if (canShow && (!host || host.style.display === 'none') && !isAiAdvisorModalCurrentlyOpen()) {
        renderFloatingAiAdvisorWidget();
      } else if (!canShow && host && host.style.display !== 'none') {
        renderFloatingAiAdvisorWidget();
      }
    } catch (_) {}
  }, 1500);
})();

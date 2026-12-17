// ============================================================================
// Al-Asimah Factory ERP — Multi-Session WhatsApp Chat Bridge & Media Module
// Supports: Per-user QR linking, privacy whitelist (factory users only),
// two-way sync for text + images + PDFs + Word/Excel + audio + video.
// ============================================================================
(function () {
  'use strict';

  let _pendingChatFile = null; // { file, name, mimeType, size, kind, previewUrl }
  let _waModalOpen = false;
  let _waPollTimer = null;
  let _liveBridgeSnapshot = null;
  let _lastRenderedStatusSig = '';
  let _lastLocalApiBaseOk = '';

  const FIREBASE_WA_BRIDGE_BASE = 'https://elite-grand-8a6c3-default-rtdb.firebaseio.com/al_asimah_factory_clean/whatsappBridge';

  async function fetchWithTimeout(url, options = {}, timeoutMs = 3500) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, ctrl ? { ...options, signal: ctrl.signal } : options);
      return res;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function escapeWaHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatWaBytes(bytes) {
    const n = Number(bytes || 0);
    if (!n) return '';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function mergeWhatsAppBridgeStateClient(cur, inc) {
    const c = (cur && typeof cur === 'object') ? cur : {};
    const i = (inc && typeof inc === 'object') ? inc : {};
    const cHb = Number(c.bridgeHeartbeatAt || 0);
    const iHb = Number(i.bridgeHeartbeatAt || 0);
    const newer = iHb >= cHb ? i : c;
    const cutoff = Date.now() - 10 * 60 * 1000;
    const cmdMap = new Map();
    for (const list of [c.commands, i.commands]) {
      if (!Array.isArray(list)) continue;
      for (const cmd of list) {
        if (!cmd || !cmd.id) continue;
        if (Number(cmd.createdAtMs || 0) < cutoff) continue;
        const ex = cmdMap.get(cmd.id);
        if (!ex || Number(cmd.handledAtMs || 0) >= Number(ex.handledAtMs || 0)) {
          cmdMap.set(cmd.id, cmd);
        }
      }
    }
    return {
      bridgeHeartbeatAt: Math.max(cHb, iHb),
      bridgeUrl: newer.bridgeUrl || c.bridgeUrl || i.bridgeUrl || '',
      bridgeLanUrl: newer.bridgeLanUrl || c.bridgeLanUrl || i.bridgeLanUrl || '',
      whitelistOnly: newer.whitelistOnly !== undefined ? Boolean(newer.whitelistOnly) : true,
      sessions: newer.sessions || {},
      commands: Array.from(cmdMap.values()).slice(-30)
    };
  }

  function isLocalOrTunnelOrigin() {
    try {
      const h = window.location.hostname || '';
      if (window.location.protocol === 'file:') return false;
      if (h === 'localhost' || h === '127.0.0.1' || h.endsWith('.trycloudflare.com')) return true;
      if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return true;
      return false;
    } catch (_) {
      return false;
    }
  }

  function getWaBridgeState() {
    const stBridge = (typeof state !== 'undefined' && state && state.whatsappBridge) ? state.whatsappBridge : {};
    if (_liveBridgeSnapshot && Number(_liveBridgeSnapshot.bridgeHeartbeatAt || 0) >= Number(stBridge.bridgeHeartbeatAt || 0)) {
      return _liveBridgeSnapshot;
    }
    return stBridge;
  }

  function getWaBridgeApiBase() {
    if (isLocalOrTunnelOrigin()) {
      return window.location.origin;
    }
    const b = getWaBridgeState();
    if (b && b.bridgeUrl && /^https:\/\//i.test(b.bridgeUrl)) {
      return b.bridgeUrl.replace(/\/+$/, '');
    }
    return '';
  }

  function isWaBridgeOnline() {
    const b = getWaBridgeState();
    const hb = Number(b?.bridgeHeartbeatAt || 0);
    return hb > 0 && (Date.now() - hb) < 90000;
  }

  function getUserWaSession(userId) {
    const b = getWaBridgeState();
    return (b && b.sessions && b.sessions[userId]) ? b.sessions[userId] : { status: 'disconnected', phone: '', qrDataUrl: '' };
  }

  function resolveChatMediaUrl(att) {
    if (!att) return '';
    if (att.inlineDataUrl) return att.inlineDataUrl;
    const rel = att.relPath || '';
    if (rel) {
      const apiBase = getWaBridgeApiBase();
      if (apiBase) return `${apiBase}${rel}`;
      const b = getWaBridgeState();
      if (b?.bridgeUrl) return `${String(b.bridgeUrl).replace(/\/+$/, '')}${rel}`;
    }
    return att.url || att.lanUrl || '';
  }

  function detectClientAttachmentKind(mimeType, fileName) {
    const m = String(mimeType || '').toLowerCase();
    const n = String(fileName || '').toLowerCase();
    if (m.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(n)) return 'image';
    if (m === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
    if (m.startsWith('audio/') || /\.(ogg|mp3|wav|m4a|opus|aac|webm)$/i.test(n)) return 'audio';
    if (m.startsWith('video/') || /\.(mp4|mov|mkv|avi)$/i.test(n)) return 'video';
    return 'document';
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
      reader.readAsDataURL(file);
    });
  }

  function compressImageIfNeeded(file, maxDim = 1280, quality = 0.78) {
    return new Promise((resolve) => {
      try {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          try {
            let w = img.width;
            let h = img.height;
            if (w > maxDim || h > maxDim) {
              const ratio = Math.min(maxDim / w, maxDim / h);
              w = Math.round(w * ratio);
              h = Math.round(h * ratio);
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            const dataUrl = canvas.toDataURL('image/jpeg', quality);
            URL.revokeObjectURL(url);
            resolve(dataUrl);
          } catch (_) {
            URL.revokeObjectURL(url);
            resolve('');
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          resolve('');
        };
        img.src = url;
      } catch (_) {
        resolve('');
      }
    });
  }

  function onChatAttachmentPicked(inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      if (typeof showToast === 'function') {
        showToast('⚠️ الحد الأقصى لحجم الملف هو 15 ميجابايت.', 'warning');
      } else {
        alert('الحد الأقصى لحجم الملف هو 15 ميجابايت.');
      }
      inputEl.value = '';
      return;
    }
    const kind = detectClientAttachmentKind(file.type, file.name);
    if (_pendingChatFile?.previewUrl) {
      try { URL.revokeObjectURL(_pendingChatFile.previewUrl); } catch (_) {}
    }
    _pendingChatFile = {
      file,
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      kind,
      previewUrl: kind === 'image' ? URL.createObjectURL(file) : ''
    };
    updateChatAttachmentPreviewBar();
  }

  function clearPendingChatAttachment() {
    if (_pendingChatFile?.previewUrl) {
      try { URL.revokeObjectURL(_pendingChatFile.previewUrl); } catch (_) {}
    }
    _pendingChatFile = null;
    const inp = document.getElementById('chat-file-input');
    if (inp) inp.value = '';
    updateChatAttachmentPreviewBar();
  }

  function getPendingChatAttachment() {
    return _pendingChatFile;
  }

  function renderPendingChatAttachmentPreviewHtml() {
    if (!_pendingChatFile) return '';
    const icon = _pendingChatFile.kind === 'image' ? '🖼️'
      : _pendingChatFile.kind === 'pdf' ? '📄'
      : _pendingChatFile.kind === 'audio' ? '🎙️'
      : _pendingChatFile.kind === 'video' ? '🎬'
      : '📎';
    return `
      <div style="display:flex;align-items:center;gap:10px;overflow:hidden;">
        ${_pendingChatFile.previewUrl
          ? `<img src="${_pendingChatFile.previewUrl}" alt="preview" style="width:42px;height:42px;object-fit:cover;border-radius:8px;border:1px solid var(--border-color);" />`
          : `<span style="font-size:1.4rem;">${icon}</span>`}
        <div style="overflow:hidden;">
          <div style="font-weight:800;font-size:0.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px;">${escapeWaHtml(_pendingChatFile.name)}</div>
          <small style="color:var(--text-muted);font-size:0.74rem;">${formatWaBytes(_pendingChatFile.size)} — جاهز للإرسال للشات وواتساب</small>
        </div>
      </div>
      <button type="button" class="btn btn-sm btn-outline" style="color:#dc2626;border-color:#fca5a5;padding:3px 10px;" onclick="clearPendingChatAttachment()">✕ إزالة</button>
    `;
  }

  function updateChatAttachmentPreviewBar() {
    const bar = document.getElementById('chat-attachment-preview');
    if (!bar) return;
    if (!_pendingChatFile) {
      bar.style.display = 'none';
      bar.innerHTML = '';
      return;
    }
    bar.style.display = 'flex';
    bar.innerHTML = renderPendingChatAttachmentPreviewHtml();
  }

  async function uploadPendingChatAttachment() {
    if (!_pendingChatFile || !_pendingChatFile.file) return null;
    const item = _pendingChatFile;
    const base64Data = await readFileAsDataUrl(item.file);
    const apiBase = getWaBridgeApiBase();

    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/api/chat-media`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileName: item.name,
            mimeType: item.mimeType,
            base64Data
          })
        });
        if (res.ok) {
          const json = await res.json();
          if (json && json.ok && json.attachment) {
            return json.attachment;
          }
        }
      } catch (_) {}
    }

    // Fallback when opening remotely and local bridge tunnel is offline:
    // Allow compact inline attachment (compressed image or small file <= 450 KB)
    let fallbackDataUrl = base64Data;
    let fallbackMime = item.mimeType;
    if (item.kind === 'image' && item.size > 180 * 1024) {
      const compressed = await compressImageIfNeeded(item.file, 1024, 0.72);
      if (compressed) {
        fallbackDataUrl = compressed;
        fallbackMime = 'image/jpeg';
      }
    }
    if (fallbackDataUrl.length > 650000) {
      throw new Error('تعذر رفع الملف الكبير لأن سيرفر الكمبيوتر المحلي (server.js) غير متصل حالياً. شغّل البرنامج على الكمبيوتر ثم أعد المحاولة.');
    }
    return {
      mediaId: `inline_${Date.now()}`,
      kind: item.kind,
      fileName: item.name,
      mimeType: fallbackMime,
      size: item.size,
      inlineDataUrl: fallbackDataUrl
    };
  }

  function openChatImageLightbox(imgUrl, fileName) {
    const existing = document.getElementById('wa-img-lightbox');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.id = 'wa-img-lightbox';
    el.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(15,23,42,0.88);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;gap:12px;';
    el.onclick = (ev) => { if (ev.target === el) el.remove(); };
    el.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;width:100%;max-width:920px;color:#fff;">
        <strong style="font-size:0.95rem;">🖼️ ${escapeWaHtml(fileName || 'صورة مرفقة')}</strong>
        <div style="display:flex;gap:8px;">
          <a href="${escapeWaHtml(imgUrl)}" download="${escapeWaHtml(fileName || 'image.jpg')}" target="_blank" rel="noopener" style="background:#10b981;color:#fff;padding:6px 14px;border-radius:8px;text-decoration:none;font-weight:800;font-size:0.82rem;">📥 تحميل</a>
          <button type="button" onclick="document.getElementById('wa-img-lightbox')?.remove()" style="background:#ef4444;color:#fff;border:none;padding:6px 14px;border-radius:8px;font-weight:800;cursor:pointer;">✕ إغلاق</button>
        </div>
      </div>
      <img src="${escapeWaHtml(imgUrl)}" alt="${escapeWaHtml(fileName || '')}" style="max-width:94vw;max-height:82vh;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,0.5);background:#fff;" />
    `;
    document.body.appendChild(el);
  }

  function renderChatMessageAttachment(m) {
    if (!m || !m.attachment) return '';
    const att = m.attachment;
    const url = resolveChatMediaUrl(att);
    if (!url) {
      return `<div style="margin:6px 0;padding:8px 10px;border-radius:8px;background:rgba(148,163,184,0.15);font-size:0.8rem;">📎 مرفق: <strong>${escapeWaHtml(att.fileName || 'ملف')}</strong> (بانتظار اتصال سيرفر الكمبيوتر لعرضه)</div>`;
    }
    const kind = att.kind || detectClientAttachmentKind(att.mimeType, att.fileName);
    const safeName = escapeWaHtml(att.fileName || 'ملف مرفق');
    const safeUrl = escapeWaHtml(url);
    const sizeStr = formatWaBytes(att.size);

    if (kind === 'image') {
      return `
        <div style="margin:6px 0 8px;">
          <img src="${safeUrl}" alt="${safeName}"
            onclick="openChatImageLightbox('${safeUrl.replace(/'/g, "\\'")}', '${safeName.replace(/'/g, "\\'")}')"
            style="max-width:290px;max-height:240px;border-radius:10px;cursor:pointer;border:1px solid var(--border-color);display:block;object-fit:cover;" />
          <div style="margin-top:4px;display:flex;gap:8px;align-items:center;">
            <small style="color:var(--text-muted);font-size:0.72rem;">🖼️ ${safeName}${sizeStr ? ` (${sizeStr})` : ''}</small>
            <a href="${safeUrl}" download="${safeName}" target="_blank" rel="noopener" style="font-size:0.74rem;font-weight:800;color:var(--primary);text-decoration:none;">📥 تحميل</a>
          </div>
        </div>
      `;
    }

    if (kind === 'audio') {
      return `
        <div style="margin:6px 0 8px;">
          <audio controls preload="metadata" src="${safeUrl}" style="max-width:100%;height:38px;"></audio>
          <div><small style="color:var(--text-muted);font-size:0.72rem;">🎙️ ${safeName}${sizeStr ? ` (${sizeStr})` : ''}</small></div>
        </div>
      `;
    }

    if (kind === 'video') {
      return `
        <div style="margin:6px 0 8px;">
          <video controls preload="metadata" src="${safeUrl}" style="max-width:320px;max-height:220px;border-radius:10px;background:#000;"></video>
        </div>
      `;
    }

    const icon = kind === 'pdf' ? '📄' : '📎';
    const badgeColor = kind === 'pdf' ? '#dc2626' : '#0284c7';
    return `
      <div style="margin:6px 0 8px;padding:10px 12px;border-radius:10px;background:var(--bg-elevated);border:1px solid var(--border-color);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;max-width:420px;">
        <div style="display:flex;align-items:center;gap:8px;overflow:hidden;">
          <span style="font-size:1.5rem;">${icon}</span>
          <div style="overflow:hidden;">
            <div style="font-weight:800;font-size:0.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px;">${safeName}</div>
            <small style="color:var(--text-muted);font-size:0.72rem;">${kind === 'pdf' ? 'ملف PDF' : 'مستند مرفق'}${sizeStr ? ` — ${sizeStr}` : ''}</small>
          </div>
        </div>
        <a href="${safeUrl}" target="_blank" rel="noopener" download="${safeName}"
          style="background:${badgeColor};color:#fff;padding:5px 12px;border-radius:8px;text-decoration:none;font-weight:800;font-size:0.78rem;white-space:nowrap;">
          📥 فتح / تحميل
        </a>
      </div>
    `;
  }

  function renderChatWhatsAppBadges(m) {
    if (!m) return '';
    let html = '';
    if (m.source === 'whatsapp') {
      html += `<span class="badge" style="background:#16a34a;color:#fff;font-size:0.68rem;">📱 من واتساب</span>`;
    } else if (m.waSyncStatus === 'sent') {
      html += `<span class="badge" style="background:#dcfce7;color:#166534;border:1px solid #86efac;font-size:0.68rem;">✓✓ وصل واتساب</span>`;
    }
    return html;
  }

  function renderChatWhatsAppStatusBar() {
    if (typeof currentUser === 'undefined' || !currentUser) return '';
    const sess = getUserWaSession(currentUser.id);
    const online = isWaBridgeOnline() || isLocalOrTunnelOrigin();
    const myPhone = sess.phone || currentUser.phone || '';

    if (sess.status === 'connected') {
      return `
        <div style="margin-bottom:10px;padding:10px 14px;border-radius:12px;background:linear-gradient(135deg,#ecfdf5,#d1fae5);border:1px solid #6ee7b7;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:#065f46;">
            <span style="font-size:1.15rem;">🟢</span>
            <strong style="font-size:0.86rem;">واتسابك مربوط بالشات الآن (${escapeWaHtml(myPhone)})</strong>
            <span style="font-size:0.76rem;background:#fff;padding:2px 8px;border-radius:99px;border:1px solid #a7f3d0;color:#047857;">🔒 فلتر الخصوصية مفعّل (أرقام المصنع فقط)</span>
          </div>
          <button type="button" class="btn btn-sm btn-outline" style="background:#fff;border-color:#10b981;color:#047857;font-weight:800;" onclick="openMyWhatsAppLinkModal()">
            ⚙️ إدارة ربط الواتساب
          </button>
        </div>
      `;
    }

    if (sess.status === 'qr' || sess.status === 'connecting') {
      return `
        <div style="margin-bottom:10px;padding:10px 14px;border-radius:12px;background:#fefce8;border:1px solid #fde047;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <div style="color:#854d0e;font-weight:800;font-size:0.86rem;">
            📱 كود QR جاهز لربط واتساب (${escapeWaHtml(currentUser.name)}) — اضغط لمسحه من موبايلك
          </div>
          <button type="button" class="btn btn-sm btn-primary" onclick="openMyWhatsAppLinkModal()">
            📷 عرض كود QR الآن
          </button>
        </div>
      `;
    }

    return `
      <div style="margin-bottom:10px;padding:10px 14px;border-radius:12px;background:var(--bg-elevated);border:1px dashed #22c55e;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div style="font-size:0.84rem;color:var(--text-main);">
          <strong style="color:#15803d;">📱 ربط الشات بواتساب (${escapeWaHtml(currentUser.name)}):</strong>
          <span style="color:var(--text-muted);">اربط رقم واتسابك مرة واحدة لتبادل الرسائل والصور والملفات تلقائياً مع زملاء المصنع</span>
          ${!online ? `<span style="color:#b45309;font-weight:700;"> (ملاحظة: شغّل البرنامج على الكمبيوتر لتفعيل الجسر)</span>` : ''}
        </div>
        <button type="button" class="btn btn-sm" style="background:#16a34a;color:#fff;border:none;font-weight:800;" onclick="openMyWhatsAppLinkModal()">
          🔗 ربط واتسابي (QR Code)
        </button>
      </div>
    `;
  }

  function renderUserWhatsAppDot(user) {
    if (!user) return '';
    const sess = getUserWaSession(user.id);
    if (sess.status === 'connected') {
      return `<span title="واتساب مربوط (${escapeWaHtml(sess.phone || user.phone || '')})" style="font-size:0.72rem;color:#16a34a;">🟢📱</span>`;
    }
    if (user.phone) {
      return `<span title="رقم واتساب مسجل (${escapeWaHtml(user.phone)})" style="font-size:0.7rem;color:#64748b;">📱</span>`;
    }
    return '';
  }

  async function tryFetchBridgeJson(path, options = {}, timeoutMs = 3000) {
    const candidates = [];
    const primary = getWaBridgeApiBase();
    if (primary) candidates.push(primary);
    if (_lastLocalApiBaseOk && !candidates.includes(_lastLocalApiBaseOk)) {
      candidates.push(_lastLocalApiBaseOk);
    }
    // On desktop browsers (Chrome/Edge), HTTPS pages can talk to http://localhost:8090 directly when start_factory.bat is running!
    if (!isLocalOrTunnelOrigin() && !candidates.includes('http://localhost:8090')) {
      candidates.push('http://localhost:8090');
    }
    for (const base of candidates) {
      try {
        const res = await fetchWithTimeout(`${base}${path}`, options, timeoutMs);
        if (res.ok) {
          const json = await res.json();
          if (json && json.ok) {
            _lastLocalApiBaseOk = base;
            return json;
          }
        }
      } catch (_) {}
    }
    return null;
  }

  async function fetchBridgeFromFirebaseOnly() {
    try {
      const res = await fetchWithTimeout(`${FIREBASE_WA_BRIDGE_BASE}.json`, { cache: 'no-store' }, 4500);
      if (!res.ok) return null;
      const data = await res.json();
      if (data && typeof data === 'object') {
        _liveBridgeSnapshot = mergeWhatsAppBridgeStateClient(_liveBridgeSnapshot, data);
        if (typeof state !== 'undefined' && state) {
          state.whatsappBridge = mergeWhatsAppBridgeStateClient(state.whatsappBridge, data);
        }
        return data;
      }
    } catch (_) {}
    return null;
  }

  async function queueWhatsAppCommandViaFirebase(cmd) {
    try {
      let existing = [];
      try {
        const curRes = await fetchWithTimeout(`${FIREBASE_WA_BRIDGE_BASE}/commands.json`, { cache: 'no-store' }, 4000);
        if (curRes.ok) {
          const curJson = await curRes.json();
          if (Array.isArray(curJson)) existing = curJson;
          else if (curJson && typeof curJson === 'object') existing = Object.values(curJson);
        }
      } catch (_) {}
      const cutoff = Date.now() - 10 * 60 * 1000;
      const nextList = existing
        .filter(c => c && c.id && Number(c.createdAtMs || 0) >= cutoff)
        .concat([cmd])
        .slice(-30);
      const putRes = await fetchWithTimeout(`${FIREBASE_WA_BRIDGE_BASE}/commands.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextList)
      }, 4500);
      return putRes.ok;
    } catch (_) {
      return false;
    }
  }

  async function pollWhatsAppBridgeStatusOnce() {
    const directJson = await tryFetchBridgeJson('/api/whatsapp/status', { cache: 'no-store' }, 2500);
    if (directJson && directJson.bridge) {
      _liveBridgeSnapshot = directJson.bridge;
      if (typeof state !== 'undefined' && state) {
        state.whatsappBridge = mergeWhatsAppBridgeStateClient(state.whatsappBridge, directJson.bridge);
      }
    } else {
      await fetchBridgeFromFirebaseOnly();
    }
    if (_waModalOpen) {
      updateWaBridgeModalLiveParts(false);
    }
  }

  function startWaModalPolling() {
    stopWaModalPolling();
    pollWhatsAppBridgeStatusOnce();
    _waPollTimer = setInterval(pollWhatsAppBridgeStatusOnce, 2500);
  }

  function stopWaModalPolling() {
    if (_waPollTimer) {
      clearInterval(_waPollTimer);
      _waPollTimer = null;
    }
  }

  async function triggerMyWhatsAppConnect(force = false) {
    if (!currentUser) return;
    const btn = document.getElementById('wa-connect-action-btn');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '⏳ جاري تجهيز كود QR...';
    }

    const directJson = await tryFetchBridgeJson('/api/whatsapp/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: currentUser.id, force })
    }, 5000);

    let directOk = false;
    if (directJson && directJson.bridge) {
      _liveBridgeSnapshot = directJson.bridge;
      if (typeof state !== 'undefined' && state) {
        state.whatsappBridge = mergeWhatsAppBridgeStateClient(state.whatsappBridge, directJson.bridge);
      }
      directOk = true;
    }

    if (!directOk) {
      const cmd = {
        id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: currentUser.id,
        action: force ? 'reconnect' : 'connect',
        createdAtMs: Date.now()
      };
      if (typeof state !== 'undefined' && state) {
        state.whatsappBridge = state.whatsappBridge || {};
        state.whatsappBridge.commands = Array.isArray(state.whatsappBridge.commands) ? state.whatsappBridge.commands : [];
        state.whatsappBridge.commands.push(cmd);
      }
      const queuedOk = await queueWhatsAppCommandViaFirebase(cmd);
      if (typeof showToast === 'function') {
        if (queuedOk) {
          showToast('⏳ تم إرسال طلب توليد كود QR لسيرفر المصنع... انتظر ثوانٍ ليظهر الكود.', 'info');
        } else {
          showToast('⚠️ تعذر الوصول لسيرفر الواتساب المحلي (start_factory.bat) — تأكد من تشغيله على الكمبيوتر.', 'warning');
        }
      }
    }

    updateWaBridgeModalLiveParts(true);
    setTimeout(() => {
      pollWhatsAppBridgeStatusOnce();
    }, 1200);
  }

  async function triggerMyWhatsAppDisconnect() {
    if (!currentUser) return;
    if (!confirm('هل تريد فصل حساب الواتساب الخاص بك عن شات التطبيق؟')) return;

    const directJson = await tryFetchBridgeJson('/api/whatsapp/disconnect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: currentUser.id })
    }, 5000);

    let directOk = false;
    if (directJson && directJson.bridge) {
      _liveBridgeSnapshot = directJson.bridge;
      if (typeof state !== 'undefined' && state) {
        state.whatsappBridge = mergeWhatsAppBridgeStateClient(state.whatsappBridge, directJson.bridge);
      }
      directOk = true;
    }

    if (!directOk) {
      const cmd = {
        id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: currentUser.id,
        action: 'disconnect',
        createdAtMs: Date.now()
      };
      if (typeof state !== 'undefined' && state) {
        state.whatsappBridge = state.whatsappBridge || {};
        state.whatsappBridge.commands = Array.isArray(state.whatsappBridge.commands) ? state.whatsappBridge.commands : [];
        state.whatsappBridge.commands.push(cmd);
      }
      await queueWhatsAppCommandViaFirebase(cmd);
    }

    if (typeof showToast === 'function') {
      showToast('🔌 تم فصل جلسة الواتساب بنجاح.', 'info');
    }
    updateWaBridgeModalLiveParts(true);
    setTimeout(pollWhatsAppBridgeStatusOnce, 800);
  }

  function saveUserPhoneFromBridgeModal(userId, inputId) {
    const inp = document.getElementById(inputId);
    if (!inp) return;
    const val = String(inp.value || '').trim();
    if (typeof saveUserWhatsAppPhone === 'function') {
      saveUserWhatsAppPhone(userId, val, true);
    }
    // Keep both "my phone" input and table row input in sync without wiping any other user's typing
    if (currentUser && currentUser.id === userId) {
      const myInp = document.getElementById('wa-my-phone-input');
      if (myInp && myInp !== inp) myInp.value = val;
      const tblInp = document.getElementById(`wa-modal-phone-${userId}`);
      if (tblInp && tblInp !== inp) tblInp.value = val;
    }
    if (typeof showToast === 'function') {
      showToast('✅ تم حفظ رقم الواتساب وتحديث فلتر الخصوصية بنجاح!', 'success');
    }
    updateWaBridgeModalLiveParts(false);
  }

  function closeMyWhatsAppLinkModal() {
    _waModalOpen = false;
    _lastRenderedStatusSig = '';
    stopWaModalPolling();
    const overlay = document.getElementById('wa-bridge-modal-overlay');
    if (overlay) overlay.remove();
    if (typeof render === 'function') render();
  }

  function openMyWhatsAppLinkModal() {
    if (!currentUser) return;
    _waModalOpen = true;
    _lastRenderedStatusSig = '';
    const existing = document.getElementById('wa-bridge-modal-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'wa-bridge-modal-overlay';
    overlay.dir = 'rtl';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99990;background:rgba(15,23,42,0.68);display:flex;align-items:center;justify-content:center;padding:16px;overflow-y:auto;';
    overlay.onclick = (ev) => { if (ev.target === overlay) closeMyWhatsAppLinkModal(); };
    overlay.innerHTML = `
      <div style="background:var(--bg-card,#fff);color:var(--text-main,#0f172a);width:100%;max-width:640px;max-height:92vh;overflow-y:auto;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,0.35);border:1px solid var(--border-color,#e2e8f0);">
        <div style="padding:16px 20px;background:linear-gradient(135deg,#065f46,#16a34a);color:#fff;display:flex;align-items:center;justify-content:space-between;border-radius:16px 16px 0 0;">
          <div>
            <div style="font-weight:900;font-size:1.05rem;">📱 ربط شات مصنع العاصمة بواتساب</div>
            <small style="opacity:0.92;">حسابك الحالي: ${escapeWaHtml(currentUser.name)} — تزامن فوري للنصوص والصور والملفات</small>
          </div>
          <button type="button" onclick="closeMyWhatsAppLinkModal()" style="background:rgba(255,255,255,0.2);border:none;color:#fff;width:32px;height:32px;border-radius:8px;font-weight:900;cursor:pointer;font-size:1rem;">✕</button>
        </div>
        <div id="wa-bridge-modal-body" style="padding:18px 20px;"></div>
      </div>
    `;
    document.body.appendChild(overlay);
    renderMyWhatsAppLinkModalBody();
    startWaModalPolling();
  }

  function buildWaStatusSectionHtml() {
    if (!currentUser) return '';
    const sess = getUserWaSession(currentUser.id);
    const bridgeAlive = isWaBridgeOnline() || Boolean(_lastLocalApiBaseOk);
    const myPhone = currentUser.phone || sess.phone || '';

    if (sess.status === 'connected') {
      return `
        <div style="padding:16px;border-radius:12px;background:#ecfdf5;border:2px solid #10b981;text-align:center;margin-bottom:16px;">
          <div style="font-size:2rem;margin-bottom:4px;">🟢</div>
          <div style="font-weight:900;font-size:1.05rem;color:#065f46;">حساب الواتساب متصل ويعمل بنجاح!</div>
          <div style="color:#047857;font-weight:700;margin:6px 0;">الرقم المربوط: <span dir="ltr">${escapeWaHtml(sess.phone || myPhone)}</span></div>
          <div style="font-size:0.8rem;color:#065f46;margin-bottom:12px;">
            🔒 فلتر الخصوصية مفعّل: تظهر في التطبيق فقط المحادثات مع أرقام زملاء المصنع المسجلة بالأسفل.
          </div>
          <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-outline" style="border-color:#ef4444;color:#dc2626;" onclick="triggerMyWhatsAppDisconnect()">
              🔌 فصل الواتساب
            </button>
          </div>
        </div>
      `;
    }

    if (sess.status === 'qr' && sess.qrDataUrl) {
      return `
        <div style="padding:16px;border-radius:12px;background:#f8fafc;border:2px solid #16a34a;text-align:center;margin-bottom:16px;">
          <div style="font-weight:900;font-size:1rem;color:#0f172a;margin-bottom:8px;">📷 امسح كود QR من تطبيق واتساب على موبايلك</div>
          <img src="${sess.qrDataUrl}" alt="WhatsApp QR Code" style="width:240px;height:240px;border-radius:12px;border:1px solid #cbd5e1;background:#fff;padding:8px;" />
          <div style="margin-top:10px;text-align:right;background:#fff;padding:10px 14px;border-radius:10px;border:1px solid #e2e8f0;font-size:0.82rem;line-height:1.7;">
            <div>1️⃣ افتح تطبيق <strong>واتساب</strong> على تليفونك.</div>
            <div>2️⃣ اضغط القائمة (⋮) أو الإعدادات ⬅️ <strong>الأجهزة المرتبطة (Linked Devices)</strong>.</div>
            <div>3️⃣ اضغط <strong>ربط جهاز (Link a Device)</strong> ووجّه الكاميرا على الكود أعلاه.</div>
          </div>
          <div style="margin-top:10px;">
            <button type="button" id="wa-connect-action-btn" class="btn btn-sm btn-outline" onclick="triggerMyWhatsAppConnect(true)">🔄 تحديث كود QR</button>
          </div>
        </div>
      `;
    }

    if (sess.status === 'connecting') {
      return `
        <div style="padding:18px;border-radius:12px;background:#fefce8;border:1px solid #facc15;text-align:center;margin-bottom:16px;">
          <div style="font-size:1.8rem;margin-bottom:6px;">⏳</div>
          <div style="font-weight:800;color:#854d0e;">جاري الاتصال وتوليد كود QR... (ينتظر بضع ثوانٍ)</div>
          ${sess.lastError ? `<small style="color:#b45309;display:block;margin-top:6px;">${escapeWaHtml(sess.lastError)}</small>` : ''}
          <div style="margin-top:10px;">
            <button type="button" id="wa-connect-action-btn" class="btn btn-sm btn-outline" onclick="triggerMyWhatsAppConnect(true)">🔄 إعادة المحاولة</button>
          </div>
        </div>
      `;
    }

    return `
      <div style="padding:18px;border-radius:12px;background:#f8fafc;border:1px solid #cbd5e1;text-align:center;margin-bottom:16px;">
        <div style="font-size:2rem;margin-bottom:6px;">📱</div>
        <div style="font-weight:900;font-size:0.98rem;margin-bottom:6px;">واتسابك غير مربوط بعد</div>
        <div style="font-size:0.82rem;color:#64748b;margin-bottom:14px;">
          اضغط الزر بالأسفل لإظهار كود QR وربط رقمك (مرة واحدة فقط — يُحفظ تلقائياً).
        </div>
        ${!bridgeAlive ? `
          <div style="margin-bottom:12px;padding:8px 12px;border-radius:8px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-size:0.8rem;font-weight:700;">
            ⚠️ سيرفر الكمبيوتر المحلي (<code>start_factory.bat</code>) يبدو متوقفاً حالياً — شغّله على جهاز الكمبيوتر أولاً ليظهر كود QR.
          </div>
        ` : `
          <div style="margin-bottom:12px;padding:7px 12px;border-radius:8px;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;font-size:0.8rem;font-weight:800;">
            🟢 سيرفر جسر الواتساب متصل وجاهز لتوليد كود QR الآن!
          </div>
        `}
        ${sess.lastError ? `<div style="margin-bottom:10px;color:#b45309;font-size:0.8rem;">${escapeWaHtml(sess.lastError)}</div>` : ''}
        <button type="button" id="wa-connect-action-btn" class="btn" style="background:#16a34a;color:#fff;border:none;padding:10px 22px;font-weight:900;border-radius:10px;cursor:pointer;" onclick="triggerMyWhatsAppConnect(false)">
          🔗 توليد كود QR لربط واتسابي
        </button>
      </div>
    `;
  }

  function buildUserWaStatusBadgeHtml(us) {
    if (us.status === 'connected') {
      return `<span style="background:#dcfce7;color:#166534;padding:2px 8px;border-radius:99px;font-weight:800;font-size:0.72rem;">🟢 متصل</span>`;
    }
    if (us.status === 'qr') {
      return `<span style="background:#fef9c3;color:#854d0e;padding:2px 8px;border-radius:99px;font-weight:800;font-size:0.72rem;">📷 بانتظار QR</span>`;
    }
    if (us.status === 'connecting') {
      return `<span style="background:#e0f2fe;color:#0369a1;padding:2px 8px;border-radius:99px;font-weight:800;font-size:0.72rem;">⏳ يتصل...</span>`;
    }
    return `<span style="background:#f1f5f9;color:#64748b;padding:2px 8px;border-radius:99px;font-weight:700;font-size:0.72rem;">⚪ غير مربوط</span>`;
  }

  function updateWaBridgeModalLiveParts(force = false) {
    if (!currentUser || !_waModalOpen) return;
    const statusSlot = document.getElementById('wa-bridge-status-slot');
    if (!statusSlot) {
      renderMyWhatsAppLinkModalBody();
      return;
    }

    const sess = getUserWaSession(currentUser.id);
    const bridgeAlive = isWaBridgeOnline() || Boolean(_lastLocalApiBaseOk);
    const sig = `${bridgeAlive ? '1' : '0'}|${sess.status || ''}|${sess.phone || ''}|${sess.qrDataUrl || ''}|${sess.lastError || ''}`;
    if (force || sig !== _lastRenderedStatusSig) {
      _lastRenderedStatusSig = sig;
      statusSlot.innerHTML = buildWaStatusSectionHtml();
    }

    // Update ONLY the status badges in the users table (NEVER touch phone <input> elements!)
    const users = (typeof state !== 'undefined' && Array.isArray(state.users)) ? state.users : [];
    for (const u of users) {
      const badgeEl = document.getElementById(`wa-user-status-badge-${u.id}`);
      if (badgeEl) {
        const nextBadge = buildUserWaStatusBadgeHtml(getUserWaSession(u.id));
        if (badgeEl.innerHTML !== nextBadge) {
          badgeEl.innerHTML = nextBadge;
        }
      }
    }
  }

  function renderMyWhatsAppLinkModalBody() {
    const body = document.getElementById('wa-bridge-modal-body');
    if (!body || !currentUser) return;

    const sess = getUserWaSession(currentUser.id);
    const bridgeAlive = isWaBridgeOnline() || Boolean(_lastLocalApiBaseOk);
    const myPhone = currentUser.phone || sess.phone || '';
    const users = (typeof state !== 'undefined' && Array.isArray(state.users)) ? state.users : [];
    const canEditAllPhones = typeof isFullAdmin === 'function' ? isFullAdmin(currentUser) : (currentUser.id === 'u-1' || currentUser.id === 'u-2');

    _lastRenderedStatusSig = `${bridgeAlive ? '1' : '0'}|${sess.status || ''}|${sess.phone || ''}|${sess.qrDataUrl || ''}|${sess.lastError || ''}`;

    body.innerHTML = `
      <div id="wa-bridge-status-slot">${buildWaStatusSectionHtml()}</div>

      <div style="padding:12px 14px;border-radius:12px;background:var(--bg-elevated,#f8fafc);border:1px solid var(--border-color,#e2e8f0);margin-bottom:16px;">
        <div style="font-weight:800;font-size:0.88rem;margin-bottom:6px;">📞 رقم الواتساب الخاص بك (لحساب: ${escapeWaHtml(currentUser.name)})</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input type="text" id="wa-my-phone-input" dir="ltr" class="form-control" style="flex:1;min-width:180px;font-weight:700;"
            value="${escapeWaHtml(myPhone)}" placeholder="مثال: 01012345678 أو 201012345678" />
          <button type="button" class="btn btn-primary btn-sm" onclick="saveUserPhoneFromBridgeModal('${currentUser.id}', 'wa-my-phone-input')">💾 حفظ الرقم</button>
        </div>
        <small style="color:var(--text-muted);font-size:0.75rem;display:block;margin-top:4px;">
          ملاحظة: يتم حفظ الرقم تلقائياً عند مسح QR، كما يجب تسجيل أرقام باقي المستخدمين بالأسفل ليصلهم الشات وتعمل مزامنة الردود (فلتر الخصوصية).
        </small>
      </div>

      <div>
        <div style="font-weight:900;font-size:0.9rem;margin-bottom:8px;">👥 حالة ربط الواتساب وأرقام حسابات المصنع (القائمة البيضاء للخصوصية 🔒)</div>
        <div style="border:1px solid var(--border-color,#e2e8f0);border-radius:10px;overflow:hidden;">
          <table style="width:100%;border-collapse:collapse;font-size:0.82rem;">
            <thead>
              <tr style="background:var(--bg-elevated,#f1f5f9);">
                <th style="padding:8px 10px;text-align:right;">المستخدم</th>
                <th style="padding:8px 10px;text-align:right;">رقم الواتساب</th>
                <th style="padding:8px 10px;text-align:center;">الحالة</th>
              </tr>
            </thead>
            <tbody>
              ${users.map(u => {
                const us = getUserWaSession(u.id);
                const uPhone = u.phone || us.phone || '';
                return `
                  <tr style="border-top:1px solid var(--border-color,#e2e8f0);">
                    <td style="padding:7px 10px;font-weight:800;">${escapeWaHtml(u.name)}</td>
                    <td style="padding:7px 10px;" dir="ltr">
                      ${canEditAllPhones ? `
                        <div style="display:flex;gap:4px;align-items:center;">
                          <input type="text" id="wa-modal-phone-${u.id}" value="${escapeWaHtml(uPhone)}" placeholder="010..."
                            style="width:130px;padding:4px 6px;border:1px solid #cbd5e1;border-radius:6px;font-size:0.78rem;direction:ltr;" />
                          <button type="button" class="btn btn-sm btn-outline" style="padding:2px 7px;font-size:0.72rem;" onclick="saveUserPhoneFromBridgeModal('${u.id}', 'wa-modal-phone-${u.id}')">حفظ</button>
                        </div>
                      ` : `<span style="font-family:monospace;">${escapeWaHtml(uPhone || '— غير مسجل —')}</span>`}
                    </td>
                    <td style="padding:7px 10px;text-align:center;">
                      <span id="wa-user-status-badge-${u.id}">${buildUserWaStatusBadgeHtml(us)}</span>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // Expose globals for app.js hooks
  window.mergeWhatsAppBridgeStateClient = mergeWhatsAppBridgeStateClient;
  window.onChatAttachmentPicked = onChatAttachmentPicked;
  window.clearPendingChatAttachment = clearPendingChatAttachment;
  window.getPendingChatAttachment = getPendingChatAttachment;
  window.uploadPendingChatAttachment = uploadPendingChatAttachment;
  window.renderChatMessageAttachment = renderChatMessageAttachment;
  window.renderChatWhatsAppBadges = renderChatWhatsAppBadges;
  window.renderChatWhatsAppStatusBar = renderChatWhatsAppStatusBar;
  window.renderUserWhatsAppDot = renderUserWhatsAppDot;
  window.openMyWhatsAppLinkModal = openMyWhatsAppLinkModal;
  window.closeMyWhatsAppLinkModal = closeMyWhatsAppLinkModal;
  window.triggerMyWhatsAppConnect = triggerMyWhatsAppConnect;
  window.triggerMyWhatsAppDisconnect = triggerMyWhatsAppDisconnect;
  window.saveUserPhoneFromBridgeModal = saveUserPhoneFromBridgeModal;
  window.openChatImageLightbox = openChatImageLightbox;
  window.renderPendingChatAttachmentPreviewHtml = renderPendingChatAttachmentPreviewHtml;
  window.pollWhatsAppBridgeStatusOnce = pollWhatsAppBridgeStatusOnce;
})();

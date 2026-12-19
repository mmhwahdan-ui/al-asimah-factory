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
    const cGrTs = Number(c.groupRoomsUpdatedAt || 0);
    const iGrTs = Number(i.groupRoomsUpdatedAt || 0);
    const normArr = (v) => Array.isArray(v) ? v : (v && typeof v === 'object' ? Object.values(v) : []);
    const pickGroupRooms = iGrTs >= cGrTs
      ? (normArr(i.groupRooms).length > 0 || iGrTs > cGrTs ? normArr(i.groupRooms) : normArr(c.groupRooms))
      : normArr(c.groupRooms);
    const availMap = new Map();
    for (const list of [normArr(c.availableGroups), normArr(i.availableGroups)]) {
      for (const g of list) {
        if (g && g.jid) availMap.set(g.jid, g);
      }
    }
    return {
      bridgeHeartbeatAt: Math.max(cHb, iHb),
      bridgeUrl: newer.bridgeUrl || c.bridgeUrl || i.bridgeUrl || '',
      bridgeLanUrl: newer.bridgeLanUrl || c.bridgeLanUrl || i.bridgeLanUrl || '',
      whitelistOnly: newer.whitelistOnly !== undefined ? Boolean(newer.whitelistOnly) : true,
      sessions: newer.sessions || {},
      groupRooms: pickGroupRooms.filter(r => r && r.id && r.groupJid),
      groupRoomsUpdatedAt: Math.max(cGrTs, iGrTs),
      availableGroups: Array.from(availMap.values()),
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
    return hb > 0 && (Date.now() - hb) < 360000;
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
    return att.url || (isLocalOrTunnelOrigin() ? (att.lanUrl || '') : '');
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

    const canManageGroups = typeof isFullAdmin === 'function' ? isFullAdmin(currentUser) : (currentUser.id === 'u-1' || currentUser.id === 'u-2');
    const linkedGroupsCount = getClientLinkedGroupRooms().length;
    const manageGroupsBtnHtml = canManageGroups ? `
      <button type="button" class="btn btn-sm" style="background:#0f766e;color:#fff;border:none;font-weight:800;" onclick="openWhatsAppGroupsManagerModal()">
        👥 جروبات الواتساب (${linkedGroupsCount})
      </button>
    ` : '';

    if (sess.status === 'connected') {
      return `
        <div style="margin-bottom:10px;padding:10px 14px;border-radius:12px;background:linear-gradient(135deg,#ecfdf5,#d1fae5);border:1px solid #6ee7b7;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:#065f46;">
            <span style="font-size:1.15rem;">🟢</span>
            <strong style="font-size:0.86rem;">واتسابك مربوط بالشات الآن (${escapeWaHtml(myPhone)})</strong>
            <span style="font-size:0.76rem;background:#fff;padding:2px 8px;border-radius:99px;border:1px solid #a7f3d0;color:#047857;">🔒 فلتر الخصوصية مفعّل (أرقام وجروبات المصنع فقط)</span>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${manageGroupsBtnHtml}
            <button type="button" class="btn btn-sm btn-outline" style="background:#fff;border-color:#10b981;color:#047857;font-weight:800;" onclick="openMyWhatsAppLinkModal()">
              ⚙️ إدارة ربط الواتساب
            </button>
          </div>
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
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${manageGroupsBtnHtml}
          <button type="button" class="btn btn-sm" style="background:#16a34a;color:#fff;border:none;font-weight:800;" onclick="openMyWhatsAppLinkModal()">
            🔗 ربط واتسابي (QR Code)
          </button>
        </div>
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
    // Never probe http://localhost:8090 from HTTPS (triggers Chrome/Edge "Access other apps and services on this device" prompt).
    // The 24/7 cloud bridge communicates exclusively via its HTTPS bridgeUrl + Firebase Realtime Database.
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

  // ==========================================================================
  // WHATSAPP FACTORY GROUPS MANAGER (Unlimited Group Rooms + Permissions + Auto Alerts)
  // ==========================================================================
  const WA_GROUP_NOTIFY_CATEGORIES = [
    { id: 'finished_stock_ops', label: '🏭 مخازن: كميات المنتج التام (إنتاج/مبيعات ولمين) + صورة الجدول فور الإنتاج (بدون أسعار)' },
    { id: 'daily_timesheet_sheet', label: '👷⏱️ تيم شيت المصنع: صورة جدول التيم شيت الورقي اليومي (بضغطة زر)' },
    { id: 'logs_operations', label: '🪵 عمليات التشغيل: بيان الجذوع المشغّلة والمتبقية بالمخزن لحظياً' },
    { id: 'scrap_sales', label: '♻️ مبيعات الهوالك: كل مبيعات الهوالك بمختلف أنواعها لحظياً' },
    { id: 'egyptian_treasury', label: '💵 الخزنة مصري: كل حركات خزنة مدير الحسابات بالمصري حركة بحركة' },
    { id: 'banks_movements', label: '🏦 البنوك: كل حركات البنوك والتحويلات لحظياً ببياناتها' },
    { id: 'fx_treasury', label: '💱 الخزنة عملة: كل حركات العملة الأجنبية (يورو / دولار)' },
    { id: 'checks_treasury', label: '🧾 الخزنة شيكات: كل حركات الشيكات + اسم البنك ورقم الشيك' },
    { id: 'factory_custody_settlements', label: '⚖️ تسويات عهد المصنع: الحركة النقدية بين مدير الحسابات والإداري فقط (بدون عهد الشركاء)' },
    { id: 'sales_accounting_ops', label: '💰 مبيعات: فواتير التحميل بالأسعار والمديونية والطبالي + إشعارات تحصيل العملاء لحظياً' },
    { id: 'orders_prep', label: '📋 التجهيز: تفاصيل الطلبية بالأسعار والخصم والطبالي بدون مديونيات قديمة' },
    { id: 'quotations_portal', label: '🧾 عروض الأسعار وبوابة العملاء' },
    { id: 'all_important', label: '🚨 كل الإشعارات الإدارية العامة (جروب الإدارة)' }
  ];

  const WA_GROUP_PERM_OPTIONS = [
    { id: 'all', label: 'حسب قائمة المستخدمين المحددين فقط' },
    { id: 'warehouses', label: 'يُشترط أيضاً صلاحية المخازن' },
    { id: 'production', label: 'يُشترط أيضاً صلاحية أوامر التجهيز والإنتاج' },
    { id: 'approvals', label: 'يُشترط أيضاً صلاحية الاعتمادات وأذون الصرف' },
    { id: 'salesAccounting', label: 'يُشترط أيضاً صلاحية الحسابات والمبيعات' }
  ];

  let _editingWaGroupRoomId = '';
  let _waGroupsSearchFilter = '';

  function getClientLinkedGroupRooms() {
    const b = getWaBridgeState();
    const raw = b?.groupRooms;
    const list = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? Object.values(raw) : []);
    return list.filter(r => r && r.id && r.groupJid);
  }

  function getClientAvailableGroups() {
    const b = getWaBridgeState();
    const raw = b?.availableGroups;
    const list = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? Object.values(raw) : []);
    return list
      .filter(g => g && g.jid)
      .sort((a, b2) => String(a.subject || '').localeCompare(String(b2.subject || ''), 'ar'));
  }

  async function persistWaGroupRooms(nextRooms) {
    const ts = Date.now();
    const clean = (Array.isArray(nextRooms) ? nextRooms : []).filter(r => r && r.id && r.groupJid);
    if (typeof state !== 'undefined' && state) {
      state.whatsappBridge = state.whatsappBridge || {};
      state.whatsappBridge.groupRooms = clean;
      state.whatsappBridge.groupRoomsUpdatedAt = ts;
      try {
        if (typeof STORAGE_KEY !== 'undefined') {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        }
      } catch (_) {}
    }
    if (_liveBridgeSnapshot) {
      _liveBridgeSnapshot.groupRooms = clean;
      _liveBridgeSnapshot.groupRoomsUpdatedAt = ts;
    }

    // 1. Save directly to local/tunnel bridge server if reachable
    await tryFetchBridgeJson('/api/whatsapp/groups/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupRooms: clean })
    }, 4500);

    // 2. Also surgically persist directly to Firebase RTDB whatsappBridge node
    try {
      await fetchWithTimeout(`${FIREBASE_WA_BRIDGE_BASE}/groupRooms.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(clean)
      }, 4500);
      await fetchWithTimeout(`${FIREBASE_WA_BRIDGE_BASE}/groupRoomsUpdatedAt.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ts)
      }, 4500);
    } catch (_) {}
  }

  async function fetchWhatsAppGroupsNow() {
    const btn = document.getElementById('wa-fetch-groups-btn');
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '⏳ جاري جلب جروبات الواتساب...';
    }
    const uid = currentUser ? currentUser.id : '';
    const direct = await tryFetchBridgeJson(`/api/whatsapp/groups?userId=${encodeURIComponent(uid)}`, { cache: 'no-store' }, 10000);
    if (direct && direct.bridge) {
      _liveBridgeSnapshot = mergeWhatsAppBridgeStateClient(_liveBridgeSnapshot, direct.bridge);
      if (typeof state !== 'undefined' && state) {
        state.whatsappBridge = mergeWhatsAppBridgeStateClient(state.whatsappBridge, direct.bridge);
      }
      if (typeof showToast === 'function') {
        showToast(`✅ تم جلب ${(direct.groups || []).length} جروب واتساب بنجاح!`, 'success');
      }
      renderWhatsAppGroupsManagerBody();
      return;
    }

    // Fallback via Firebase command
    await queueWhatsAppCommandViaFirebase({
      id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: uid,
      action: 'fetch_groups',
      createdAtMs: Date.now()
    });
    if (typeof showToast === 'function') {
      showToast('⏳ تم طلب جلب جروبات الواتساب من السيرفر... انتظر 4 ثوانٍ.', 'info');
    }
    setTimeout(async () => {
      await fetchBridgeFromFirebaseOnly();
      renderWhatsAppGroupsManagerBody();
    }, 4500);
  }

  async function sendTestWhatsAppGroupNow(roomId) {
    const room = getClientLinkedGroupRooms().find(r => r.id === roomId);
    if (!room) return;
    const uid = currentUser ? currentUser.id : '';
    const direct = await tryFetchBridgeJson('/api/whatsapp/groups/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupJid: room.groupJid, roomName: room.name, userId: uid })
    }, 8000);
    if (direct && direct.ok) {
      if (typeof showToast === 'function') {
        showToast(`✅ تم إرسال رسالة تجريبية إلى «${room.name}» على الواتساب!`, 'success');
      }
      return;
    }
    await queueWhatsAppCommandViaFirebase({
      id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: uid,
      action: 'test_group',
      groupJid: room.groupJid,
      roomName: room.name,
      createdAtMs: Date.now()
    });
    if (typeof showToast === 'function') {
      showToast(`⏳ تم إرسال أمر التجربة إلى «${room.name}» عبر السحابة.`, 'info');
    }
  }

  function onWaGroupSelectChanged() {
    const sel = document.getElementById('wa-grp-select');
    const nameInp = document.getElementById('wa-grp-name');
    if (!sel || !nameInp) return;
    const chosenJid = sel.value;
    if (!chosenJid) return;
    const grp = getClientAvailableGroups().find(g => g.jid === chosenJid);
    if (grp && (!_editingWaGroupRoomId || !nameInp.value.trim())) {
      nameInp.value = grp.subject || '';
    }
  }

  function filterWaGroupsDropdown(q) {
    _waGroupsSearchFilter = String(q || '').trim().toLowerCase();
    const sel = document.getElementById('wa-grp-select');
    if (!sel) return;
    const curVal = sel.value;
    const groups = getClientAvailableGroups().filter(g =>
      !_waGroupsSearchFilter || String(g.subject || '').toLowerCase().includes(_waGroupsSearchFilter)
    );
    sel.innerHTML = `<option value="">-- اختر جروب من واتسابك (${groups.length} جروب متاح) --</option>` +
      groups.map(g => `<option value="${escapeWaHtml(g.jid)}" ${g.jid === curVal ? 'selected' : ''}>${escapeWaHtml(g.subject)}${g.size ? ` (${g.size} عضو)` : ''}</option>`).join('');
  }

  async function saveWaGroupRoomForm() {
    const sel = document.getElementById('wa-grp-select');
    const nameInp = document.getElementById('wa-grp-name');
    const iconSel = document.getElementById('wa-grp-icon');
    const permSel = document.getElementById('wa-grp-req-perm');
    const twoWayChk = document.getElementById('wa-grp-twoway');
    if (!sel || !nameInp) return;

    const groupJid = String(sel.value || '').trim();
    const roomName = String(nameInp.value || '').trim();
    if (!groupJid) {
      alert('⚠️ يرجى اختيار جروب واتساب أولاً (اضغط «جلب جروبات الواتساب» إذا كانت القائمة فارغة).');
      return;
    }
    if (!roomName) {
      alert('⚠️ يرجى إدخال اسم الغرفة في النظام.');
      return;
    }

    const allowedUserIds = ['u-1', 'u-2'];
    document.querySelectorAll('.wa-grp-user-chk:checked').forEach(el => {
      const uid = String(el.value || '').trim();
      if (uid && !allowedUserIds.includes(uid)) allowedUserIds.push(uid);
    });

    const notifyCategories = [];
    document.querySelectorAll('.wa-grp-cat-chk:checked').forEach(el => {
      const cid = String(el.value || '').trim();
      if (cid) notifyCategories.push(cid);
    });

    const rooms = getClientLinkedGroupRooms().slice();
    const nowIso = new Date().toISOString();
    const grpMeta = getClientAvailableGroups().find(g => g.jid === groupJid);

    if (_editingWaGroupRoomId) {
      const idx = rooms.findIndex(r => r.id === _editingWaGroupRoomId);
      if (idx !== -1) {
        rooms[idx] = {
          ...rooms[idx],
          groupJid,
          name: roomName,
          icon: iconSel?.value || '👥',
          ownerUserId: grpMeta?.ownerUserId || rooms[idx].ownerUserId || (currentUser?.id || 'u-2'),
          allowedUserIds,
          requiredPermKey: permSel?.value || 'all',
          notifyCategories,
          twoWaySync: Boolean(twoWayChk?.checked),
          updatedAt: nowIso
        };
      }
    } else {
      const existingSameJid = rooms.find(r => r.groupJid === groupJid);
      if (existingSameJid) {
        alert(`⚠️ هذا الجروب مربوط بالفعل باسم «${existingSameJid.name}». يمكنك تعديله من القائمة بالأسفل.`);
        return;
      }
      const cleanIdPart = groupJid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 22);
      rooms.push({
        id: `wag_${cleanIdPart}_${Date.now().toString(36).slice(-4)}`,
        groupJid,
        name: roomName,
        icon: iconSel?.value || '👥',
        ownerUserId: grpMeta?.ownerUserId || (currentUser?.id || 'u-2'),
        allowedUserIds,
        requiredPermKey: permSel?.value || 'all',
        notifyCategories,
        twoWaySync: Boolean(twoWayChk?.checked),
        createdAt: nowIso,
        updatedAt: nowIso
      });
    }

    await persistWaGroupRooms(rooms);
    _editingWaGroupRoomId = '';
    if (typeof showToast === 'function') {
      showToast(`✅ تم حفظ وربط جروب «${roomName}» بنجاح!`, 'success');
    }
    renderWhatsAppGroupsManagerBody();
    if (typeof render === 'function') render();
  }

  function editWaGroupRoom(roomId) {
    _editingWaGroupRoomId = roomId;
    renderWhatsAppGroupsManagerBody();
    const body = document.getElementById('wa-groups-modal-body');
    if (body) body.scrollTop = 0;
  }

  function cancelEditWaGroupRoom() {
    _editingWaGroupRoomId = '';
    renderWhatsAppGroupsManagerBody();
  }

  async function deleteWaGroupRoom(roomId) {
    const rooms = getClientLinkedGroupRooms();
    const target = rooms.find(r => r.id === roomId);
    if (!target) return;
    if (!confirm(`هل تريد إلغاء ربط جروب «${target.name}» من النظام؟\n(لن تُحذف أي رسائل من الواتساب نفسه)`)) return;
    const next = rooms.filter(r => r.id !== roomId);
    await persistWaGroupRooms(next);
    if (_editingWaGroupRoomId === roomId) _editingWaGroupRoomId = '';
    if (typeof showToast === 'function') {
      showToast(`🗑️ تم إلغاء ربط جروب «${target.name}».`, 'info');
    }
    renderWhatsAppGroupsManagerBody();
    if (typeof render === 'function') render();
  }

  function closeWhatsAppGroupsManagerModal() {
    _editingWaGroupRoomId = '';
    _waGroupsSearchFilter = '';
    const overlay = document.getElementById('wa-groups-modal-overlay');
    if (overlay) overlay.remove();
    if (typeof render === 'function') render();
  }

  function openWhatsAppGroupsManagerModal() {
    if (!currentUser) return;
    const canManage = typeof isFullAdmin === 'function' ? isFullAdmin(currentUser) : (currentUser.id === 'u-1' || currentUser.id === 'u-2');
    if (!canManage) {
      alert('⛔ إدارة وربط جروبات الواتساب متاحة للإدارة العليا فقط (عبد المنعم / وهدان).');
      return;
    }
    _editingWaGroupRoomId = '';
    _waGroupsSearchFilter = '';
    const existing = document.getElementById('wa-groups-modal-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'wa-groups-modal-overlay';
    overlay.dir = 'rtl';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99992;background:rgba(15,23,42,0.72);display:flex;align-items:center;justify-content:center;padding:14px;overflow-y:auto;';
    overlay.onclick = (ev) => { if (ev.target === overlay) closeWhatsAppGroupsManagerModal(); };
    overlay.innerHTML = `
      <div style="background:var(--bg-card,#fff);color:var(--text-main,#0f172a);width:100%;max-width:740px;max-height:92vh;display:flex;flex-direction:column;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,0.4);border:1px solid var(--border-color,#e2e8f0);">
        <div style="padding:14px 18px;background:linear-gradient(135deg,#0f766e,#16a34a);color:#fff;display:flex;align-items:center;justify-content:space-between;border-radius:16px 16px 0 0;gap:10px;flex-wrap:wrap;">
          <div>
            <div style="font-weight:900;font-size:1.05rem;">👥 إدارة جروبات واتساب المصنع (غرف شات + إشعارات تلقائية)</div>
            <small style="opacity:0.92;">اربط أي عدد من جروبات الواتساب مع تحديد صلاحيات كل مستخدم والإشعارات التلقائية — خصوصية كاملة 🔒</small>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" id="wa-fetch-groups-btn" class="btn btn-sm" style="background:#fff;color:#065f46;border:none;font-weight:900;padding:6px 12px;border-radius:8px;cursor:pointer;" onclick="fetchWhatsAppGroupsNow()">
              🔄 جلب جروبات الواتساب
            </button>
            <button type="button" onclick="closeWhatsAppGroupsManagerModal()" style="background:rgba(255,255,255,0.2);border:none;color:#fff;width:32px;height:32px;border-radius:8px;font-weight:900;cursor:pointer;font-size:1rem;">✕</button>
          </div>
        </div>
        <div id="wa-groups-modal-body" style="padding:16px 18px;overflow-y:auto;flex:1;"></div>
      </div>
    `;
    document.body.appendChild(overlay);
    renderWhatsAppGroupsManagerBody();
    // Auto-refresh bridge snapshot silently so availableGroups is up to date
    if (getClientAvailableGroups().length === 0) {
      fetchWhatsAppGroupsNow();
    }
  }

  function renderWhatsAppGroupsManagerBody() {
    const body = document.getElementById('wa-groups-modal-body');
    if (!body) return;

    const btn = document.getElementById('wa-fetch-groups-btn');
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '🔄 جلب جروبات الواتساب';
    }

    const availGroups = getClientAvailableGroups();
    const linkedRooms = getClientLinkedGroupRooms();
    const editRoom = _editingWaGroupRoomId ? linkedRooms.find(r => r.id === _editingWaGroupRoomId) : null;
    const users = (typeof state !== 'undefined' && Array.isArray(state.users)) ? state.users : [];
    const icons = ['👥', '🏭', '📋', '👔', '💰', '🚚', '📦', '🔔', '⚙️'];

    const selectedJid = editRoom ? editRoom.groupJid : '';
    const selectedName = editRoom ? editRoom.name : '';
    const selectedIcon = editRoom ? (editRoom.icon || '👥') : '🏭';
    const selectedReqPerm = editRoom ? (editRoom.requiredPermKey || 'all') : 'all';
    const selectedTwoWay = editRoom ? (editRoom.twoWaySync !== false) : true;
    const selectedUsers = new Set(editRoom ? (editRoom.allowedUserIds || ['u-1', 'u-2']) : ['u-1', 'u-2']);
    const selectedCats = new Set(editRoom ? (editRoom.notifyCategories || []) : []);

    const filteredAvail = availGroups.filter(g =>
      !_waGroupsSearchFilter || String(g.subject || '').toLowerCase().includes(_waGroupsSearchFilter)
    );
    // Ensure edited room's JID stays in dropdown even if not currently fetched
    const optionsList = filteredAvail.slice();
    if (selectedJid && !optionsList.some(g => g.jid === selectedJid)) {
      optionsList.unshift({ jid: selectedJid, subject: selectedName || selectedJid, size: 0 });
    }

    body.innerHTML = `
      <div style="padding:14px 16px;border-radius:12px;background:var(--bg-elevated,#f8fafc);border:1.5px solid ${editRoom ? '#f59e0b' : '#10b981'};margin-bottom:16px;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
          <strong style="font-size:0.95rem;color:${editRoom ? '#b45309' : '#065f46'};">
            ${editRoom ? `✏️ تعديل الجروب المربوط: ${escapeWaHtml(editRoom.name)}` : '➕ إضافة وربط جروب واتساب كغرفة جديدة في الشات'}
          </strong>
          ${editRoom ? `<button type="button" class="btn btn-sm btn-outline" onclick="cancelEditWaGroupRoom()">إلغاء التعديل</button>` : ''}
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-bottom:10px;">
          <div>
            <label style="font-size:0.78rem;font-weight:800;display:block;margin-bottom:4px;">1️⃣ ابحث واختر الجروب من واتسابك:</label>
            <input type="text" class="form-control" value="${escapeWaHtml(_waGroupsSearchFilter)}" placeholder="🔎 بحث باسم الجروب..."
              oninput="filterWaGroupsDropdown(this.value)" style="margin-bottom:6px;padding:5px 8px;font-size:0.8rem;" />
            <select id="wa-grp-select" class="form-control" onchange="onWaGroupSelectChanged()" style="font-weight:700;font-size:0.82rem;">
              <option value="">-- اختر جروب من واتسابك (${optionsList.length} جروب متاح) --</option>
              ${optionsList.map(g => `<option value="${escapeWaHtml(g.jid)}" ${g.jid === selectedJid ? 'selected' : ''}>${escapeWaHtml(g.subject)}${g.size ? ` (${g.size} عضو)` : ''}</option>`).join('')}
            </select>
          </div>

          <div>
            <label style="font-size:0.78rem;font-weight:800;display:block;margin-bottom:4px;">2️⃣ اسم الغرفة في النظام + الأيقونة:</label>
            <div style="display:flex;gap:6px;">
              <select id="wa-grp-icon" class="form-control" style="width:68px;font-size:1rem;text-align:center;">
                ${icons.map(ic => `<option value="${ic}" ${ic === selectedIcon ? 'selected' : ''}>${ic}</option>`).join('')}
              </select>
              <input type="text" id="wa-grp-name" class="form-control" value="${escapeWaHtml(selectedName)}" placeholder="مثال: جروب المخازن" style="flex:1;font-weight:800;" />
            </div>

            <label style="display:flex;align-items:center;gap:7px;margin-top:10px;font-size:0.82rem;font-weight:800;color:#065f46;cursor:pointer;">
              <input type="checkbox" id="wa-grp-twoway" ${selectedTwoWay ? 'checked' : ''} style="width:16px;height:16px;" />
              🔄 تفعيل الشات في الاتجاهين (واتساب ⇄ شات النظام)
            </label>
          </div>
        </div>

        <div style="padding:10px 12px;border-radius:10px;background:var(--bg-card,#fff);border:1px solid var(--border-color,#e2e8f0);margin-bottom:10px;">
          <div style="font-weight:900;font-size:0.82rem;margin-bottom:6px;color:#1e293b;">3️⃣ 🔒 صلاحيات الوصول — من يحق له رؤية والكتابة في هذه الغرفة؟</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            ${users.map(u => {
              const isAdmin = u.id === 'u-1' || u.id === 'u-2' || u.roleKey === 'ceo' || u.roleKey === 'projects_manager';
              const checked = isAdmin || selectedUsers.has(u.id);
              return `
                <label style="display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:99px;border:1px solid ${checked ? '#10b981' : '#cbd5e1'};background:${checked ? '#ecfdf5' : '#f8fafc'};font-size:0.78rem;font-weight:800;cursor:${isAdmin ? 'default' : 'pointer'};">
                  <input type="checkbox" class="wa-grp-user-chk" value="${u.id}" ${checked ? 'checked' : ''} ${isAdmin ? 'disabled' : ''} />
                  <span>${escapeWaHtml(u.name)}${isAdmin ? ' (إدارة)' : ''}</span>
                </label>
              `;
            }).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:0.75rem;color:var(--text-muted);font-weight:700;">شرط صلاحية إضافي بالقسم:</span>
            <select id="wa-grp-req-perm" class="form-control" style="width:auto;min-width:220px;padding:4px 8px;font-size:0.76rem;font-weight:700;">
              ${WA_GROUP_PERM_OPTIONS.map(o => `<option value="${o.id}" ${o.id === selectedReqPerm ? 'selected' : ''}>${o.label}</option>`).join('')}
            </select>
          </div>
        </div>

        <div style="padding:10px 12px;border-radius:10px;background:var(--bg-card,#fff);border:1px solid var(--border-color,#e2e8f0);margin-bottom:12px;">
          <div style="font-weight:900;font-size:0.82rem;margin-bottom:6px;color:#0f766e;">4️⃣ 🔔 الإشعارات التلقائية من النظام إلى هذا الجروب:</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:6px;">
            ${WA_GROUP_NOTIFY_CATEGORIES.map(cat => `
              <label style="display:flex;align-items:center;gap:6px;padding:5px 8px;border-radius:8px;border:1px solid ${selectedCats.has(cat.id) ? '#0f766e' : '#e2e8f0'};background:${selectedCats.has(cat.id) ? '#f0fdfa' : '#f8fafc'};font-size:0.78rem;font-weight:700;cursor:pointer;">
                <input type="checkbox" class="wa-grp-cat-chk" value="${cat.id}" ${selectedCats.has(cat.id) ? 'checked' : ''} />
                <span>${cat.label}</span>
              </label>
            `).join('')}
          </div>
        </div>

        <button type="button" class="btn" style="background:#16a34a;color:#fff;border:none;padding:9px 20px;border-radius:10px;font-weight:900;cursor:pointer;width:100%;" onclick="saveWaGroupRoomForm()">
          ${editRoom ? '💾 حفظ التعديلات على الجروب' : '💾 حفظ وربط الجروب كغرفة في الشات'}
        </button>
      </div>

      <div>
        <div style="font-weight:900;font-size:0.9rem;margin-bottom:8px;">📋 الجروبات المربوطة حالياً بالنظام (${linkedRooms.length})</div>
        ${linkedRooms.length === 0 ? `
          <div style="padding:16px;text-align:center;border-radius:10px;border:1px dashed #cbd5e1;color:var(--text-muted);font-size:0.82rem;">
            لم يتم ربط أي جروب واتساب بعد — اختر جروب من الأعلى واضغط «حفظ وربط الجروب».
          </div>
        ` : linkedRooms.map(r => {
          const allowedNames = (r.allowedUserIds || [])
            .map(uid => users.find(u => u.id === uid)?.name || uid)
            .join('، ');
          const catLabels = (r.notifyCategories || [])
            .map(cid => WA_GROUP_NOTIFY_CATEGORIES.find(c => c.id === cid)?.label || cid);
          return `
            <div style="padding:12px 14px;border-radius:12px;border:1px solid var(--border-color,#e2e8f0);background:var(--bg-card,#fff);margin-bottom:8px;">
              <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:6px;">
                <div style="font-weight:900;font-size:0.92rem;">
                  ${r.icon || '👥'} ${escapeWaHtml(r.name)}
                  <span style="font-size:0.7rem;background:#dcfce7;color:#166534;padding:2px 7px;border-radius:99px;margin-right:6px;">
                    ${r.twoWaySync !== false ? '🔄 اتجاهين' : '🔔 إشعارات فقط'}
                  </span>
                </div>
                <div style="display:flex;gap:5px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-sm btn-outline" style="font-size:0.74rem;padding:3px 8px;border-color:#0284c7;color:#0369a1;" onclick="sendTestWhatsAppGroupNow('${r.id}')">🧪 تجربة</button>
                  <button type="button" class="btn btn-sm btn-outline" style="font-size:0.74rem;padding:3px 8px;" onclick="editWaGroupRoom('${r.id}')">✏️ تعديل</button>
                  <button type="button" class="btn btn-sm btn-outline" style="font-size:0.74rem;padding:3px 8px;border-color:#ef4444;color:#dc2626;" onclick="deleteWaGroupRoom('${r.id}')">🗑️ إلغاء</button>
                </div>
              </div>
              <div style="font-size:0.76rem;color:var(--text-muted);margin-bottom:4px;">
                <strong>🔒 الصلاحية (${(r.allowedUserIds || []).length} مستخدم):</strong> ${escapeWaHtml(allowedNames || 'الإدارة فقط')}
              </div>
              <div style="font-size:0.75rem;color:#0f766e;">
                <strong>🔔 الإشعارات التلقائية:</strong> ${catLabels.length > 0 ? catLabels.map(l => `<span style="display:inline-block;background:#f0fdfa;border:1px solid #99f6e4;padding:1px 6px;border-radius:6px;margin:2px;">${l}</span>`).join('') : '<span style="color:#64748b;">بدون إشعارات تلقائية (شات فقط)</span>'}
              </div>
            </div>
          `;
        }).join('')}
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
  window.openWhatsAppGroupsManagerModal = openWhatsAppGroupsManagerModal;
  window.closeWhatsAppGroupsManagerModal = closeWhatsAppGroupsManagerModal;
  window.fetchWhatsAppGroupsNow = fetchWhatsAppGroupsNow;
  window.filterWaGroupsDropdown = filterWaGroupsDropdown;
  window.onWaGroupSelectChanged = onWaGroupSelectChanged;
  window.saveWaGroupRoomForm = saveWaGroupRoomForm;
  window.editWaGroupRoom = editWaGroupRoom;
  window.cancelEditWaGroupRoom = cancelEditWaGroupRoom;
  window.deleteWaGroupRoom = deleteWaGroupRoom;
  async function sendDailyTimesheetToWhatsAppGroup(dateStr = '') {
    const uid = typeof currentUser !== 'undefined' && currentUser ? currentUser.id : '';
    const d = String(dateStr || '').trim();
    if (typeof showToast === 'function') {
      showToast('⏳ جاري تجهيز صورة جدول التيم شيت وإرسالها لجروب الواتساب...', 'info');
    }
    const direct = await tryFetchBridgeJson('/api/whatsapp/groups/send-timesheet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: d, userId: uid })
    }, 28000);
    if (direct && direct.ok) {
      if (typeof showToast === 'function') {
        showToast(`✅ تم إرسال صورة جدول تيم شيت يوم (${direct.date || d}) لجروب الواتساب بنجاح!`, 'success');
      }
      return true;
    }
    const queued = await queueWhatsAppCommandViaFirebase({
      id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: uid,
      action: 'send_timesheet',
      date: d,
      createdAtMs: Date.now()
    });
    if (typeof showToast === 'function') {
      if (queued) {
        showToast('✅ تم إرسال أمر رفع صورة التيم شيت للسيرفر — ستصل للجروب خلال ثوانٍ!', 'success');
      } else {
        showToast('⚠️ تعذر الاتصال بجسر الواتساب — تأكد من تشغيل سيرفر المصنع.', 'warning');
      }
    }
    return queued;
  }

  async function sendFinishedStockMatrixToWhatsAppGroup(note = 'تحديث المخزون') {
    const uid = typeof currentUser !== 'undefined' && currentUser ? currentUser.id : '';
    if (typeof showToast === 'function') {
      showToast('⏳ جاري تجهيز صورة جدول كميات المنتج التام وإرسالها لجروب المخازن...', 'info');
    }
    const direct = await tryFetchBridgeJson('/api/whatsapp/groups/send-stock-matrix', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note, userId: uid })
    }, 28000);
    if (direct && direct.ok) {
      if (typeof showToast === 'function') {
        showToast('✅ تم إرسال صورة جدول كميات المنتج التام (بدون أسعار) لجروب المخازن بنجاح!', 'success');
      }
      return true;
    }
    const queued = await queueWhatsAppCommandViaFirebase({
      id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: uid,
      action: 'send_stock_matrix',
      note,
      createdAtMs: Date.now()
    });
    if (typeof showToast === 'function') {
      if (queued) {
        showToast('✅ تم إرسال أمر رفع جدول كميات المنتج التام للسيرفر — سيصل لجروب المخازن خلال ثوانٍ!', 'success');
      } else {
        showToast('⚠️ تعذر الاتصال بجسر الواتساب — تأكد من تشغيل سيرفر المصنع.', 'warning');
      }
    }
    return queued;
  }

  async function fetchMyWhatsAppContactsFromBridge(userId = '') {
    const uid = userId || (typeof currentUser !== 'undefined' && currentUser ? currentUser.id : 'u-2');
    // Refresh bridgeUrl from Firebase first so we always hit the live 24/7 cloud tunnel
    await fetchBridgeFromFirebaseOnly();
    const res = await tryFetchBridgeJson(`/api/whatsapp/contacts?userId=${encodeURIComponent(uid)}`, {
      method: 'GET',
      cache: 'no-store'
    }, 10000);
    return res || { ok: false, contacts: [], count: 0, error: 'تعذر الاتصال بسيرفر الواتساب السحابي' };
  }

  async function syncMyWhatsAppContactsFromBridge(userId = '') {
    const uid = userId || (typeof currentUser !== 'undefined' && currentUser ? currentUser.id : 'u-2');
    await fetchBridgeFromFirebaseOnly();
    const res = await tryFetchBridgeJson('/api/whatsapp/contacts/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: uid })
    }, 20000);
    return res || { ok: false, contacts: [], count: 0, error: 'تعذر مزامنة جهات الاتصال من السيرفر السحابي' };
  }

  async function fetchPortalOfferPosterPngBase64({ offerData = null, posterOptions = null } = {}) {
    if (!offerData) return { ok: false, error: 'بيانات العرض غير متاحة' };
    await fetchBridgeFromFirebaseOnly();
    const res = await tryFetchBridgeJson('/api/whatsapp/offer-poster-png', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ offerData, posterOptions })
    }, 30000);
    return res || { ok: false, error: 'تعذر توليد صورة العرض من السيرفر السحابي' };
  }

  async function sendPortalOfferToSelectedClientsWhatsApp({ offerId = '', offerTitle = '', offerData = null, posterOptions = null, posterImageBase64 = '', includePosterImage = true, recipients = [], messageText = '' } = {}) {
    const uid = typeof currentUser !== 'undefined' && currentUser ? currentUser.id : '';
    const list = Array.isArray(recipients) ? recipients.filter(r => r && (r.phone || r.jid)) : [];
    if (list.length === 0) {
      return { ok: false, error: 'لم يتم اختيار أي عميل له رقم واتساب' };
    }
    await fetchBridgeFromFirebaseOnly();
    const timeoutMs = Math.min(240000, Math.max(30000, list.length * 5500 + 18000));
    const direct = await tryFetchBridgeJson('/api/whatsapp/send-offer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ offerId, offerTitle, offerData, posterOptions, posterImageBase64, includePosterImage, recipients: list, messageText, userId: uid })
    }, timeoutMs);
    if (direct && (direct.ok || Array.isArray(direct.results))) {
      return direct;
    }
    const queued = await queueWhatsAppCommandViaFirebase({
      id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId: uid,
      action: 'send_offer_whatsapp',
      offerId,
      offerTitle,
      offerData,
      posterOptions,
      includePosterImage,
      recipients: list.map(r => ({ clientId: r.clientId || '', clientName: r.clientName || '', phone: r.phone || '', jid: r.jid || '' })),
      messageText,
      createdAtMs: Date.now()
    });
    if (queued) {
      return {
        ok: true,
        queued: true,
        sentCount: list.length,
        failedCount: 0,
        total: list.length
      };
    }
    return { ok: false, error: 'تعذر الاتصال بسيرفر الواتساب السحابي حالياً' };
  }

  window.sendDailyTimesheetToWhatsAppGroup = sendDailyTimesheetToWhatsAppGroup;
  window.sendFinishedStockMatrixToWhatsAppGroup = sendFinishedStockMatrixToWhatsAppGroup;
  window.sendTestWhatsAppGroupNow = sendTestWhatsAppGroupNow;
  window.fetchMyWhatsAppContactsFromBridge = fetchMyWhatsAppContactsFromBridge;
  window.syncMyWhatsAppContactsFromBridge = syncMyWhatsAppContactsFromBridge;
  window.fetchPortalOfferPosterPngBase64 = fetchPortalOfferPosterPngBase64;
  window.sendPortalOfferToSelectedClientsWhatsApp = sendPortalOfferToSelectedClientsWhatsApp;
})();

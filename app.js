/* Standalone HTML/CSS/JS version of Zekra (ذكرى) — works directly via file:// with no server! */
(function () {
  'use strict';

  const KEYS = {
    gifts: 'zekra_static_gifts_v1',
    config: 'zekra_static_config_v1',
    adminSecret: 'zekra_static_admin_secret_v1',
  };

  // Supabase cloud backend for ultra-short share links & real-time sync across all devices
  const SUPABASE_URL = 'https://shdjnqkssxxxpessmoyp.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_lGcoHu5BxTe1D4PrULIxyA_SGnbjxFT';

  async function sbRpc(fnName, params) {
    const res = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + fnName, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + SUPABASE_KEY,
      },
      body: JSON.stringify(params || {}),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error('Supabase RPC error ' + res.status + ': ' + txt);
    }
    return res.json();
  }

  function rowToGift(row) {
    if (!row) return null;
    const d = row.data || {};
    return {
      ...d,
      slug: row.slug,
      adminToken: row.adminToken || d.adminToken,
      contribToken: row.contribToken || row.contrib_token || d.contribToken,
      status: row.status || d.status || 'published',
      recipientName: row.recipientName || row.recipient_name || d.recipientName || '',
      occasion: row.occasion || d.occasion || 'عيد ميلاد',
      title: row.title || d.title || '',
      createdAt: row.createdAt || row.created_at || d.createdAt,
      updatedAt: row.updatedAt || row.updated_at || d.updatedAt,
      memories: Array.isArray(d.memories) ? d.memories : [],
    };
  }

  async function sbSaveRoom(gift) {
    const dataCopy = { ...gift };
    delete dataCopy.adminToken;
    const row = await sbRpc('upsert_room_by_admin', {
      p_slug: gift.slug,
      p_admin_token: gift.adminToken,
      p_contrib_token: gift.contribToken,
      p_status: gift.status || 'published',
      p_recipient_name: gift.recipientName || '',
      p_occasion: gift.occasion || 'عيد ميلاد',
      p_title: gift.title || '',
      p_data: dataCopy,
    });
    return rowToGift(row);
  }

  async function sbGetRoom(slug) {
    const row = await sbRpc('get_public_room', { p_slug: slug });
    return rowToGift(row);
  }

  async function sbGetRoomByAdmin(adminToken) {
    const row = await sbRpc('get_room_by_admin', { p_admin_token: adminToken });
    return rowToGift(row);
  }

  async function sbAppendMemory(slug, memory) {
    const row = await sbRpc('append_room_memory', { p_slug: slug, p_memory: memory });
    return rowToGift(row);
  }

  async function sbDeleteRoom(adminToken) {
    return sbRpc('delete_room_by_admin', { p_admin_token: adminToken });
  }

  async function sbListRooms() {
    const rows = await sbRpc('list_public_rooms', {});
    return Array.isArray(rows) ? rows.map(rowToGift).filter(Boolean) : [];
  }

  async function sbLoadSiteConfig() {
    try {
      const remote = await sbRpc('get_public_site_config', {});
      if (remote && typeof remote === 'object' && Object.keys(remote).length > 0) {
        const merged = { ...defaultSiteConfig(), ...remote };
        saveSiteConfig(merged);
        return merged;
      }
    } catch {
      // fallback to localStorage
    }
    return getSiteConfig();
  }

  async function sbSaveSiteConfig(token, cfg) {
    return sbRpc('update_site_config_by_admin', { p_token: token, p_config: cfg });
  }

  // ========== USERNAME + PASSWORD AUTH & AUTHOR OWNERSHIP ==========
  const AUTH_USERS_KEY = 'zekra_users_v1';
  const AUTH_SESSION_KEY = 'zekra_current_user_v1';
  const DEVICE_ID_KEY = 'zekra_device_id_v1';
  const SITE_ADMIN_UNLOCKED_KEY = 'zekra_site_admin_unlocked_v1';

  function getDeviceId() {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = 'dev_' + makeToken(8);
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  }

  function getCurrentUser() {
    return readJson(AUTH_SESSION_KEY, null);
  }

  function getCurrentAuthorId() {
    const u = getCurrentUser();
    if (u && u.username) return 'u:' + String(u.username).toLowerCase();
    return getDeviceId();
  }

  function isSiteAdminBrowser() {
    return localStorage.getItem(SITE_ADMIN_UNLOCKED_KEY) === '1';
  }

  async function sha256Hex(str) {
    if (window.crypto && window.crypto.subtle) {
      const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return btoa(unescape(encodeURIComponent(str)));
  }

  function renderAuthButton() {
    const u = getCurrentUser();
    if (u && u.username) {
      return `<button type="button" class="btn btn-secondary btn-sm" data-open-auth title="الحساب">👤 ${esc(u.username)}</button>`;
    }
    return `<button type="button" class="btn btn-secondary btn-sm" data-open-auth>🔐 دخول</button>`;
  }

  function openAuthModal(onChanged) {
    const existing = document.getElementById('zekra-auth-modal');
    if (existing) existing.remove();

    let mode = 'login';
    const wrap = document.createElement('div');
    wrap.id = 'zekra-auth-modal';
    wrap.className = 'modal-backdrop';

    function draw() {
      const cur = getCurrentUser();
      if (cur && cur.username) {
        wrap.innerHTML = `
          <div class="modal-card" style="max-width:400px;text-align:center;">
            <div class="modal-header"><h3>👤 حسابك</h3><button type="button" class="btn btn-ghost btn-sm" id="auth-close">✕</button></div>
            <p style="font-size:1.05rem;">مسجّل الدخول باسم: <strong>${esc(cur.username)}</strong></p>
            <p style="font-size:0.86rem;color:var(--text-muted);">يمكنك حذف الرسائل التي ترسلها باسم هذا الحساب.</p>
            <button type="button" class="btn btn-danger btn-block" id="auth-logout">تسجيل الخروج</button>
          </div>
        `;
        wrap.querySelector('#auth-close')?.addEventListener('click', () => wrap.remove());
        wrap.querySelector('#auth-logout')?.addEventListener('click', () => {
          localStorage.removeItem(AUTH_SESSION_KEY);
          showToast('تم تسجيل الخروج.', 'info');
          wrap.remove();
          if (onChanged) onChanged();
        });
        return;
      }

      wrap.innerHTML = `
        <div class="modal-card" style="max-width:420px;">
          <div class="modal-header"><h3>${mode === 'login' ? '🔐 تسجيل الدخول' : '✨ إنشاء حساب جديد'}</h3><button type="button" class="btn btn-ghost btn-sm" id="auth-close">✕</button></div>
          <nav class="tabs" style="margin-bottom:14px;">
            <button type="button" class="tab-btn ${mode === 'login' ? 'active' : ''}" data-am="login">تسجيل الدخول</button>
            <button type="button" class="tab-btn ${mode === 'register' ? 'active' : ''}" data-am="register">حساب جديد</button>
          </nav>
          <div class="field"><label>اسم المستخدم</label><input class="input" id="auth-user" placeholder="مثال: ahmed" autocomplete="username" /></div>
          <div class="field"><label>كلمة المرور</label><input class="input" id="auth-pass" type="password" placeholder="••••••" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" /></div>
          <button type="button" class="btn btn-primary btn-block" id="auth-submit">${mode === 'login' ? 'دخول' : 'إنشاء الحساب والدخول'}</button>
        </div>
      `;
      wrap.querySelector('#auth-close')?.addEventListener('click', () => wrap.remove());
      wrap.querySelectorAll('[data-am]').forEach((b) => b.addEventListener('click', () => { mode = b.getAttribute('data-am'); draw(); }));
      wrap.querySelector('#auth-submit')?.addEventListener('click', async () => {
        const username = String(wrap.querySelector('#auth-user')?.value || '').trim();
        const password = String(wrap.querySelector('#auth-pass')?.value || '');
        if (!username || username.length < 2) { showToast('اكتب اسم مستخدم (حرفين على الأقل).', 'error'); return; }
        if (!password || password.length < 4) { showToast('كلمة المرور يجب أن تكون 4 أحرف على الأقل.', 'error'); return; }
        const users = readJson(AUTH_USERS_KEY, {});
        const key = username.toLowerCase();
        if (mode === 'register') {
          if (users[key]) { showToast('اسم المستخدم مستخدم بالفعل.', 'error'); return; }
          const salt = makeToken(8);
          const hash = await sha256Hex(salt + ':' + password);
          users[key] = { username, salt, hash, createdAt: new Date().toISOString() };
          writeJson(AUTH_USERS_KEY, users, true);
          writeJson(AUTH_SESSION_KEY, { username }, true);
          showToast('تم إنشاء حسابك وتسجيل الدخول!', 'success');
          wrap.remove();
          if (onChanged) onChanged();
        } else {
          const rec = users[key];
          if (!rec) { showToast('الحساب غير موجود — أنشئ حسابًا جديدًا أولًا.', 'error'); return; }
          const hash = await sha256Hex(rec.salt + ':' + password);
          if (hash !== rec.hash) { showToast('كلمة المرور غير صحيحة.', 'error'); return; }
          writeJson(AUTH_SESSION_KEY, { username: rec.username }, true);
          showToast('مرحبًا بك يا ' + rec.username + '!', 'success');
          wrap.remove();
          if (onChanged) onChanged();
        }
      });
    }

    wrap.addEventListener('click', (e) => { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
    draw();
  }

  function bindAuthButtons(container, onChanged) {
    container.querySelectorAll('[data-open-auth]').forEach((b) => {
      b.addEventListener('click', () => openAuthModal(onChanged));
    });
  }

  const DEFAULT_SECRET = 'wmV35z2u1SA7aBhTUi2wMI8uy8KcaRVqy537SFO7mvw';
  const COLOR_SWATCHES = ['#c45c4b', '#8f4f7f', '#2f6f6d', '#3e62a8', '#b87d2e', '#b84266'];
  const EMOJI_CHOICES = ['✦', '🎂', '💛', '📌', '🎉', '🎓', '🌷', '🎁', '💌', '🔐', '🎙️', '🛠️', '📱', '✨', '🌟', '🎈', '📷', '🎬', '🎵', '🫶'];
  const WALLPAPERS = [
    { id: 'dots', label: 'ورق منقط' },
    { id: 'cork', label: 'لوح فلين' },
    { id: 'linen', label: 'نسيج كتان' },
    { id: 'gradient-sunset', label: 'غروب دافئ' },
    { id: 'gradient-ocean', label: 'محيط هادئ' },
    { id: 'gradient-lavender', label: 'لافندر' },
    { id: 'stars', label: 'ليلة نجوم' },
  ];
  const CARD_COLORS = [
    { id: 'white', label: 'أبيض' },
    { id: 'butter', label: 'أصفر دافئ' },
    { id: 'blush', label: 'وردي' },
    { id: 'mint', label: 'نعناعي' },
    { id: 'lavender', label: 'لافندر' },
    { id: 'sky', label: 'سماوي' },
  ];
  const OCCASION_PRESETS = {
    'عيد ميلاد': { template: 'warm', accentColor: '#c45c4b', wallpaper: 'gradient-sunset' },
    'ذكرى سنوية': { template: 'rose', accentColor: '#b84266', wallpaper: 'gradient-lavender' },
    'حدث معين': { template: 'warm', accentColor: '#2f6f6d', wallpaper: 'cork' },
    'احتفال بمناسبة': { template: 'warm', accentColor: '#b87d2e', wallpaper: 'dots' },
    'تخرج': { template: 'starlight', accentColor: '#3e62a8', wallpaper: 'stars' },
    'شكر وتقدير': { template: 'warm', accentColor: '#2f6f6d', wallpaper: 'linen' },
  };
  const SECTION_LABELS = {
    branches: 'المسارات التفاعلية',
    memories: 'الذكريات والرسائل',
    secret: 'الرسالة السرية بسؤال',
    closing: 'خاتمة الإهداء',
  };

  function defaultSiteConfig() {
    return {
      siteName: 'ذكرى',
      logoEmoji: '✦',
      logoUrl: '',
      uiIcons: {
        rooms: { label: 'أيقونة الغرف', emoji: '🚪', url: '' },
        present: { label: 'أيقونة العرض التقديمي', emoji: '▶', url: '' },
        gift: { label: 'أيقونة صندوق الإهداء (المقدمة)', emoji: '🎁', url: '' },
        secretLocked: { label: 'أيقونة الرسالة السرية (مغلقة)', emoji: '🔐', url: '' },
        secretUnlocked: { label: 'أيقونة الرسالة السرية (مفتوحة)', emoji: '🔓', url: '' },
        closing: { label: 'أيقونة الخاتمة', emoji: '✨', url: '' },
      },
      accentColor: '#c45c4b',
      fontFamily: 'Cairo',
      template: 'warm',
      defaultWallpaper: 'dots',
      heroBadge: 'مجاني · عربي بالكامل · يعمل مباشرة في المتصفح',
      heroTitle: 'اصنع إهداءً رقميًا تفاعليًا يجمع الذكريات والأصوات والمفاجآت في مكان واحد',
      heroSubtitle: 'بدل إرسال صور ورسائل متفرقة، اجمع لحظاتكم الجميلة في غرف ذكريات بأسلوب Padlet، وأضف مسارات تفاعلية وعرضًا تقديميًا ورسالة سرية.',
      heroCtaText: 'ابدأ إنشاء إهدائك الآن ←',
      footerText: 'منصة ذكرى للإهداءات التفاعلية — نسخة HTML مستقلة.',
      features: [
        { id: 'feat_1', emoji: '🎁', iconUrl: '', title: 'حائط وخلفيات قابلة للتغيير', description: 'اختر خلفية الحائط بأسلوب Padlet، أو ارفع صورة خاصة يتحكم بها منشئ الاحتفال.', visible: true },
        { id: 'feat_2', emoji: '🚪', iconUrl: '', title: 'غرف للمناسبات', description: 'تصفّح كل مناسبة وشاهد أسماء المرسلين ومعاينة الرسائل وافتح أي غرفة مباشرة.', visible: true },
        { id: 'feat_3', emoji: '▶', iconUrl: '', title: 'عرض تقديمي (شرائح)', description: 'خيار مدمج داخل إنشاء الإهداء لعرض الصور والفيديو والصوت بملء الشاشة.', visible: true },
        { id: 'feat_4', emoji: '🔐', iconUrl: '', title: 'مسارات ورسالة سرية', description: 'مسار استرجاع ذكرى يدعم الصور والفيديو، ورسالة سرية تُفتح بسؤال خاص.', visible: true },
        { id: 'feat_5', emoji: '🛠️', iconUrl: '', title: 'إدارة مرئية بالماوس', description: 'لوحة أدمن خاصة لتغيير الشعار والاسم والألوان وأماكن البوكسات بالسحب والإفلات.', visible: true },
        { id: 'feat_6', emoji: '📱', iconUrl: '', title: 'يعمل دون خادم', description: 'موقع HTML/CSS/JS مستقل يمكنك فتحه مباشرة أو رفعه على أي استضافة مجانية.', visible: true },
      ],
      sections: [
        { id: 'hero', label: 'الواجهة الرئيسية (Hero)', visible: true },
        { id: 'categories', label: 'قسم الفئات والمناسبات', visible: true },
        { id: 'features', label: 'صندوق المزايا', visible: true },
        { id: 'saved', label: 'الإهداءات المحفوظة محليًا', visible: true },
      ],
      categories: [
        { id: 'cat_birthday', occasion: 'عيد ميلاد', emoji: '🎂', iconUrl: '', title: 'يوم ميلاد', subtitle: 'بطاقات تهنئة ومفاجأة سرية', visible: true },
        { id: 'cat_anniversary', occasion: 'ذكرى سنوية', emoji: '💛', iconUrl: '', title: 'ذكرى سنوية', subtitle: 'خط زمني لأجمل اللحظات', visible: true },
        { id: 'cat_event', occasion: 'حدث معين', emoji: '📌', iconUrl: '', title: 'حدث معين', subtitle: 'توثيق رحلة أو لقاء مميز', visible: true },
        { id: 'cat_celebration', occasion: 'احتفال بمناسبة', emoji: '🎉', iconUrl: '', title: 'احتفال بمناسبة', subtitle: 'زواج، نجاح، أو خبر سعيد', visible: true },
        { id: 'cat_grad', occasion: 'تخرج', emoji: '🎓', iconUrl: '', title: 'تخرج وإنجاز', subtitle: 'تهاني الأهل والأصدقاء', visible: true },
        { id: 'cat_thanks', occasion: 'شكر وتقدير', emoji: '🌷', iconUrl: '', title: 'شكر وتقدير', subtitle: 'رسائل امتنان لا تُنسى', visible: true },
      ],
    };
  }

  // Storage helpers
  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function writeJson(key, val, silent) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch {
      if (!silent) {
        showToast('التخزين المحلي ممتلئ — سيتم الاعتماد على الحفظ السحابي.', 'info');
      }
      return false;
    }
  }
  function getAdminSecret() {
    let s = localStorage.getItem(KEYS.adminSecret);
    if (!s) {
      s = DEFAULT_SECRET;
      localStorage.setItem(KEYS.adminSecret, s);
    }
    return s;
  }
  function getSiteConfig() {
    return { ...defaultSiteConfig(), ...readJson(KEYS.config, {}) };
  }
  function saveSiteConfig(cfg) {
    return writeJson(KEYS.config, cfg);
  }
  function getGifts() {
    return readJson(KEYS.gifts, []);
  }
  function saveGifts(list, silent) {
    return writeJson(KEYS.gifts, list, silent !== false);
  }

  // Utilities
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function makeToken(len) {
    const bytes = new Uint8Array(len || 16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  function normalizeAr(text) {
    return String(text || '')
      .trim()
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ');
  }
  function getInitial(name) {
    const s = String(name || '').trim();
    return s ? s.charAt(0) : '✦';
  }
  function formatDateAr(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      return d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
    } catch {
      return iso;
    }
  }
  function showToast(msg, type) {
    const box = document.getElementById('toast-container');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('تم نسخ الرابط', 'success')).catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }
  function fallbackCopy(text) {
    const inp = document.createElement('input');
    inp.value = text;
    document.body.appendChild(inp);
    inp.select();
    document.execCommand('copy');
    inp.remove();
    showToast('تم نسخ الرابط', 'success');
  }
  function applyTheme(theme) {
    const root = document.getElementById('app');
    if (!root) return;
    root.classList.remove('theme-warm', 'theme-starlight', 'theme-rose', 'font-Cairo', 'font-Tajawal', 'font-Amiri');
    root.classList.add('theme-' + (theme.template || 'warm'));
    root.classList.add('font-' + (theme.fontFamily || 'Cairo'));
    root.style.setProperty('--accent', theme.accentColor || '#c45c4b');
  }
  function brandMark(cfg, size) {
    const s = size || 38;
    if (cfg && cfg.logoUrl) {
      return `<img src="${esc(cfg.logoUrl)}" alt="" style="width:${s}px;height:${s}px;object-fit:contain;border-radius:10px;background:transparent;border:none;padding:0;display:block;" />`;
    }
    return `<span class="brand-mark" style="width:${s}px;height:${s}px;border-radius:12px;" aria-hidden="true">${esc((cfg && cfg.logoEmoji) || '✦')}</span>`;
  }
  function renderIcon(emoji, url, size) {
    const s = size || 28;
    if (url) {
      return `<img src="${esc(url)}" alt="" style="width:${s}px;height:${s}px;object-fit:contain;border-radius:8px;vertical-align:middle;display:inline-block;" />`;
    }
    return esc(emoji || '✦');
  }
  function getUiIcon(cfg, key, fallbackEmoji, size) {
    const entry = (cfg && cfg.uiIcons && cfg.uiIcons[key]) || { emoji: fallbackEmoji, url: '' };
    return renderIcon(entry.emoji || fallbackEmoji, entry.url || '', size || 20);
  }
  function parseMusicSource(rawUrl) {
    const url = String(rawUrl || '').trim();
    if (!url) return { type: 'none', url: '' };
    // YouTube (watch, youtu.be, shorts, embed, music.youtube.com)
    const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?.*?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i);
    if (ytMatch) {
      const id = ytMatch[1];
      return {
        type: 'youtube',
        id,
        url,
        embedUrl: 'https://www.youtube.com/embed/' + id + '?autoplay=1&loop=1&playlist=' + id + '&playsinline=1&rel=0&enablejsapi=1',
      };
    }
    // Spotify (track, album, playlist, episode)
    const spMatch = url.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist|episode)\/([A-Za-z0-9]+)/i);
    if (spMatch) {
      return {
        type: 'spotify',
        kind: spMatch[1],
        id: spMatch[2],
        url,
        embedUrl: 'https://open.spotify.com/embed/' + spMatch[1] + '/' + spMatch[2] + '?utm_source=generator',
      };
    }
    if (url.startsWith('data:audio/') || /\.(mp3|wav|ogg|m4a|aac)(\?.*)?$/i.test(url)) {
      return { type: 'audio', url };
    }
    return { type: 'link', url };
  }

  function compressImageFile(file, maxDim, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          try {
            // Preserve transparency for PNG and WebP images (check both MIME type and filename extension)
            const isTransparentType = file.type === 'image/png' || file.type === 'image/webp' || /\.(png|webp)$/i.test(file.name || '');
            const outMime = isTransparentType ? ((file.type === 'image/webp' || /\.webp$/i.test(file.name || '')) ? 'image/webp' : 'image/png') : 'image/jpeg';
            const dataUrl = outMime === 'image/png'
              ? canvas.toDataURL('image/png')
              : canvas.toDataURL(outMime, quality);
            resolve(dataUrl);
          } catch {
            resolve(reader.result);
          }
        };
        img.onerror = () => resolve(reader.result);
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('تعذرت قراءة الصورة.'));
      reader.readAsDataURL(file);
    });
  }

  const STORAGE_BUCKET = 'zekra-media';
  const MAX_CLOUD_IMAGE_BYTES = 25 * 1024 * 1024;
  const MAX_CLOUD_MEDIA_BYTES = 50 * 1024 * 1024;

  function guessExtFromFile(file) {
    const name = String(file?.name || '');
    const m = name.match(/\.([a-zA-Z0-9]{2,5})$/);
    if (m) return m[1].toLowerCase();
    const map = {
      'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp',
      'image/svg+xml': 'svg', 'image/avif': 'avif', 'video/mp4': 'mp4', 'video/webm': 'webm',
      'video/quicktime': 'mov', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a',
    };
    return map[file?.type] || 'bin';
  }

  async function sbUploadMedia(file) {
    const ext = guessExtFromFile(file);
    const rand = Math.random().toString(36).slice(2, 10);
    const path = `uploads/${Date.now()}_${rand}.${ext}`;
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${path}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + SUPABASE_KEY,
        'Content-Type': file.type || 'application/octet-stream',
        'x-upsert': 'false',
      },
      body: file,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error('Cloud upload failed (' + res.status + '): ' + txt);
    }
    return `${SUPABASE_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${path}`;
  }

  async function readFileAsDataUrl(file) {
    if (!file) throw new Error('لم يتم اختيار ملف.');
    const isImage = file.type && file.type.startsWith('image/');
    const maxBytes = isImage ? MAX_CLOUD_IMAGE_BYTES : MAX_CLOUD_MEDIA_BYTES;
    if (file.size > maxBytes) {
      const mb = Math.round(maxBytes / (1024 * 1024));
      throw new Error(`الملف كبير جدًا؛ الحد الأقصى الآن هو ${mb} ميجابايت.`);
    }
    // Primary: Upload original binary directly to Supabase Storage (keeps animated GIF/WebP & transparent PNG 100% intact + zero localStorage bloat!)
    try {
      return await sbUploadMedia(file);
    } catch {
      // Fallback: local data URL (compressed for static images) when offline or if cloud upload fails
    }
    return new Promise((resolve, reject) => {
      if (isImage && file.type !== 'image/svg+xml' && file.type !== 'image/gif' && file.type !== 'image/webp') {
        return compressImageFile(file, 1100, 0.76).then(resolve).catch(reject);
      }
      if (file.size > 4 * 1024 * 1024) {
        return reject(new Error('تعذر الرفع للسحابة والملف أكبر من 4 ميجابايت؛ تحقق من الاتصال أو الصق رابطًا مباشرًا.'));
      }
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('تعذرت قراءة الملف.'));
      reader.readAsDataURL(file);
    });
  }
  function baseHashUrl(hashPath) {
    return window.location.href.split('#')[0] + '#' + hashPath;
  }

  function bytesToBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(b64u) {
    let b64 = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function utf8ToBase64Url(str) {
    return bytesToBase64Url(new TextEncoder().encode(str));
  }

  function base64UrlToUtf8(b64u) {
    return new TextDecoder().decode(base64UrlToBytes(b64u));
  }

  function compactGift(gift) {
    let strippedMedia = false;
    const c = {};
    c.s = gift.slug;
    if (gift.contribToken) c.ct = gift.contribToken;
    c.rn = gift.recipientName;
    if (gift.occasion) c.oc = gift.occasion;
    if (gift.title) c.t = gift.title;
    if (gift.introMessage) c.im = gift.introMessage;
    if (gift.closingMessage) c.cm = gift.closingMessage;
    if (gift.updatedAt) c.u = gift.updatedAt;
    if (gift.theme) {
      let wu = gift.theme.wallpaperUrl || '';
      let wp = gift.theme.wallpaper || 'dots';
      if (wu.startsWith('data:') && wu.length > 4000) { wu = ''; if (wp === 'custom') wp = 'dots'; strippedMedia = true; }
      c.th = [gift.theme.template || 'warm', gift.theme.accentColor || '#c45c4b', gift.theme.fontFamily || 'Cairo', gift.theme.layout || 'wall', wp];
      if (wu) c.th.push(wu);
    }
    if (gift.music && gift.music.enabled && gift.music.url) {
      c.mu = [gift.music.url, gift.music.title || ''];
    }
    if (gift.branches && gift.branches.enabled) {
      c.br = [
        gift.branches.prompt || '',
        (gift.branches.options || []).map((o) => {
          let mu = o.mediaUrl || '';
          let mt = o.mediaType || '';
          if (mu.startsWith('data:') && mu.length > 4000) { mu = ''; mt = ''; strippedMedia = true; }
          const arr = [o.id || '', o.label || '', o.subtitle || '', o.contentTitle || '', o.contentText || ''];
          if (mu) { arr.push(mt, mu); }
          return arr;
        }),
      ];
    }
    if (gift.secretMessage && gift.secretMessage.enabled) {
      const sm = gift.secretMessage;
      c.sm = [sm.question || '', sm.hint || '', sm.answer || '', sm.message || ''];
    }
    c.m = (gift.memories || [])
      .filter((m) => m.visibility !== 'deleted')
      .map((m) => {
        let mu = m.mediaUrl || '';
        if (mu.startsWith('data:') && mu.length > 4000) { mu = ''; strippedMedia = true; }
        return [
          m.id || ('m_' + makeToken(3)),
          m.type === 'photo' ? 'p' : m.type === 'video' ? 'v' : 't',
          m.title || '',
          m.text || '',
          mu,
          m.senderName || '',
          m.showSender ? 1 : 0,
          m.cardColor || 'butter',
          m.date || '',
        ];
      });
    return { compact: c, strippedMedia };
  }

  function expandCompactGift(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (obj.slug) return obj; // legacy full object
    if (!obj.s) return null;
    const th = obj.th || [];
    return {
      slug: obj.s,
      contribToken: obj.ct || '',
      status: 'published',
      recipientName: obj.rn || '',
      occasion: obj.oc || 'عيد ميلاد',
      title: obj.t || ('إهداء خاص إلى ' + (obj.rn || '')),
      introMessage: obj.im || '',
      closingMessage: obj.cm || '',
      updatedAt: obj.u || new Date().toISOString(),
      theme: {
        template: th[0] || 'warm',
        accentColor: th[1] || '#c45c4b',
        fontFamily: th[2] || 'Cairo',
        layout: th[3] || 'wall',
        wallpaper: th[4] || 'dots',
        wallpaperUrl: th[5] || '',
      },
      music: obj.mu ? { enabled: true, url: obj.mu[0], title: obj.mu[1] || '' } : { enabled: false, url: '', title: '' },
      branches: obj.br ? {
        enabled: true,
        prompt: obj.br[0] || '',
        options: (obj.br[1] || []).map((o) => ({
          id: o[0] || '', label: o[1] || '', subtitle: o[2] || '', contentTitle: o[3] || '', contentText: o[4] || '',
          mediaType: o[5] || '', mediaUrl: o[6] || '',
        })),
      } : { enabled: false, prompt: '', options: [] },
      secretMessage: obj.sm ? {
        enabled: true, question: obj.sm[0] || '', hint: obj.sm[1] || '', answer: obj.sm[2] || '', message: obj.sm[3] || '', allowSkip: true,
      } : { enabled: false, question: '', hint: '', answer: '', message: '', allowSkip: true },
      memories: (obj.m || []).map((m) => ({
        id: m[0],
        type: m[1] === 'p' ? 'photo' : m[1] === 'v' ? 'video' : 'text',
        title: m[2] || '',
        text: m[3] || '',
        mediaUrl: m[4] || '',
        senderName: m[5] || '',
        showSender: m[6] === 1,
        cardColor: m[7] || 'butter',
        date: m[8] || '',
        visibility: 'visible',
      })),
    };
  }

  function buildShareablePayload(gift) {
    const { compact, strippedMedia } = compactGift(gift);
    return {
      encoded: utf8ToBase64Url(JSON.stringify(compact)),
      strippedMedia,
    };
  }

  async function buildShortEncodedGift(gift) {
    const { compact, strippedMedia } = compactGift(gift);
    const jsonStr = JSON.stringify(compact);
    if (typeof CompressionStream !== 'undefined') {
      try {
        const stream = new Blob([jsonStr]).stream().pipeThrough(new CompressionStream('deflate-raw'));
        const buf = new Uint8Array(await new Response(stream).arrayBuffer());
        return { encoded: 'z.' + bytesToBase64Url(buf), strippedMedia };
      } catch {
        // fallback below
      }
    }
    return { encoded: utf8ToBase64Url(jsonStr), strippedMedia };
  }

  async function decodeSharedGift(encoded) {
    try {
      let jsonStr;
      if (encoded.startsWith('z.') && typeof DecompressionStream !== 'undefined') {
        const rawBytes = base64UrlToBytes(encoded.slice(2));
        const stream = new Blob([rawBytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        jsonStr = await new Response(stream).text();
      } else {
        jsonStr = base64UrlToUtf8(encoded);
      }
      return expandCompactGift(JSON.parse(jsonStr));
    } catch {
      return null;
    }
  }

  // Hash Router
  const appEl = document.getElementById('app');
  let activeKeyHandler = null;
  let activeTimer = null;

  // ========== CELEBRATION ANIMATIONS (CANVAS) & SOUNDBOARD (WEB AUDIO) ==========
  let fxAudioCtx = null;
  function getFxAudioCtx() {
    if (!fxAudioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) fxAudioCtx = new Ctx();
    }
    if (fxAudioCtx && fxAudioCtx.state === 'suspended') {
      fxAudioCtx.resume().catch(() => {});
    }
    return fxAudioCtx;
  }

  function playNoiseBurst(ctx, duration, freq, q, gainLevel, startDelay) {
    const t0 = ctx.currentTime + (startDelay || 0);
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.setValueAtTime(q || 1.2, t0);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.exponentialRampToValueAtTime(gainLevel, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(t0);
    noise.stop(t0 + duration + 0.02);
  }

  function playTone(ctx, freq, endFreq, duration, type, gainLevel, startDelay) {
    const t0 = ctx.currentTime + (startDelay || 0);
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t0);
    gain.gain.exponentialRampToValueAtTime(gainLevel, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  const FX_SOUND_FILES = {
    fireworks: './sfx/fireworks.mp3?v=25',
    confetti: './sfx/confetti.mp3?v=25',
    poppers: './sfx/poppers.mp3?v=25',
    applause: './sfx/applause.mp3?v=25',
    chime: './sfx/chime.mp3?v=25',
  };
  const fxBuffers = {};
  const fxPreloadPromises = {};
  const fxAudioCache = {};
  let activeFxAudio = null;
  let activeFxBufferSource = null;

  function preloadFxSound(kind) {
    const src = FX_SOUND_FILES[kind];
    if (!src || fxBuffers[kind] || fxPreloadPromises[kind]) return fxPreloadPromises[kind];
    fxPreloadPromises[kind] = fetch(src)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((buf) => {
        if (!buf) return null;
        const ctx = getFxAudioCtx();
        if (!ctx) return null;
        return ctx.decodeAudioData(buf.slice(0));
      })
      .then((decoded) => {
        if (decoded) fxBuffers[kind] = decoded;
        return decoded;
      })
      .catch(() => null);
    return fxPreloadPromises[kind];
  }

  function preloadAllFxSounds() {
    Object.keys(FX_SOUND_FILES).forEach((k) => preloadFxSound(k));
  }

  function playFxSynthFallback(kind) {
    const ctx = getFxAudioCtx();
    if (!ctx) return;
    if (kind === 'fireworks') {
      playTone(ctx, 420, 1180, 0.28, 'sine', 0.09, 0);
      playNoiseBurst(ctx, 0.55, 160, 0.7, 0.34, 0.26);
      playTone(ctx, 130, 42, 0.42, 'triangle', 0.28, 0.26);
      playNoiseBurst(ctx, 0.38, 1800, 1.5, 0.14, 0.42);
      playNoiseBurst(ctx, 0.45, 140, 0.7, 0.26, 0.85);
      playNoiseBurst(ctx, 0.35, 2200, 1.8, 0.12, 1.0);
    } else if (kind === 'confetti' || kind === 'applause') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        playTone(ctx, f, f * 1.01, 0.5, 'triangle', 0.12, idx * 0.06);
      });
      for (let i = 0; i < 6; i++) {
        playNoiseBurst(ctx, 0.12, 1400 + Math.random() * 900, 1.1, 0.12, 0.1 + i * 0.09);
      }
    } else if (kind === 'poppers') {
      playTone(ctx, 260, 60, 0.09, 'square', 0.22, 0);
      playNoiseBurst(ctx, 0.24, 1700, 0.9, 0.28, 0.01);
      playTone(ctx, 300, 65, 0.09, 'square', 0.18, 0.24);
      playNoiseBurst(ctx, 0.28, 1950, 0.9, 0.24, 0.25);
      playTone(ctx, 880, 1320, 0.22, 'sine', 0.09, 0.28);
    } else if (kind === 'chime') {
      [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, idx) => {
        playTone(ctx, f, f, 0.55, 'sine', 0.14, idx * 0.09);
      });
    }
  }

  function playFxSound(kind) {
    if (!kind || kind === 'none') return;
    // Instant zero-latency playback from decoded Web Audio RAM buffer
    const buf = fxBuffers[kind];
    if (buf) {
      try {
        const ctx = getFxAudioCtx();
        if (ctx) {
          if (ctx.state === 'suspended') ctx.resume().catch(() => {});
          if (activeFxBufferSource) {
            try { activeFxBufferSource.stop(); } catch {}
          }
          const srcNode = ctx.createBufferSource();
          srcNode.buffer = buf;
          const gainNode = ctx.createGain();
          gainNode.gain.value = 0.85;
          srcNode.connect(gainNode);
          gainNode.connect(ctx.destination);
          activeFxBufferSource = srcNode;
          srcNode.start(0);
          return;
        }
      } catch {}
    }
    const src = FX_SOUND_FILES[kind];
    if (!src) {
      playFxSynthFallback(kind);
      return;
    }
    // Kick off decode for next time while falling back immediately to Audio element
    preloadFxSound(kind);
    try {
      if (!fxAudioCache[kind]) {
        const pre = new Audio(src);
        pre.preload = 'auto';
        fxAudioCache[kind] = pre;
      }
      const audio = fxAudioCache[kind].cloneNode();
      audio.volume = 0.85;
      if (activeFxAudio) {
        try { activeFxAudio.pause(); activeFxAudio.currentTime = 0; } catch {}
      }
      activeFxAudio = audio;
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => playFxSynthFallback(kind));
      }
    } catch {
      playFxSynthFallback(kind);
    }
  }

  // Start preloading SFX immediately so the first click has zero delay
  setTimeout(preloadAllFxSounds, 150);

  let fxCanvas = null;
  let fxParticles = [];
  let fxRaf = null;
  const FX_COLORS = ['#ff5f6d', '#ffc371', '#4facfe', '#43e97b', '#f857a6', '#ffd200', '#a18cd1', '#ffffff'];

  function ensureFxCanvas() {
    if (!fxCanvas || !document.body.contains(fxCanvas)) {
      fxCanvas = document.createElement('canvas');
      fxCanvas.id = 'zekra-fx-canvas';
      fxCanvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:135;';
      document.body.appendChild(fxCanvas);
    }
    fxCanvas.width = window.innerWidth;
    fxCanvas.height = window.innerHeight;
    return fxCanvas;
  }

  function spawnFireworks() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const bursts = 4;
    for (let b = 0; b < bursts; b++) {
      setTimeout(() => {
        const cx = W * (0.2 + Math.random() * 0.6);
        const cy = H * (0.15 + Math.random() * 0.35);
        const color = FX_COLORS[Math.floor(Math.random() * FX_COLORS.length)];
        const count = 42;
        for (let i = 0; i < count; i++) {
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
          const speed = 2.2 + Math.random() * 4.5;
          fxParticles.push({
            kind: 'spark',
            x: cx,
            y: cy,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            gravity: 0.06,
            drag: 0.975,
            alpha: 1,
            decay: 0.013 + Math.random() * 0.01,
            size: 2.6 + Math.random() * 2.4,
            color: i % 3 === 0 ? '#ffffff' : color,
          });
        }
        startFxLoop();
      }, b * 320);
    }
  }

  function spawnConfetti() {
    const W = window.innerWidth;
    for (let i = 0; i < 85; i++) {
      fxParticles.push({
        kind: 'confetti',
        x: Math.random() * W,
        y: -20 - Math.random() * 180,
        vx: (Math.random() - 0.5) * 2.6,
        vy: 2.2 + Math.random() * 3.4,
        gravity: 0.04,
        drag: 0.995,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.22,
        w: 7 + Math.random() * 6,
        h: 4 + Math.random() * 5,
        alpha: 1,
        decay: 0.004 + Math.random() * 0.003,
        color: FX_COLORS[Math.floor(Math.random() * FX_COLORS.length)],
      });
    }
    startFxLoop();
  }

  function spawnPoppers() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const sides = [
      { x: 10, y: H - 20, baseAngle: -Math.PI / 3 },
      { x: W - 10, y: H - 20, baseAngle: (-2 * Math.PI) / 3 },
    ];
    sides.forEach((s) => {
      for (let i = 0; i < 48; i++) {
        const angle = s.baseAngle + (Math.random() - 0.5) * 0.72;
        const speed = 7 + Math.random() * 9.5;
        fxParticles.push({
          kind: 'confetti',
          x: s.x,
          y: s.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          gravity: 0.18,
          drag: 0.975,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.3,
          w: 7 + Math.random() * 6,
          h: 4 + Math.random() * 5,
          alpha: 1,
          decay: 0.006 + Math.random() * 0.005,
          color: FX_COLORS[Math.floor(Math.random() * FX_COLORS.length)],
        });
      }
    });
    startFxLoop();
  }

  function launchCelebrationEffect(type) {
    if (!type || type === 'none') return;
    ensureFxCanvas();
    if (type === 'fireworks' || type === 'all') spawnFireworks();
    if (type === 'confetti' || type === 'all') spawnConfetti();
    if (type === 'poppers' || type === 'all') spawnPoppers();
  }

  function startFxLoop() {
    if (fxRaf) return;
    const canvas = ensureFxCanvas();
    const ctx = canvas.getContext('2d');
    function tick() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const next = [];
      for (let i = 0; i < fxParticles.length; i++) {
        const p = fxParticles[i];
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity;
        p.x += p.vx;
        p.y += p.vy;
        p.alpha -= p.decay;
        if (p.alpha <= 0 || p.y > canvas.height + 60) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;
        if (p.kind === 'spark') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          p.rot += p.vRot;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
        next.push(p);
      }
      fxParticles = next;
      if (fxParticles.length > 0) {
        fxRaf = requestAnimationFrame(tick);
      } else {
        fxRaf = null;
        if (fxCanvas) { fxCanvas.remove(); fxCanvas = null; }
      }
    }
    fxRaf = requestAnimationFrame(tick);
  }

  function sendYtCommand(func, args) {
    const ytFrame = document.getElementById('yt-audio-frame');
    if (ytFrame && ytFrame.contentWindow) {
      try {
        ytFrame.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args: args || [] }), '*');
      } catch {}
    }
  }

  function syncPersistentMusic(musicInfo, paused, volume) {
    let host = document.getElementById('zekra-persistent-music-host');
    if (!musicInfo || musicInfo.type !== 'youtube') {
      if (host) host.remove();
      return;
    }
    if (!host) {
      host = document.createElement('div');
      host.id = 'zekra-persistent-music-host';
      host.style.cssText = 'width:1px;height:1px;opacity:0;pointer-events:none;position:fixed;left:-9999px;top:-9999px;overflow:hidden;';
      document.body.appendChild(host);
    }
    const existing = host.querySelector('#yt-audio-frame');
    if (existing && existing.getAttribute('data-video-id') === (musicInfo.id || musicInfo.embedUrl)) {
      if (paused) sendYtCommand('pauseVideo', []);
      else {
        if (typeof volume === 'number') {
          sendYtCommand('setVolume', [volume]);
          sendYtCommand(volume === 0 ? 'mute' : 'unMute', []);
        }
        sendYtCommand('playVideo', []);
      }
      return;
    }
    const loadUrl = paused
      ? musicInfo.embedUrl.replace('autoplay=1', 'autoplay=0')
      : musicInfo.embedUrl;
    host.innerHTML = `<iframe id="yt-audio-frame" title="audio-only" data-video-id="${esc(musicInfo.id || musicInfo.embedUrl)}" data-embed-url="${esc(musicInfo.embedUrl)}" style="width:1px;height:1px;border:0;" src="${esc(loadUrl)}" allow="autoplay; encrypted-media"></iframe>`;
  }

  function destroyPersistentMusic() {
    const host = document.getElementById('zekra-persistent-music-host');
    if (host) host.remove();
  }

  function cleanup() {
    if (activeKeyHandler) {
      window.removeEventListener('keydown', activeKeyHandler);
      activeKeyHandler = null;
    }
    if (activeTimer) {
      clearInterval(activeTimer);
      activeTimer = null;
    }
    destroyPersistentMusic();
  }

  function navigate(path) {
    cleanup();
    const target = path.startsWith('/') ? path : '/' + path;
    if (window.location.hash !== '#' + target) {
      window.location.hash = '#' + target;
    } else {
      route();
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function parseHash() {
    const raw = (window.location.hash || '#/').slice(1) || '/';
    const [pathPart, queryPart] = raw.split('?');
    return {
      path: pathPart || '/',
      params: new URLSearchParams(queryPart || ''),
    };
  }

  function bindNavLinks(container) {
    container.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        navigate(el.getAttribute('data-nav'));
      });
    });
  }

  // ========== 1. LANDING VIEW ==========
  async function renderLanding() {
    let cfg = getSiteConfig();
    applyTheme(cfg);
    document.title = cfg.siteName + ' — منصة الإهداءات التفاعلية';

    function draw() {
      applyTheme(cfg);
      document.title = cfg.siteName + ' — منصة الإهداءات التفاعلية';
      const gifts = getGifts();
      const visibleCats = (cfg.categories || []).filter((c) => c.visible !== false);
      const visibleFeats = (cfg.features || []).filter((f) => f.visible !== false);

      const sectionHtml = {
      hero: () => `
        <section class="hero">
          <div class="hero-card">
            ${cfg.heroBadge ? `<span class="badge">${esc(cfg.heroBadge)}</span>` : ''}
            <h1>${esc(cfg.heroTitle)}</h1>
            ${cfg.heroSubtitle ? `<p>${esc(cfg.heroSubtitle)}</p>` : ''}
            <div class="hero-cta">
              <a href="#/create" class="btn btn-primary btn-lg" data-nav="/create">${esc(cfg.heroCtaText)}</a>
              <a href="#/rooms" class="btn btn-secondary btn-lg" data-nav="/rooms">${getUiIcon(cfg, 'rooms', '🚪', 20)} تصفح الغرف</a>
            </div>
            <div class="hero-meta">
              <span>✓ البدء خلال ثوانٍ</span>
              <span>✓ يعمل مباشرة دون خادم</span>
              <span>✓ عرض تقديمي + غرف Padlet</span>
            </div>
          </div>
        </section>
      `,
      categories: () => visibleCats.length ? `
        <section>
          <div class="section-title">
            <h2>غرف المناسبات والفئات</h2>
            <p>اضغط على أي فئة لاستعراض غرفها أو إنشاء غرفة جديدة</p>
          </div>
          <div class="category-grid">
            ${visibleCats.map((cat) => `
              <a href="#/rooms?occasion=${encodeURIComponent(cat.occasion)}" class="category-card" data-nav="/rooms?occasion=${encodeURIComponent(cat.occasion)}">
                <div class="category-emoji">${renderIcon(cat.emoji || '🎁', cat.iconUrl, 34)}</div>
                <strong>${esc(cat.title)}</strong>
                ${cat.subtitle ? `<span>${esc(cat.subtitle)}</span>` : ''}
              </a>
            `).join('')}
          </div>
        </section>
      ` : '',
      features: () => visibleFeats.length ? `
        <section>
          <div class="section-title">
            <h2>مزايا المنصة</h2>
            <p>مصممة بأولوية للهاتف واتجاه الكتابة العربي</p>
          </div>
          <div class="grid-3">
            ${visibleFeats.map((f) => `
              <article class="card feature-card">
                <div class="feature-icon">${renderIcon(f.emoji || '✦', f.iconUrl, 28)}</div>
                <h3>${esc(f.title)}</h3>
                <p>${esc(f.description)}</p>
              </article>
            `).join('')}
          </div>
        </section>
      ` : '',
      saved: () => gifts.length ? `
        <section style="margin-bottom:42px;">
          <div class="card">
            <h3 style="margin-top:0;">غرفك وإهداءاتك المحفوظة (${gifts.length})</h3>
            ${gifts.map((g) => `
              <div class="link-box">
                <div>
                  <strong>${esc(g.title || g.recipientName)}</strong>
                  <div style="font-size:0.84rem;color:var(--text-muted);">${esc(g.occasion)} • ${(g.memories || []).filter((m) => m.visibility !== 'deleted').length} بطاقات</div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <a class="btn btn-secondary btn-sm" href="#/gift/${esc(g.slug)}" data-nav="/gift/${esc(g.slug)}">فتح الغرفة</a>
                  <a class="btn btn-primary btn-sm" href="#/manage/${esc(g.adminToken)}" data-nav="/manage/${esc(g.adminToken)}">إدارة</a>
                </div>
              </div>
            `).join('')}
          </div>
        </section>
      ` : '',
    };

    appEl.innerHTML = `
      <div class="wall-bg-${esc(cfg.defaultWallpaper || 'dots')}" style="min-height:100vh;">
        <header class="topbar">
          <div class="container topbar-inner">
            <a href="#/" class="brand" data-nav="/">
              ${brandMark(cfg, 38)}
              <span>${esc(cfg.siteName)}</span>
            </a>
            <div class="topbar-actions">
              <a href="#/rooms" class="btn btn-secondary btn-sm" data-nav="/rooms">${getUiIcon(cfg, 'rooms', '🚪', 18)} الغرف</a>
              ${renderAuthButton()}
              <a href="#/create" class="btn btn-primary btn-sm" data-nav="/create">أنشئ إهداءً</a>
            </div>
          </div>
        </header>
        <main class="container">
          ${(cfg.sections || []).filter((s) => s.visible !== false && sectionHtml[s.id]).map((s) => sectionHtml[s.id]()).join('')}
        </main>
        <footer class="footer container"><div>${esc(cfg.footerText)}</div></footer>
      </div>
    `;
    bindNavLinks(appEl);
    bindAuthButtons(appEl, renderLanding);
    }
    draw();
    sbLoadSiteConfig().then((remoteCfg) => {
      if (remoteCfg) {
        cfg = remoteCfg;
        draw();
      }
    }).catch(() => {});
  }

  // ========== 2. ROOMS VIEW ==========
  async function renderRooms(initialOccasion) {
    const cfg = await sbLoadSiteConfig();
    applyTheme(cfg);
    document.title = cfg.siteName + ' — الغرف والمناسبات';
    const state = { occasion: initialOccasion || '', query: '', rooms: getGifts() };

    sbListRooms().then(async (remoteRooms) => {
      if (Array.isArray(remoteRooms)) {
        const bySlug = new Map();
        for (const r of remoteRooms) bySlug.set(r.slug, r);
        for (const l of getGifts()) {
          if (!bySlug.has(l.slug)) {
            bySlug.set(l.slug, l);
            // Auto-migrate pre-existing local rooms to Supabase silently
            if (l.adminToken && l.status !== 'disabled') {
              sbSaveRoom(l).catch(() => {});
            }
          } else if (l.adminToken) {
            bySlug.get(l.slug).adminToken = l.adminToken;
          }
        }
        state.rooms = Array.from(bySlug.values());
        render();
      }
    }).catch(() => {});

    function render() {
      const cats = (cfg.categories || []).filter((c) => c.visible !== false);
      const rooms = state.rooms
        .filter((g) => g.status === 'published')
        .filter((g) => !state.occasion || g.occasion === state.occasion)
        .filter((g) => {
          const q = state.query.trim().toLowerCase();
          if (!q) return true;
          const senders = (g.memories || []).filter((m) => m.visibility === 'visible' && m.showSender && m.senderName).map((m) => m.senderName);
          return [g.title, g.recipientName, g.occasion, ...senders].join(' ').toLowerCase().includes(q);
        });

      appEl.innerHTML = `
        <div class="wall-bg-${esc(cfg.defaultWallpaper || 'dots')}" style="min-height:100vh;">
          <header class="topbar">
            <div class="container topbar-inner">
              <a href="#/" class="brand" data-nav="/">${brandMark(cfg, 38)}<span>${esc(cfg.siteName)}</span></a>
              <div class="topbar-actions">
                <a href="#/" class="btn btn-secondary btn-sm" data-nav="/">الرئيسية</a>
                ${renderAuthButton()}
                <a href="#/create" class="btn btn-primary btn-sm" data-nav="/create">+ إنشاء غرفة إهداء</a>
              </div>
            </div>
          </header>
          <main class="container" style="padding:26px 18px 60px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap;margin-bottom:18px;">
              <div>
                <span class="badge">غرف المناسبات</span>
                <h1 style="margin:8px 0 4px;">جميع الغرف والرسائل في مكان واحد</h1>
                <p style="margin:0;color:var(--text-muted);">شاهد من أرسل الرسائل وافتح أي غرفة مباشرة.</p>
              </div>
              <div style="min-width:240px;flex:0 1 320px;">
                <input id="rooms-search" class="input" type="search" value="${esc(state.query)}" placeholder="ابحث باسم الغرفة أو المرسل..." />
              </div>
            </div>

            <nav class="tabs">
              <button type="button" class="tab-btn ${!state.occasion ? 'active' : ''}" data-occ="">الكل</button>
              ${cats.map((cat) => `
                <button type="button" class="tab-btn ${state.occasion === cat.occasion ? 'active' : ''}" data-occ="${esc(cat.occasion)}">${esc(cat.emoji)} ${esc(cat.title)}</button>
              `).join('')}
            </nav>

            ${!rooms.length ? `
              <div class="card" style="text-align:center;padding:44px 20px;">
                <div style="font-size:2.6rem;margin-bottom:8px;">🚪</div>
                <h3 style="margin:0 0 6px;">لا توجد غرف مطابقة حاليًا</h3>
                <p style="margin:0 0 18px;color:var(--text-muted);">أنشئ أول غرفة مناسبة وابدأ إضافة الرسائل والصور!</p>
                <a href="#/create" class="btn btn-primary" data-nav="/create${state.occasion ? '?occasion=' + encodeURIComponent(state.occasion) : ''}">+ إنشاء غرفة جديدة</a>
              </div>
            ` : `
              <div class="rooms-grid">
                ${rooms.map((g) => {
                  const vis = (g.memories || []).filter((m) => m.visibility === 'visible');
                  const senders = Array.from(new Set(vis.filter((m) => m.showSender && m.senderName).map((m) => m.senderName)));
                  const anonCount = vis.filter((m) => !(m.showSender && m.senderName)).length;
                  const wallClass = 'wall-bg-' + (g.theme?.wallpaper || 'dots');
                  const wallStyle = g.theme?.wallpaper === 'custom' && g.theme?.wallpaperUrl ? `background-image:url('${esc(g.theme.wallpaperUrl)}');` : '';
                  const preview = vis.slice(-2).reverse();
                  return `
                    <article class="room-card">
                      <div class="room-cover ${wallClass}" style="${wallStyle}">
                        <span class="badge" style="background:rgba(255,255,255,0.92);color:#2a211d;">${esc(g.occasion)}</span>
                        <span class="badge" style="background:rgba(255,255,255,0.92);color:#2a211d;">${vis.length} رسائل</span>
                      </div>
                      <div class="room-body">
                        <div>
                          <h3 class="room-title">${esc(g.title)}</h3>
                          <div style="font-size:0.84rem;color:var(--text-muted);">إلى: <strong>${esc(g.recipientName)}</strong></div>
                        </div>
                        <div class="room-senders">
                          ${senders.slice(0, 5).map((n) => `<span class="sender-pill"><span class="sender-dot" style="background:${esc(g.theme?.accentColor || 'var(--accent)')}">${esc(getInitial(n))}</span>${esc(n)}</span>`).join('')}
                          ${anonCount ? `<span class="badge badge-neutral">+${anonCount} مجهول</span>` : ''}
                          ${!senders.length && !anonCount ? `<span style="font-size:0.82rem;color:var(--text-muted);">لا توجد رسائل بعد</span>` : ''}
                        </div>
                        ${preview.length ? `
                          <div class="room-msg-list">
                            ${preview.map((m) => `<div class="room-msg-snippet"><strong>${esc(m.showSender && m.senderName ? m.senderName : 'مشارك مجهول')}:</strong> ${esc(m.title || m.text || 'وسائط')}</div>`).join('')}
                          </div>
                        ` : ''}
                        <div class="room-actions">
                          <a href="#/gift/${esc(g.slug)}" class="btn btn-primary btn-sm" style="flex:1;" data-nav="/gift/${esc(g.slug)}">فتح الغرفة</a>
                          <a href="#/gift/${esc(g.slug)}?present=1" class="btn btn-secondary btn-sm" data-nav="/gift/${esc(g.slug)}?present=1">▶ عرض</a>
                        </div>
                      </div>
                    </article>
                  `;
                }).join('')}
              </div>
            `}
          </main>
        </div>
      `;
      bindNavLinks(appEl);
      bindAuthButtons(appEl, render);
      appEl.querySelectorAll('[data-occ]').forEach((b) => {
        b.addEventListener('click', () => { state.occasion = b.getAttribute('data-occ'); render(); });
      });
      appEl.querySelector('#rooms-search')?.addEventListener('input', (e) => {
        state.query = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const next = document.getElementById('rooms-search');
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
    }
    render();
  }

  // ========== 3. CREATOR / MANAGER VIEW ==========
  function createEmptyGift(initialOccasion) {
    const occasion = initialOccasion || 'عيد ميلاد';
    const preset = OCCASION_PRESETS[occasion] || OCCASION_PRESETS['عيد ميلاد'];
    return {
      id: 'gift_' + makeToken(6),
      slug: 'g-' + makeToken(5),
      adminToken: makeToken(14),
      contribToken: makeToken(10),
      status: 'published',
      recipientName: '',
      occasion,
      title: '',
      heroPhotoUrl: '',
      introMessage: '',
      closingMessage: '',
      theme: {
        template: preset.template,
        accentColor: preset.accentColor,
        fontFamily: 'Cairo',
        layout: 'wall',
        wallpaper: preset.wallpaper,
        wallpaperUrl: '',
      },
      privacy: {
        allowAnonymousContributions: true,
        defaultShowSender: true,
        contributorEnabled: true,
        allowWallQuickPost: true,
      },
      music: { enabled: false, url: '', title: '' },
      effects: {
        onEnterAnimation: 'none',
        welcomeSound: 'none',
        welcomeSoundUrl: '',
        showEffectsButton: true,
      },
      sectionsOrder: ['branches', 'memories', 'secret', 'closing'],
      branches: {
        enabled: true,
        prompt: 'من أين تحب أن تبدأ رحلة الإهداء؟',
        options: [
          { id: 'branch_1', label: 'اكتشف المفاجأة الآن', subtitle: 'رسالة دافئة قبل استعراض الذكريات', contentTitle: 'أجمل مفاجأة!', contentText: 'هذا الإهداء جُمع بحب في مكان واحد.', mediaType: '', mediaUrl: '' },
          { id: 'branch_2', label: 'استرجع ذكرى أولًا', subtitle: 'نبدأ بالذكريات خطوة بخطوة', contentTitle: 'رحلة بين الذكريات', contentText: 'كل صورة وكلمة هنا تحكي لحظة خاصة لا نريد أن ننساها.', mediaType: '', mediaUrl: '' },
        ],
      },
      secretMessage: { enabled: false, question: '', hint: '', answer: '', message: '', allowSkip: true },
      memories: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  async function renderCreator(adminToken, initialOccasion) {
    const cfg = await sbLoadSiteConfig();
    document.title = cfg.siteName + ' — إدارة الإهداء';
    let gifts = getGifts();
    let existing = adminToken ? gifts.find((g) => g.adminToken === adminToken) : null;
    if (adminToken && !existing) {
      try {
        const remote = await sbGetRoomByAdmin(adminToken);
        if (remote) {
          existing = remote;
          gifts.unshift(remote);
          saveGifts(gifts);
        }
      } catch {}
    }
    if (adminToken && !existing) {
      appEl.innerHTML = `<main class="container container-narrow" style="padding:60px 18px;text-align:center;"><div class="card"><h2>رابط الإدارة غير موجود</h2><a href="#/create" class="btn btn-primary" data-nav="/create">إنشاء إهداء جديد</a></div></main>`;
      bindNavLinks(appEl);
      return;
    }

    const state = {
      gift: existing ? JSON.parse(JSON.stringify(existing)) : createEmptyGift(initialOccasion),
      activeTab: 'basic',
      isSaved: Boolean(existing),
    };

    async function save() {
      const g = state.gift;
      if (!g.recipientName.trim()) {
        showToast('يرجى كتابة اسم المستلم أولًا.', 'error');
        state.activeTab = 'basic';
        render();
        return;
      }
      if (!g.title.trim()) g.title = 'إهداء خاص إلى ' + g.recipientName;
      g.updatedAt = new Date().toISOString();
      const all = getGifts();
      const idx = all.findIndex((x) => x.adminToken === g.adminToken);
      if (idx >= 0) all[idx] = g;
      else all.unshift(g);
      saveGifts(all);
      state.isSaved = true;
      try {
        await sbSaveRoom(g);
        showToast('تم الحفظ في السحابة بنجاح! رابط المشاركة القصير جاهز الآن.', 'success');
      } catch (err) {
        console.warn('Supabase save failed:', err);
        showToast('تم الحفظ محليًا فقط (تعذر الاتصال بقاعدة البيانات).', 'error');
      }
      if (!adminToken) navigate('/manage/' + g.adminToken);
      else render();
    }

    function renderTab() {
      const g = state.gift;
      if (state.activeTab === 'basic') {
        return `
          <div class="card">
            <h3 style="margin-top:0;">المعلومات الأساسية</h3>
            <div class="grid-2">
              <div class="field"><label>اسم المستلم *</label><input class="input" value="${esc(g.recipientName)}" data-bind="recipientName" placeholder="مثال: خالد" /></div>
              <div class="field"><label>المناسبة</label>
                <select class="select" data-bind="occasion">
                  ${['عيد ميلاد', 'ذكرى سنوية', 'حدث معين', 'احتفال بمناسبة', 'تخرج', 'شكر وتقدير'].map((o) => `<option value="${o}" ${g.occasion === o ? 'selected' : ''}>${o}</option>`).join('')}
                </select>
              </div>
            </div>
            <div class="field"><label>عنوان الإهداء</label><input class="input" value="${esc(g.title)}" data-bind="title" placeholder="مثال: أجمل لحظاتنا معًا" /></div>
            <div class="field">
              <label>📷 صورة داخل الهدية (من غير صورة الغلاف/الخلفية — اختيارية)</label>
              <div class="upload-zone" style="margin-top:4px;">
                <input type="file" accept="image/*" id="hero-photo-upload" />
                <div style="font-size:0.82rem;color:var(--text-muted);margin-top:6px;">
                  ${g.heroPhotoUrl ? '✓ تم إرفاق صورة للهدية' : 'ارفع صورة تظهر داخل بطاقة الهدية نفسها أو الصق رابطًا بالأسفل'}
                </div>
                ${g.heroPhotoUrl ? `
                  <div style="margin-top:10px;display:flex;flex-direction:column;align-items:center;gap:6px;">
                    <img src="${esc(g.heroPhotoUrl)}" alt="معاينة صورة الهدية" style="max-height:190px;max-width:100%;object-fit:cover;border-radius:14px;border:1px solid var(--border);" />
                    <button type="button" class="btn btn-ghost btn-sm" id="hero-photo-clear">إزالة الصورة</button>
                  </div>
                ` : ''}
                <input class="input" style="margin-top:8px;" dir="ltr" placeholder="أو رابط صورة مباشر https://..." value="${esc(g.heroPhotoUrl && !g.heroPhotoUrl.startsWith('data:') ? g.heroPhotoUrl : '')}" id="hero-photo-url" />
              </div>
            </div>
            <div class="field"><label>رسالة البداية</label><textarea class="textarea" data-bind="introMessage">${esc(g.introMessage)}</textarea></div>
            <div class="field"><label>رسالة الخاتمة</label><textarea class="textarea" data-bind="closingMessage">${esc(g.closingMessage)}</textarea></div>
          </div>
          <div class="card" style="margin-top:16px;">
            <h3 style="margin-top:0;">التصميم والخلفية وطريقة العرض</h3>
            <div class="field"><label>المظهر</label>
              <div class="choice-grid">
                ${[{ id: 'warm', name: 'دافئ' }, { id: 'starlight', name: 'ليلة نجوم' }, { id: 'rose', name: 'وردي' }].map((t) => `<button type="button" class="choice-card ${g.theme.template === t.id ? 'selected' : ''}" data-tpl="${t.id}"><strong>${t.name}</strong></button>`).join('')}
              </div>
            </div>
            <div class="field"><label>اللون المميز</label>
              <div class="swatch-row">
                ${COLOR_SWATCHES.map((c) => `<button type="button" class="swatch ${g.theme.accentColor === c ? 'selected' : ''}" style="background:${c}" data-acc="${c}"></button>`).join('')}
              </div>
            </div>
            <div class="field"><label>طريقة عرض الإهداء</label>
              <div class="choice-grid">
                ${[{ id: 'wall', name: 'حائط ذكريات' }, { id: 'presentation', name: 'عرض تقديمي (شرائح)' }, { id: 'timeline', name: 'خط زمني' }, { id: 'gallery', name: 'معرض صور' }, { id: 'cards', name: 'بطاقات' }].map((l) => `<button type="button" class="choice-card ${g.theme.layout === l.id ? 'selected' : ''}" data-lay="${l.id}"><strong>${l.name}</strong></button>`).join('')}
              </div>
            </div>
            <div class="field"><label>خلفية الحائط (يتحكم بها منشئ الاحتفال فقط)</label>
              <div class="wallpaper-grid">
                ${WALLPAPERS.map((w) => `<button type="button" class="wallpaper-option ${g.theme.wallpaper === w.id ? 'selected' : ''}" data-wp="${w.id}"><span class="wallpaper-thumb wall-bg-${w.id}"></span><span class="wallpaper-label">${w.label}</span></button>`).join('')}
                <button type="button" class="wallpaper-option ${g.theme.wallpaper === 'custom' ? 'selected' : ''}" data-wp="custom">
                  <span class="wallpaper-thumb" style="display:grid;place-items:center;background:${g.theme.wallpaperUrl ? `url('${esc(g.theme.wallpaperUrl)}') center/cover` : 'var(--bg-soft)'};font-size:1.2rem;">${g.theme.wallpaperUrl ? '' : '🖼️'}</span>
                  <span class="wallpaper-label">صورة خاصة</span>
                </button>
              </div>
              ${g.theme.wallpaper === 'custom' ? `
                <div class="upload-zone" style="margin-top:10px;">
                  <input type="file" accept="image/*" id="wp-upload" />
                  <input class="input" style="margin-top:8px;" dir="ltr" placeholder="أو رابط صورة https://..." value="${esc(g.theme.wallpaperUrl || '')}" id="wp-url" />
                  ${g.theme.wallpaperUrl ? `<button type="button" class="btn btn-ghost btn-sm" id="wp-clear" style="margin-top:6px;">إزالة الصورة</button>` : ''}
                </div>
              ` : ''}
            </div>
          </div>
        `;
      }
      if (state.activeTab === 'memories') {
        return `
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
              <h3 style="margin:0;">الذكريات والرسائل (${g.memories.length})</h3>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn btn-primary btn-sm" data-add-mem="photo">+ صورة</button>
                <button type="button" class="btn btn-secondary btn-sm" data-add-mem="text">+ رسالة</button>
                <button type="button" class="btn btn-secondary btn-sm" data-add-mem="video">+ فيديو</button>
              </div>
            </div>
            ${!g.memories.length ? `<div class="alert alert-info">لا توجد ذكريات بعد. أضف صورة أو رسالة أو فيديو!</div>` : g.memories.map((m, i) => `
              <div class="memory-row ${m.visibility === 'hidden' ? 'hidden-item' : ''}">
                <div class="memory-row-head">
                  <span class="badge">${m.type === 'photo' ? 'صورة' : m.type === 'video' ? 'فيديو' : 'رسالة'}</span>
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="btn btn-secondary btn-sm" data-vis-mem="${i}">${m.visibility === 'hidden' ? 'إظهار' : 'إخفاء'}</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-mem="${i}">حذف</button>
                  </div>
                </div>
                <div class="grid-2">
                  <div class="field"><label>العنوان</label><input class="input" value="${esc(m.title)}" data-mf="${i}:title" /></div>
                  <div class="field"><label>التاريخ</label><input class="input" type="date" value="${esc(m.date)}" data-mf="${i}:date" /></div>
                </div>
                <div class="field"><label>النص</label><textarea class="textarea" data-mf="${i}:text">${esc(m.text)}</textarea></div>
                ${(m.type === 'photo' || m.type === 'video') ? `
                  <div class="field">
                    <label>${m.type === 'photo' ? 'رفع صورة أو رابط' : 'رفع فيديو أو رابط'}</label>
                    <input type="file" accept="${m.type === 'photo' ? 'image/*' : 'video/*'}" data-mu="${i}" />
                    <input class="input" style="margin-top:8px;" dir="ltr" placeholder="https://..." value="${esc(m.mediaUrl || '')}" data-mf="${i}:mediaUrl" />
                    ${m.mediaUrl && m.type === 'photo' ? `
                      <div style="margin-top:8px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                        <img src="${esc(m.mediaUrl)}" alt="" style="max-height:140px;max-width:100%;object-fit:cover;border-radius:12px;border:1px solid var(--border);" />
                        <button type="button" class="btn btn-ghost btn-sm" data-clear-mem-media="${i}">إزالة الصورة</button>
                      </div>
                    ` : ''}
                  </div>
                ` : ''}
                <div class="grid-2" style="align-items:end;">
                  <div class="field" style="margin-bottom:0;"><label>اسم المرسل</label><input class="input" value="${esc(m.senderName || '')}" data-mf="${i}:senderName" /></div>
                  <div class="switch-row" style="margin-bottom:0;"><label>إظهار الاسم</label><input type="checkbox" ${m.showSender ? 'checked' : ''} data-mc="${i}:showSender" /></div>
                </div>
              </div>
            `).join('')}
          </div>
        `;
      }
      if (state.activeTab === 'presentation') {
        return `
          <div class="card">
            <h3 style="margin-top:0;">خيارات العرض التقديمي (الشرائح)</h3>
            <div class="switch-row">
              <label for="f-pdef">فتح الإهداء مباشرة كعرض تقديمي (شرائح)</label>
              <input id="f-pdef" type="checkbox" ${g.theme.layout === 'presentation' ? 'checked' : ''} />
            </div>
            <div class="alert alert-info">عدد الشرائح الحالي: <strong>${g.memories.length + 2} شريحة</strong> (البداية + الذكريات + الخاتمة).</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" id="goto-mem">+ إضافة شرائح</button>
              ${state.isSaved ? `<a href="#/gift/${esc(g.slug)}?present=1" class="btn btn-secondary btn-sm" data-nav="/gift/${esc(g.slug)}?present=1">▶ معاينة العرض التقديمي</a>` : ''}
            </div>
          </div>
        `;
      }
      if (state.activeTab === 'effects') {
        if (!g.effects) g.effects = { onEnterAnimation: 'none', welcomeSound: 'none', welcomeSoundUrl: '', showEffectsButton: true };
        const fx = g.effects;
        return `
          <div class="card">
            <h3 style="margin-top:0;">🎉 المؤثرات والأنيميشن والأصوات عند الدخول</h3>
            <p style="color:var(--text-muted);font-size:0.9rem;margin-top:0;">اختر أنيميشن وصوت ترحيبي يشتغل فور ضغط المستلم على زر فتح الغرفة، مع لوحة مؤثرات وساوند بورد للزوار.</p>

            <div class="field">
              <label>أنيميشن الدخول التلقائي</label>
              <div class="choice-grid">
                ${[
                  { id: 'none', label: 'بدون' },
                  { id: 'fireworks', label: '🎆 ألعاب نارية' },
                  { id: 'confetti', label: '🎊 زينة متساقطة' },
                  { id: 'poppers', label: '🎉 مفرقعات زينة' },
                  { id: 'all', label: '✨ الكل معًا' },
                ].map((opt) => `<button type="button" class="choice-card ${(fx.onEnterAnimation || 'none') === opt.id ? 'selected' : ''}" data-fx-anim="${opt.id}"><strong>${opt.label}</strong></button>`).join('')}
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="fx-test-anim" style="margin-top:10px;">▶ تجربة الأنيميشن الآن</button>
            </div>

            <hr style="border:none;border-top:1px solid var(--border);margin:18px 0;" />

            <div class="field">
              <label>الصوت الترحيبي عند دخول الغرفة</label>
              <div class="choice-grid">
                ${[
                  { id: 'none', label: 'بدون' },
                  { id: 'fireworks', label: '🎆 صوت ألعاب نارية' },
                  { id: 'confetti', label: '🎊 هتاف عيد ميلاد وزينة' },
                  { id: 'poppers', label: '🎉 مفرقعة وبوق حفلة' },
                  { id: 'applause', label: '👏 تصفيق وهتاف' },
                  { id: 'chime', label: '🔔 جرس ترحيب كريستالي' },
                  { id: 'custom', label: '🎧 صوت مخصص' },
                ].map((opt) => `<button type="button" class="choice-card ${(fx.welcomeSound || 'none') === opt.id ? 'selected' : ''}" data-fx-snd="${opt.id}"><strong>${opt.label}</strong></button>`).join('')}
              </div>
              <button type="button" class="btn btn-secondary btn-sm" id="fx-test-snd" style="margin-top:10px;">🔊 تجربة الصوت الآن</button>
              ${fx.welcomeSound === 'custom' ? `
                <div class="upload-zone" style="margin-top:10px;">
                  <input type="file" accept="audio/*" id="fx-snd-upload" />
                  <input class="input" style="margin-top:8px;" dir="ltr" placeholder="أو رابط صوت مباشر MP3 / WAV / OGG" id="fx-snd-url" value="${esc(fx.welcomeSoundUrl && !fx.welcomeSoundUrl.startsWith('data:') ? fx.welcomeSoundUrl : '')}" />
                  ${fx.welcomeSoundUrl ? `<div style="margin-top:6px;font-size:0.84rem;color:var(--success);">✓ تم إرفاق الصوت الترحيبي <button type="button" class="btn btn-ghost btn-sm" id="fx-snd-clear">إزالة</button></div>` : ''}
                </div>
              ` : ''}
            </div>

            <div class="switch-row" style="margin-top:14px;">
              <label for="fx-show-btn">إظهار زر المؤثرات والساوند بورد (🎉) للزوار داخل الغرفة</label>
              <input id="fx-show-btn" type="checkbox" ${fx.showEffectsButton !== false ? 'checked' : ''} />
            </div>
          </div>
        `;
      }
      if (state.activeTab === 'music') {
        const srcInfo = parseMusicSource(g.music.url);
        return `
          <div class="card">
            <h3 style="margin-top:0;">موسيقى الخلفية</h3>
            <p style="color:var(--text-muted);font-size:0.9rem;margin-top:0;">يمكنك وضع رابط <strong>YouTube</strong> أو <strong>Spotify</strong> أو رابط صوت مباشر (<strong>MP3 / WAV / OGG</strong>). لا يبدأ الصوت إلا بعد ضغط المستلم على زر فتح الهدية.</p>
            <div class="switch-row"><label>تفعيل موسيقى الخلفية</label><input type="checkbox" ${g.music.enabled ? 'checked' : ''} id="m-en" /></div>
            <div class="field"><label>عنوان المقطع (اختياري)</label><input class="input" id="m-title" value="${esc(g.music.title || '')}" placeholder="مثال: أغنية عيد الميلاد" /></div>
            <div class="field">
              <label>رابط YouTube أو Spotify أو MP3</label>
              <input class="input" dir="ltr" id="m-url" value="${esc(g.music.url || '')}" placeholder="https://youtu.be/... أو https://open.spotify.com/track/..." />
              <div style="margin-top:8px;">
                ${srcInfo.type === 'youtube' ? '<span class="badge badge-success">✓ تم التعرف على رابط YouTube — سيُشغّل في الخلفية</span>'
                  : srcInfo.type === 'spotify' ? '<span class="badge badge-success">✓ تم التعرف على رابط Spotify — سيظهر مشغّل Spotify</span>'
                  : srcInfo.type === 'audio' ? '<span class="badge badge-success">✓ تم التعرف على ملف صوت مباشر</span>'
                  : srcInfo.type === 'link' ? '<span class="badge badge-warning">رابط خارجي — سيظهر زر فتح خارجي</span>'
                  : ''}
              </div>
            </div>
          </div>
        `;
      }
      if (state.activeTab === 'branches') {
        return `
          <div class="card">
            <h3 style="margin-top:0;">المسارات التفاعلية</h3>
            <div class="switch-row"><label>تفعيل المسارات</label><input type="checkbox" ${g.branches.enabled ? 'checked' : ''} id="b-en" /></div>
            <div class="field"><label>سؤال الاختيار</label><input class="input" id="b-prompt" value="${esc(g.branches.prompt)}" /></div>
            ${g.branches.options.map((o, idx) => `
              <div class="card-soft" style="margin-bottom:12px;">
                <h4 style="margin:0 0 8px;">المسار ${idx + 1}</h4>
                <div class="grid-2">
                  <div class="field"><label>نص الزر</label><input class="input" value="${esc(o.label)}" data-bo="${idx}:label" /></div>
                  <div class="field"><label>وصف قصير</label><input class="input" value="${esc(o.subtitle)}" data-bo="${idx}:subtitle" /></div>
                </div>
                <div class="field"><label>العنوان بعد الاختيار</label><input class="input" value="${esc(o.contentTitle)}" data-bo="${idx}:contentTitle" /></div>
                <div class="field"><label>النص</label><textarea class="textarea" data-bo="${idx}:contentText">${esc(o.contentText)}</textarea></div>
                <div class="field" style="margin-bottom:0;">
                  <label>صورة أو فيديو لهذا المسار (اختياري)</label>
                  <div class="choice-grid" style="margin-bottom:8px;">
                    <button type="button" class="choice-card ${!o.mediaType ? 'selected' : ''}" data-bmt="${idx}:">بدون</button>
                    <button type="button" class="choice-card ${o.mediaType === 'photo' ? 'selected' : ''}" data-bmt="${idx}:photo">📷 صورة</button>
                    <button type="button" class="choice-card ${o.mediaType === 'video' ? 'selected' : ''}" data-bmt="${idx}:video">🎬 فيديو</button>
                  </div>
                  ${o.mediaType ? `
                    <input type="file" accept="${o.mediaType === 'photo' ? 'image/*' : 'video/*'}" data-bu="${idx}" />
                    <input class="input" style="margin-top:8px;" dir="ltr" placeholder="https://..." value="${esc(o.mediaUrl || '')}" data-bo="${idx}:mediaUrl" />
                  ` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        `;
      }
      if (state.activeTab === 'secret') {
        const s = g.secretMessage;
        return `
          <div class="card">
            <h3 style="margin-top:0;">الرسالة السرية بسؤال</h3>
            <div class="switch-row"><label>تفعيل الرسالة السرية</label><input type="checkbox" ${s.enabled ? 'checked' : ''} id="sec-en" /></div>
            <div class="field"><label>السؤال</label><input class="input" id="sec-q" value="${esc(s.question)}" /></div>
            <div class="grid-2">
              <div class="field"><label>الإجابة الصحيحة</label><input class="input" id="sec-a" value="${esc(s.answer || '')}" /></div>
              <div class="field"><label>تلميح اختياري</label><input class="input" id="sec-h" value="${esc(s.hint)}" /></div>
            </div>
            <div class="field"><label>نص الرسالة السرية</label><textarea class="textarea" id="sec-m">${esc(s.message)}</textarea></div>
          </div>
        `;
      }
      // Share tab
      if (!state.isSaved) {
        return `<div class="card" style="text-align:center;"><h3>احفظ الإهداء للحصول على الروابط</h3><button type="button" class="btn btn-primary btn-lg" id="save-now-btn">نشر الإهداء الآن</button></div>`;
      }
      const rUrl = baseHashUrl('/gift/' + g.slug);
      const cUrl = baseHashUrl('/contribute/' + g.contribToken);
      const mUrl = baseHashUrl('/manage/' + g.adminToken);
      return `
        <div class="card">
          <h3 style="margin-top:0;">روابط الإهداء القصيرة (تعمل على أي جهاز فورًا!)</h3>
          <div class="alert alert-success" style="margin-bottom:12px;">
            تم حفظ الغرفة في السحابة (Supabase)! أي شخص يفتح الرابط القصير أدناه على أي هاتف أو كمبيوتر سيشاهد الغرفة وجميع الرسائل فورًا.
          </div>
          <div class="field"><label>رابط المستلم / الغرفة (قصير ومباشر)</label><div class="link-box"><span class="link-url">${esc(rUrl)}</span><button type="button" class="btn btn-primary btn-sm" data-copy="${esc(rUrl)}">نسخ الرابط</button><a class="btn btn-secondary btn-sm" href="#/gift/${esc(g.slug)}" data-nav="/gift/${esc(g.slug)}">فتح</a></div></div>
          <div class="field"><label>رابط الإدارة الخاص (سري — احتفظ به لتعديل الغرفة)</label><div class="link-box"><span class="link-url">${esc(mUrl)}</span><button type="button" class="btn btn-secondary btn-sm" data-copy="${esc(mUrl)}">نسخ</button></div></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;">
            <button type="button" class="btn btn-secondary btn-sm" id="export-gift-btn">⬇ تصدير ملف الغرفة (JSON)</button>
            <button type="button" class="btn btn-danger btn-sm" id="del-gift-btn">حذف الإهداء نهائيًا</button>
          </div>
        </div>
      `;
    }

    function render() {
      applyTheme(state.gift.theme);
      const tabs = [
        { id: 'basic', label: 'الأساسية والتصميم' },
        { id: 'memories', label: `الذكريات (${state.gift.memories.length})` },
        { id: 'presentation', label: '▶ العرض التقديمي' },
        { id: 'effects', label: '🎉 المؤثرات والأصوات' },
        { id: 'music', label: 'الموسيقى' },
        { id: 'branches', label: 'المسارات' },
        { id: 'secret', label: 'الرسالة السرية' },
        { id: 'share', label: state.isSaved ? 'المشاركة والإدارة' : 'النشر والروابط' },
      ];
      appEl.innerHTML = `
        <header class="topbar">
          <div class="container topbar-inner">
            <a href="#/" class="brand" data-nav="/">${brandMark(cfg, 38)}<span>${esc(cfg.siteName)}</span></a>
            <div class="topbar-actions">
              <a href="#/rooms" class="btn btn-secondary btn-sm" data-nav="/rooms">${getUiIcon(cfg, 'rooms', '🚪', 18)} الغرف</a>
              <button type="button" class="btn btn-primary btn-sm" id="save-top-btn">${state.isSaved ? 'حفظ التعديلات' : 'نشر الإهداء'}</button>
            </div>
          </div>
        </header>
        <main class="container container-narrow" style="padding:22px 18px 60px;">
          <h2 style="margin:0 0 4px;">${state.isSaved ? `إدارة إهداء «${esc(state.gift.recipientName)}»` : 'إنشاء إهداء تفاعلي جديد'}</h2>
          <p style="margin:0 0 14px;color:var(--text-muted);font-size:0.92rem;">تُحفظ البيانات محليًا داخل متصفحك (نسخة HTML مستقلة).</p>
          <nav class="tabs">${tabs.map((t) => `<button type="button" class="tab-btn ${state.activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`).join('')}</nav>
          ${renderTab()}
        </main>
      `;
      bindNavLinks(appEl);
      appEl.querySelector('#save-top-btn')?.addEventListener('click', save);
      appEl.querySelector('#save-now-btn')?.addEventListener('click', save);
      appEl.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { state.activeTab = b.getAttribute('data-tab'); render(); }));
      appEl.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyText(b.getAttribute('data-copy'))));
      appEl.querySelectorAll('[data-bind]').forEach((el) => {
        el.addEventListener('input', () => { state.gift[el.getAttribute('data-bind')] = el.value; });
        el.addEventListener('change', () => { state.gift[el.getAttribute('data-bind')] = el.value; });
      });
      appEl.querySelectorAll('[data-tpl]').forEach((b) => b.addEventListener('click', () => { state.gift.theme.template = b.getAttribute('data-tpl'); render(); }));
      appEl.querySelectorAll('[data-acc]').forEach((b) => b.addEventListener('click', () => { state.gift.theme.accentColor = b.getAttribute('data-acc'); render(); }));
      appEl.querySelectorAll('[data-lay]').forEach((b) => b.addEventListener('click', () => { state.gift.theme.layout = b.getAttribute('data-lay'); render(); }));
      appEl.querySelectorAll('[data-wp]').forEach((b) => b.addEventListener('click', () => { state.gift.theme.wallpaper = b.getAttribute('data-wp'); render(); }));
      appEl.querySelector('#hero-photo-url')?.addEventListener('input', (e) => { state.gift.heroPhotoUrl = e.target.value.trim(); });
      appEl.querySelector('#hero-photo-clear')?.addEventListener('click', () => { state.gift.heroPhotoUrl = ''; render(); });
      appEl.querySelector('#hero-photo-upload')?.addEventListener('change', async (e) => {
        try {
          state.gift.heroPhotoUrl = await readFileAsDataUrl(e.target.files[0]);
          showToast('تمت إضافة صورة داخل الهدية!', 'success');
          render();
        } catch (err) { showToast(err.message, 'error'); }
      });
      appEl.querySelectorAll('[data-clear-mem-media]').forEach((b) => b.addEventListener('click', () => {
        state.gift.memories[Number(b.getAttribute('data-clear-mem-media'))].mediaUrl = '';
        render();
      }));
      appEl.querySelector('#wp-url')?.addEventListener('input', (e) => { state.gift.theme.wallpaperUrl = e.target.value; });
      appEl.querySelector('#wp-clear')?.addEventListener('click', () => { state.gift.theme.wallpaperUrl = ''; state.gift.theme.wallpaper = 'dots'; render(); });
      appEl.querySelector('#wp-upload')?.addEventListener('change', async (e) => {
        try {
          state.gift.theme.wallpaperUrl = await readFileAsDataUrl(e.target.files[0]);
          state.gift.theme.wallpaper = 'custom';
          showToast('تم تحميل صورة الخلفية.', 'success');
          render();
        } catch (err) { showToast(err.message, 'error'); }
      });

      appEl.querySelectorAll('[data-add-mem]').forEach((b) => b.addEventListener('click', () => {
        state.gift.memories.push({ id: 'mem_' + makeToken(5), type: b.getAttribute('data-add-mem'), title: '', text: '', date: '', mediaUrl: '', senderName: '', showSender: true, cardColor: 'butter', visibility: 'visible' });
        render();
      }));
      appEl.querySelectorAll('[data-del-mem]').forEach((b) => b.addEventListener('click', () => { state.gift.memories.splice(Number(b.getAttribute('data-del-mem')), 1); render(); }));
      appEl.querySelectorAll('[data-vis-mem]').forEach((b) => b.addEventListener('click', () => {
        const m = state.gift.memories[Number(b.getAttribute('data-vis-mem'))];
        m.visibility = m.visibility === 'hidden' ? 'visible' : 'hidden';
        render();
      }));
      appEl.querySelectorAll('[data-mf]').forEach((el) => el.addEventListener('input', () => {
        const [i, f] = el.getAttribute('data-mf').split(':');
        state.gift.memories[Number(i)][f] = el.value;
      }));
      appEl.querySelectorAll('[data-mc]').forEach((el) => el.addEventListener('change', () => {
        const [i, f] = el.getAttribute('data-mc').split(':');
        state.gift.memories[Number(i)][f] = el.checked;
      }));
      appEl.querySelectorAll('[data-mu]').forEach((el) => el.addEventListener('change', async () => {
        try {
          state.gift.memories[Number(el.getAttribute('data-mu'))].mediaUrl = await readFileAsDataUrl(el.files[0]);
          showToast('تم إرفاق الملف.', 'success');
          render();
        } catch (err) { showToast(err.message, 'error'); }
      }));

      appEl.querySelector('#f-pdef')?.addEventListener('change', (e) => { state.gift.theme.layout = e.target.checked ? 'presentation' : 'wall'; render(); });
      appEl.querySelector('#goto-mem')?.addEventListener('click', () => { state.activeTab = 'memories'; render(); });
      appEl.querySelectorAll('[data-fx-anim]').forEach((b) => b.addEventListener('click', () => {
        if (!state.gift.effects) state.gift.effects = {};
        state.gift.effects.onEnterAnimation = b.getAttribute('data-fx-anim');
        render();
      }));
      appEl.querySelector('#fx-test-anim')?.addEventListener('click', () => {
        const a = state.gift.effects?.onEnterAnimation || 'confetti';
        launchCelebrationEffect(a === 'none' ? 'confetti' : a);
      });
      appEl.querySelectorAll('[data-fx-snd]').forEach((b) => b.addEventListener('click', () => {
        if (!state.gift.effects) state.gift.effects = {};
        state.gift.effects.welcomeSound = b.getAttribute('data-fx-snd');
        render();
      }));
      appEl.querySelector('#fx-test-snd')?.addEventListener('click', () => {
        const fx = state.gift.effects || {};
        if (fx.welcomeSound === 'custom' && fx.welcomeSoundUrl) {
          new Audio(fx.welcomeSoundUrl).play().catch(() => showToast('تعذر تشغيل الصوت المخصص.', 'error'));
        } else {
          playFxSound(fx.welcomeSound && fx.welcomeSound !== 'none' ? fx.welcomeSound : 'chime');
        }
      });
      appEl.querySelector('#fx-snd-url')?.addEventListener('input', (e) => {
        if (!state.gift.effects) state.gift.effects = {};
        state.gift.effects.welcomeSoundUrl = e.target.value.trim();
      });
      appEl.querySelector('#fx-snd-clear')?.addEventListener('click', () => {
        if (state.gift.effects) state.gift.effects.welcomeSoundUrl = '';
        render();
      });
      appEl.querySelector('#fx-snd-upload')?.addEventListener('change', async (e) => {
        try {
          if (!state.gift.effects) state.gift.effects = {};
          state.gift.effects.welcomeSoundUrl = await readFileAsDataUrl(e.target.files[0]);
          showToast('تم رفع الصوت الترحيبي.', 'success');
          render();
        } catch (err) { showToast(err.message, 'error'); }
      });
      appEl.querySelector('#fx-show-btn')?.addEventListener('change', (e) => {
        if (!state.gift.effects) state.gift.effects = {};
        state.gift.effects.showEffectsButton = e.target.checked;
      });
      appEl.querySelector('#m-en')?.addEventListener('change', (e) => { state.gift.music.enabled = e.target.checked; });
      appEl.querySelector('#m-title')?.addEventListener('input', (e) => { state.gift.music.title = e.target.value; });
      appEl.querySelector('#m-url')?.addEventListener('input', (e) => {
        state.gift.music.url = e.target.value.trim();
        if (state.gift.music.url) state.gift.music.enabled = true;
      });
      appEl.querySelector('#m-url')?.addEventListener('change', () => render());

      appEl.querySelector('#b-en')?.addEventListener('change', (e) => { state.gift.branches.enabled = e.target.checked; });
      appEl.querySelector('#b-prompt')?.addEventListener('input', (e) => { state.gift.branches.prompt = e.target.value; });
      appEl.querySelectorAll('[data-bo]').forEach((el) => el.addEventListener('input', () => {
        const [i, f] = el.getAttribute('data-bo').split(':');
        state.gift.branches.options[Number(i)][f] = el.value;
      }));
      appEl.querySelectorAll('[data-bmt]').forEach((b) => b.addEventListener('click', () => {
        const [i, t] = b.getAttribute('data-bmt').split(':');
        state.gift.branches.options[Number(i)].mediaType = t;
        if (!t) state.gift.branches.options[Number(i)].mediaUrl = '';
        render();
      }));
      appEl.querySelectorAll('[data-bu]').forEach((el) => el.addEventListener('change', async () => {
        try {
          state.gift.branches.options[Number(el.getAttribute('data-bu'))].mediaUrl = await readFileAsDataUrl(el.files[0]);
          showToast('تم رفع الوسيط للمسار.', 'success');
          render();
        } catch (err) { showToast(err.message, 'error'); }
      }));

      appEl.querySelector('#sec-en')?.addEventListener('change', (e) => { state.gift.secretMessage.enabled = e.target.checked; });
      appEl.querySelector('#sec-q')?.addEventListener('input', (e) => { state.gift.secretMessage.question = e.target.value; });
      appEl.querySelector('#sec-a')?.addEventListener('input', (e) => { state.gift.secretMessage.answer = e.target.value; });
      appEl.querySelector('#sec-h')?.addEventListener('input', (e) => { state.gift.secretMessage.hint = e.target.value; });
      appEl.querySelector('#sec-m')?.addEventListener('input', (e) => { state.gift.secretMessage.message = e.target.value; });

      appEl.querySelector('#copy-short-gift-btn')?.addEventListener('click', async () => {
        const sp = await buildShortEncodedGift(state.gift);
        copyText(baseHashUrl('/gift/' + state.gift.slug + '?d=' + sp.encoded));
        showToast('تم نسخ الرابط المضغوط المختصر!', 'success');
      });
      appEl.querySelector('#copy-short-contrib-btn')?.addEventListener('click', async () => {
        const sp = await buildShortEncodedGift(state.gift);
        copyText(baseHashUrl('/contribute/' + state.gift.contribToken + '?d=' + sp.encoded));
        showToast('تم نسخ رابط المساهمة المضغوط المختصر!', 'success');
      });
      appEl.querySelector('#export-gift-btn')?.addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(state.gift, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'zekra-' + state.gift.slug + '.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        showToast('تم تصدير ملف الغرفة.', 'success');
      });
      appEl.querySelector('#del-gift-btn')?.addEventListener('click', async () => {
        if (!confirm('هل أنت متأكد من حذف الإهداء نهائيًا؟')) return;
        saveGifts(getGifts().filter((x) => x.adminToken !== state.gift.adminToken));
        try { await sbDeleteRoom(state.gift.adminToken); } catch {}
        showToast('تم حذف الإهداء.', 'success');
        navigate('/rooms');
      });
    }
    render();
  }

  // ========== 4. RECIPIENT WALL + PRESENTATION ==========
  function mergeIncomingGift(existing, incoming) {
    if (!existing) return incoming;
    const byId = new Map();
    for (const m of (existing.memories || [])) {
      if (m && m.id) byId.set(m.id, m);
    }
    for (const m of (incoming.memories || [])) {
      if (m && m.id) byId.set(m.id, m);
    }
    const mergedMemories = Array.from(byId.values());
    const useIncomingMeta = !existing.updatedAt || (incoming.updatedAt && incoming.updatedAt >= existing.updatedAt);
    const base = useIncomingMeta ? { ...existing, ...incoming } : { ...incoming, ...existing };
    return {
      ...base,
      adminToken: existing.adminToken || incoming.adminToken,
      memories: mergedMemories,
    };
  }

  async function renderRecipient(slug, presentParam, sharedData) {
    appEl.innerHTML = `<main class="container container-narrow" style="padding:80px 18px;text-align:center;"><div class="card"><div style="font-size:2rem;margin-bottom:8px;">⏳</div><h2>جاري فتح الغرفة...</h2><p style="color:var(--text-muted);margin:0;">لحظة واحدة لتحميل الذكريات من السحابة.</p></div></main>`;
    const cfg = await sbLoadSiteConfig();
    const allGifts = getGifts();
    let existingIdx = allGifts.findIndex((g) => g.slug === slug);
    let gift = existingIdx >= 0 ? allGifts[existingIdx] : null;
    try {
      const remoteGift = await sbGetRoom(slug);
      if (remoteGift) {
        gift = gift ? mergeIncomingGift(gift, remoteGift) : remoteGift;
        if (existingIdx >= 0) allGifts[existingIdx] = gift;
        else { allGifts.unshift(gift); existingIdx = 0; }
        saveGifts(allGifts);
      }
    } catch {
      // fallback to local/sharedData below
    }
    if (sharedData) {
      const decoded = await decodeSharedGift(sharedData);
      if (decoded) {
        if (gift) {
          gift = mergeIncomingGift(gift, decoded);
          if (existingIdx >= 0) allGifts[existingIdx] = gift;
        } else {
          gift = decoded;
          allGifts.unshift(gift);
        }
        saveGifts(allGifts);
      }
    }
    if (!gift || gift.status === 'disabled') {
      appEl.innerHTML = `<main class="container container-narrow" style="padding:60px 18px;text-align:center;"><div class="card"><h2>الغرفة غير متاحة</h2><p style="color:var(--text-muted);">تأكد من نسخ رابط المشاركة كاملًا من منشئ الغرفة، أو جرّب إعادة المحاولة.</p><div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;"><button type="button" class="btn btn-secondary" id="retry-room-btn">🔄 إعادة المحاولة</button><a href="#/rooms" class="btn btn-primary" data-nav="/rooms">تصفح الغرف</a></div></div></main>`;
      appEl.querySelector('#retry-room-btn')?.addEventListener('click', () => renderRecipient(slug, presentParam, sharedData));
      bindNavLinks(appEl);
      return;
    }
    applyTheme(gift.theme);
    document.title = (gift.title || gift.recipientName) + ' — ' + cfg.siteName;
    const isPresDefault = gift.theme?.layout === 'presentation' || presentParam === '1';
    const state = {
      started: false,
      viewMode: gift.theme?.layout === 'presentation' ? 'wall' : (gift.theme?.layout || 'wall'),
      branchId: null,
      secretInput: '',
      secretUnlocked: false,
      secretFeedback: '',
      showHint: false,
      presentOpen: false,
      presentIndex: 0,
      autoPlay: false,
      compOpen: false,
      lastShareUrl: '',
      musicCollapsed: false,
      musicMuted: false,
      musicVolume: 75,
      musicPopoverOpen: false,
      fxPopoverOpen: false,
      ytPaused: false,
      activeCardMusic: null,
      comp: { type: 'photo', title: '', text: '', mediaUrl: '', mediaUrls: [], senderName: '', showSender: true, cardColor: 'butter' },
    };

    const roomMusicInfo = gift.music && gift.music.enabled ? parseMusicSource(gift.music.url) : { type: 'none' };
    let bgAudio = null;
    if (roomMusicInfo.type === 'audio') {
      bgAudio = new Audio(roomMusicInfo.url);
      bgAudio.loop = true;
      bgAudio.volume = 0.65;
    }

    function findAudioInMemory(m) {
      if (m.audioUrl) {
        const s = parseMusicSource(m.audioUrl);
        if (s.type !== 'none') return s;
      }
      if (m.mediaUrl && m.type !== 'photo' && m.type !== 'video') {
        const s = parseMusicSource(m.mediaUrl);
        if (s.type !== 'none') return s;
      }
      const urls = String(m.text || '').match(/https?:\/\/[^\s"'<>]+/gi) || [];
      for (const u of urls) {
        const s = parseMusicSource(u);
        if (s.type === 'youtube' || s.type === 'spotify' || s.type === 'audio') return s;
      }
      return null;
    }

    function getActiveMusic() {
      if (state.activeCardMusic) return state.activeCardMusic;
      if (roomMusicInfo.type !== 'none') {
        return { ...roomMusicInfo, title: gift.music?.title || 'موسيقى الخلفية' };
      }
      return { type: 'none' };
    }

    function getMemories() {
      return (gift.memories || []).filter((m) => m.visibility === 'visible');
    }
    function getSlides() {
      return [
        { kind: 'cover', type: gift.heroPhotoUrl ? 'photo' : '', mediaUrl: gift.heroPhotoUrl || '', title: gift.title, text: gift.introMessage || 'إهداء خاص إلى ' + gift.recipientName, cardColor: 'white' },
        ...getMemories().map((m) => ({ kind: 'memory', ...m })),
        { kind: 'closing', title: 'إلى ' + gift.recipientName, text: gift.closingMessage || 'كل عام وأنت بخير!', cardColor: 'butter' },
      ];
    }
    function stopAuto() {
      if (activeTimer) { clearInterval(activeTimer); activeTimer = null; }
      state.autoPlay = false;
    }
    function startAuto() {
      stopAuto();
      state.autoPlay = true;
      activeTimer = setInterval(() => {
        const total = getSlides().length;
        state.presentIndex = state.presentIndex < total - 1 ? state.presentIndex + 1 : 0;
        render();
      }, 6000);
    }

    activeKeyHandler = (e) => {
      if (!state.presentOpen) return;
      if (e.key === 'Escape') { stopAuto(); state.presentOpen = false; render(); }
      else if (e.key === 'ArrowLeft') { state.presentIndex = Math.min(getSlides().length - 1, state.presentIndex + 1); render(); }
      else if (e.key === 'ArrowRight') { state.presentIndex = Math.max(0, state.presentIndex - 1); render(); }
      else if (e.key === ' ') { e.preventDefault(); state.autoPlay ? stopAuto() : startAuto(); render(); }
    };
    window.addEventListener('keydown', activeKeyHandler);

    function renderMemCard(m) {
      const hasSender = Boolean(m.showSender && m.senderName);
      const cardAudio = findAudioInMemory(m);
      const isPlayingThis = state.activeCardMusic && cardAudio && state.activeCardMusic.url === cardAudio.url;
      const isRoomAdmin = Boolean(gift.adminToken);
      const isSiteAdmin = isSiteAdminBrowser();
      const isAuthor = Boolean(m.authorId && m.authorId === getCurrentAuthorId());
      const canDelete = isRoomAdmin || isSiteAdmin || isAuthor;
      return `
        <article class="memory-card note-color-${esc(m.cardColor || 'white')}" ${cardAudio ? `data-play-mem="${esc(m.id)}" style="cursor:pointer;${isPlayingThis ? 'outline:2.5px solid var(--accent);' : ''}"` : ''}>
          <div class="note-header">
            <span class="note-author">
              <span class="note-avatar">${esc(hasSender ? getInitial(m.senderName) : '✦')}</span>
              <span>${esc(hasSender ? m.senderName : 'مشاركة محبة')}</span>
            </span>
            <div style="display:flex;align-items:center;gap:6px;">
              ${m.date ? `<span class="badge badge-neutral" style="font-size:0.74rem;">${esc(formatDateAr(m.date))}</span>` : ''}
              ${canDelete ? `<button type="button" class="btn btn-ghost btn-sm" data-del-card="${esc(m.id)}" title="حذف الرسالة" style="min-height:28px;padding:2px 8px;color:var(--danger);">🗑️</button>` : ''}
            </div>
          </div>
          ${(() => {
            const photos = Array.isArray(m.mediaUrls) && m.mediaUrls.length
              ? m.mediaUrls.filter(Boolean)
              : (m.mediaUrl && m.type === 'photo' ? [m.mediaUrl] : []);
            if (!photos.length) return '';
            if (photos.length === 1) {
              return `<div style="padding:4px 12px 0;"><img class="memory-media" loading="lazy" decoding="async" src="${esc(photos[0])}" alt="${esc(m.title || '')}" style="border-radius:12px;background:transparent;" /></div>`;
            }
            return `<div style="padding:4px 12px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;">
              ${photos.map((src) => `<img loading="lazy" decoding="async" src="${esc(src)}" alt="${esc(m.title || '')}" style="width:100%;height:160px;object-fit:cover;border-radius:10px;background:transparent;" />`).join('')}
            </div>`;
          })()}
          ${m.mediaUrl && m.type === 'video' ? `<div style="padding:4px 12px 0;"><video class="memory-media" controls src="${esc(m.mediaUrl)}" style="border-radius:12px;background:#000;"></video></div>` : ''}
          <div class="memory-body" style="padding:14px 16px 16px;">
            ${m.title ? `<h3 class="memory-title">${esc(m.title)}</h3>` : ''}
            ${m.text ? `<p class="memory-text" style="margin-bottom:${cardAudio ? '10px' : '0'};">${esc(m.text)}</p>` : ''}
            ${cardAudio ? `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-radius:12px;background:var(--accent-soft);color:var(--accent);font-weight:700;font-size:0.86rem;">
                <span>${isPlayingThis ? '🔊 قيد التشغيل الآن...' : '▶ اضغط لتشغيل الصوت'}</span>
                <span style="font-size:0.76rem;opacity:0.85;">${cardAudio.type === 'youtube' ? 'YouTube' : cardAudio.type === 'spotify' ? 'Spotify' : 'صوت'}</span>
              </div>
            ` : ''}
          </div>
        </article>
      `;
    }

    function render() {
      const wallClass = 'wall-bg-' + (gift.theme?.wallpaper || 'dots');
      const wallStyle = gift.theme?.wallpaper === 'custom' && gift.theme?.wallpaperUrl ? `background-image:url('${esc(gift.theme.wallpaperUrl)}');` : '';
      const mems = getMemories();

      if (!state.started) {
        appEl.innerHTML = `
          <main class="gift-intro padlet-board ${wallClass}" style="${wallStyle}padding-bottom:28px;">
            <div class="gift-intro-card">
              ${gift.heroPhotoUrl ? `<img decoding="async" src="${esc(gift.heroPhotoUrl)}" alt="${esc(gift.title)}" style="width:100%;max-height:240px;object-fit:cover;border-radius:16px;margin-bottom:14px;border:1px solid var(--border);" />` : `<div class="gift-intro-icon">${getUiIcon(cfg, 'gift', '🎁', 56)}</div>`}
              <span class="badge">${esc(gift.occasion)}</span>
              <h1 style="margin:14px 0 10px;">${esc(gift.title)}</h1>
              ${gift.introMessage ? `<p style="color:var(--text-muted);">${esc(gift.introMessage)}</p>` : ''}
              <button type="button" class="btn btn-primary btn-lg btn-block" id="start-btn">${isPresDefault ? '▶ ابدأ العرض التقديمي' : 'افتح حائط الذكريات'}</button>
            </div>
          </main>
        `;
        preloadAllFxSounds();
        const introMusic = parseMusicSource(gift.music?.enabled ? gift.music?.url : '');
        if (introMusic.type === 'youtube') {
          syncPersistentMusic(introMusic, true, state.musicVolume);
        }
        appEl.querySelector('#start-btn')?.addEventListener('click', () => {
          state.started = true;
          if (isPresDefault) { state.presentOpen = true; state.presentIndex = 0; }
          if (bgAudio) { bgAudio.play().catch(() => {}); }
          if (introMusic.type === 'youtube') {
            syncPersistentMusic(introMusic, false, state.musicVolume);
          }
          // Launch configured welcome animation & sound on room entry!
          const fx = gift.effects || {};
          if (fx.onEnterAnimation && fx.onEnterAnimation !== 'none') {
            launchCelebrationEffect(fx.onEnterAnimation);
          }
          if (fx.welcomeSound === 'custom' && fx.welcomeSoundUrl) {
            try {
              const wAudio = new Audio(fx.welcomeSoundUrl);
              wAudio.volume = 0.85;
              wAudio.play().catch(() => {});
            } catch {}
          } else if (fx.welcomeSound && fx.welcomeSound !== 'none') {
            playFxSound(fx.welcomeSound);
          }
          render();
        });
        return;
      }

      const activeBranch = (gift.branches?.options || []).find((b) => b.id === state.branchId);
      const slides = getSlides();
      const sIdx = Math.min(state.presentIndex, slides.length - 1);
      const sl = slides[sIdx];
      const musicInfo = getActiveMusic();

      appEl.innerHTML = `
        <div class="padlet-board ${wallClass}" style="${wallStyle}">
          <header class="padlet-topbar">
            <div class="padlet-topbar-card">
              <div class="padlet-board-title">${brandMark(cfg, 36)}<div><h1>${esc(gift.title)}</h1><div class="padlet-board-sub">${esc(gift.occasion)} • ${mems.length} بطاقات</div></div></div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <div class="padlet-view-switch">
                  <button type="button" class="padlet-view-btn ${state.viewMode === 'wall' ? 'active' : ''}" data-vm="wall">حائط</button>
                  <button type="button" class="padlet-view-btn ${state.viewMode === 'timeline' ? 'active' : ''}" data-vm="timeline">خط زمني</button>
                  <button type="button" class="padlet-view-btn ${state.viewMode === 'gallery' ? 'active' : ''}" data-vm="gallery">معرض</button>
                </div>
                <button type="button" class="btn btn-primary btn-sm" id="open-pres">▶ عرض تقديمي</button>
                <button type="button" class="btn btn-secondary btn-sm" id="share-room-btn">🔗 مشاركة</button>
                ${renderAuthButton()}
                <a href="#/rooms" class="btn btn-secondary btn-sm" data-nav="/rooms">الغرف</a>
              </div>
            </div>
          </header>

          <main class="padlet-container">
            ${gift.heroPhotoUrl ? `
              <section class="gift-section" style="padding-top:12px;">
                <div class="card" style="max-width:720px;margin:0 auto;padding:12px;text-align:center;">
                  <img loading="lazy" decoding="async" src="${esc(gift.heroPhotoUrl)}" alt="${esc(gift.title)}" style="width:100%;max-height:380px;object-fit:cover;border-radius:14px;" />
                  ${gift.introMessage ? `<p style="margin:12px 6px 4px;color:var(--text-muted);">${esc(gift.introMessage)}</p>` : ''}
                </div>
              </section>
            ` : ''}
            ${state.lastShareUrl ? `
              <div class="alert alert-success" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:12px;">
                <span><strong>✓ أُضيفت رسالتك بنجاح!</strong> انسخ الرابط المحدّث وأرسله لصاحب الغرفة أو المجموعة لتظهر لهم رسالتك فورًا.</span>
                <button type="button" class="btn btn-primary btn-sm" data-copy="${esc(state.lastShareUrl)}">📋 نسخ الرابط المحدّث</button>
              </div>
            ` : ''}
            ${gift.branches?.enabled ? `
              <section class="gift-section"><div class="card">
                <h2 style="margin:0 0 12px;font-size:1.25rem;">${esc(gift.branches.prompt)}</h2>
                <div class="grid-2">${gift.branches.options.map((o) => `<button type="button" class="branch-card ${state.branchId === o.id ? 'active' : ''}" data-br="${esc(o.id)}"><strong>${esc(o.label)}</strong><div style="font-size:0.86rem;color:var(--text-muted);">${esc(o.subtitle)}</div></button>`).join('')}</div>
                ${activeBranch ? `<div class="secret-revealed" style="text-align:right;margin-top:14px;">
                  ${activeBranch.mediaUrl && activeBranch.mediaType === 'video' ? `<video controls src="${esc(activeBranch.mediaUrl)}" style="width:100%;max-height:360px;border-radius:14px;margin-bottom:10px;background:#000;"></video>` : activeBranch.mediaUrl ? `<img src="${esc(activeBranch.mediaUrl)}" style="width:100%;max-height:360px;object-fit:cover;border-radius:14px;margin-bottom:10px;" />` : ''}
                  <h3>${esc(activeBranch.contentTitle)}</h3><p>${esc(activeBranch.contentText)}</p>
                </div>` : ''}
              </div></section>
            ` : ''}

            <section class="gift-section">
              <div class="${state.viewMode === 'timeline' ? 'memories-timeline' : state.viewMode === 'gallery' ? 'memories-gallery' : 'memories-wall'}">
                ${mems.map(renderMemCard).join('')}
              </div>
            </section>

            ${gift.secretMessage?.enabled ? `
              <section class="gift-section"><div class="secret-card" style="max-width:720px;margin:0 auto;">
                <div style="font-size:2.2rem;">${state.secretUnlocked ? getUiIcon(cfg, 'secretUnlocked', '🔓', 40) : getUiIcon(cfg, 'secretLocked', '🔐', 40)}</div>
                <h2>${esc(gift.secretMessage.question)}</h2>
                ${state.secretUnlocked ? `<div class="secret-revealed">${esc(gift.secretMessage.message)}</div>` : `
                  <div style="max-width:380px;margin:12px auto 0;">
                    <input class="input" id="sec-in" value="${esc(state.secretInput)}" placeholder="اكتب الإجابة..." style="text-align:center;" />
                    <div style="display:flex;gap:8px;justify-content:center;margin-top:10px;">
                      <button type="button" class="btn btn-primary btn-sm" id="sec-try">فتح الرسالة</button>
                      ${gift.secretMessage.hint ? `<button type="button" class="btn btn-secondary btn-sm" id="sec-hint">تلميح</button>` : ''}
                    </div>
                    ${state.showHint ? `<div class="alert alert-info" style="margin-top:10px;">${esc(gift.secretMessage.hint)}</div>` : ''}
                    ${state.secretFeedback ? `<div class="alert alert-danger" style="margin-top:10px;">${esc(state.secretFeedback)}</div>` : ''}
                  </div>
                `}
              </div></section>
            ` : ''}

            <section class="gift-section"><div class="card" style="text-align:center;max-width:720px;margin:0 auto;">
              <h2>إلى ${esc(gift.recipientName)}</h2>
              <p>${esc(gift.closingMessage || 'كل عام وأنت بخير!')}</p>
            </div></section>
          </main>

          <button type="button" class="padlet-fab" id="open-comp"><span class="padlet-fab-plus">+</span><span>أضف بطاقة</span></button>

          ${(!gift.effects || gift.effects.showEffectsButton !== false) ? `
            <div style="position:fixed;bottom:20px;right:${musicInfo.type !== 'none' ? '84px' : '20px'};z-index:140;display:flex;flex-direction:column;align-items:flex-end;gap:8px;">
              ${state.fxPopoverOpen ? `
                <div style="background:var(--surface);border:1px solid var(--border);border-radius:18px;padding:12px 14px;box-shadow:var(--shadow-lg);min-width:255px;max-width:88vw;">
                  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
                    <strong style="font-size:0.9rem;">🎉 المؤثرات والساوند بورد</strong>
                    <button type="button" class="btn btn-ghost btn-sm" id="fx-close-btn" style="min-height:24px;padding:0 6px;">✕</button>
                  </div>
                  <div style="font-size:0.78rem;color:var(--text-muted);font-weight:700;margin-bottom:6px;">الأنيميشن</div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
                    <button type="button" class="btn btn-secondary btn-sm" data-launch-fx="fireworks">🎆 ألعاب نارية</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-launch-fx="confetti">🎊 زينة</button>
                    <button type="button" class="btn btn-secondary btn-sm" data-launch-fx="poppers">🎉 مفرقعات</button>
                  </div>
                  <div style="font-size:0.78rem;color:var(--text-muted);font-weight:700;margin-bottom:6px;">الساوند بورد</div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary btn-sm" data-play-fx="fireworks">🎆 ألعاب نارية</button>
                    <button type="button" class="btn btn-primary btn-sm" data-play-fx="confetti">🎊 هتاف وزينة</button>
                    <button type="button" class="btn btn-primary btn-sm" data-play-fx="poppers">🎉 مفرقعة</button>
                    <button type="button" class="btn btn-primary btn-sm" data-play-fx="applause">👏 تصفيق</button>
                    <button type="button" class="btn btn-primary btn-sm" data-play-fx="chime">🔔 جرس</button>
                  </div>
                </div>
              ` : ''}
              <button type="button" id="fx-fab-btn" aria-label="المؤثرات والساوند بورد" style="width:54px;height:54px;border-radius:50%;border:1.5px solid var(--border);background:var(--surface);color:var(--text);font-size:1.45rem;cursor:pointer;display:grid;place-items:center;box-shadow:0 10px 26px rgba(0,0,0,0.18);">🎉</button>
            </div>
          ` : ''}

          ${musicInfo.type !== 'none' ? `
            <div style="position:fixed;bottom:20px;right:20px;z-index:140;display:flex;flex-direction:column;align-items:flex-end;gap:8px;">
              ${state.musicPopoverOpen ? `
                <div style="background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:12px 14px;box-shadow:var(--shadow-lg);min-width:210px;display:flex;flex-direction:column;gap:10px;">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <span style="font-size:0.84rem;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(musicInfo.title || gift.music?.title || 'الصوت')}</span>
                    ${state.activeCardMusic ? `<button type="button" class="btn btn-ghost btn-sm" id="music-close-btn" style="min-height:24px;padding:0 6px;">✕</button>` : ''}
                  </div>
                  ${musicInfo.type === 'youtube' || musicInfo.type === 'audio' ? `
                    <div style="display:flex;align-items:center;gap:8px;">
                      <span style="font-size:1rem;">${state.musicVolume === 0 ? '🔇' : state.musicVolume < 50 ? '🔉' : '🔊'}</span>
                      <input type="range" id="music-vol-slider" min="0" max="100" value="${state.musicVolume}" style="flex:1;accent-color:var(--accent);cursor:pointer;" aria-label="مستوى الصوت" />
                      <span id="music-vol-label" style="font-size:0.78rem;font-weight:700;min-width:34px;text-align:center;">${state.musicVolume}%</span>
                    </div>
                    <button type="button" class="btn btn-primary btn-sm" id="${musicInfo.type === 'youtube' ? 'yt-toggle-btn' : 'dock-play-btn'}">
                      ${(musicInfo.type === 'youtube' ? state.ytPaused : (!bgAudio || bgAudio.paused)) ? '▶ تشغيل' : '⏸ إيقاف'}
                    </button>
                  ` : musicInfo.type === 'spotify' ? `
                    <iframe style="width:100%;height:80px;border:0;border-radius:10px;" src="${esc(musicInfo.embedUrl)}" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe>
                  ` : `
                    <a href="${esc(musicInfo.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">فتح رابط الصوت ↗</a>
                  `}
                </div>
              ` : ''}
              <button type="button" id="music-fab-btn" aria-label="التحكم في الصوت" style="width:54px;height:54px;border-radius:50%;border:none;background:var(--accent);color:#fff;font-size:1.45rem;cursor:pointer;display:grid;place-items:center;box-shadow:0 10px 26px color-mix(in srgb, var(--accent) 42%, rgba(0,0,0,0.2));transition:transform 0.16s ease;">
                ${state.musicVolume === 0 || state.ytPaused ? '🔇' : '🎵'}
              </button>
            </div>
          ` : ''}

          ${state.compOpen ? `
            <div class="modal-backdrop" id="comp-bg"><div class="modal-card">
              <div class="modal-header"><h3>📌 أضف بطاقة للحائط</h3><button type="button" class="btn btn-ghost btn-sm" id="comp-close">✕</button></div>
              <div class="field"><label>العنوان</label><input class="input" id="qc-t" value="${esc(state.comp.title)}" /></div>
              <div class="field"><label>رسالتك</label><textarea class="textarea" id="qc-x">${esc(state.comp.text)}</textarea></div>
              <div class="field"><label>صور (يمكنك اختيار أكثر من صورة — يدعم PNG الشفاف)</label>
                <input type="file" accept="image/*" multiple id="qc-f" />
                ${(state.comp.mediaUrls && state.comp.mediaUrls.length) ? `
                  <div style="margin-top:8px;display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:8px;">
                    ${state.comp.mediaUrls.map((src, i) => `
                      <div style="position:relative;border:1px solid var(--border);border-radius:10px;overflow:hidden;background:repeating-conic-gradient(#eee 0% 25%,#fff 0% 50%) 50%/12px 12px;">
                        <img src="${esc(src)}" alt="" style="width:100%;height:84px;object-fit:contain;display:block;" />
                        <button type="button" data-qc-rm="${i}" aria-label="إزالة" style="position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:50%;border:none;background:rgba(0,0,0,0.68);color:#fff;font-size:0.72rem;cursor:pointer;line-height:1;">✕</button>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
                <div style="display:flex;gap:6px;margin-top:8px;">
                  <input class="input" dir="ltr" placeholder="أو رابط صورة مباشر https://..." id="qc-url" />
                  <button type="button" class="btn btn-secondary btn-sm" id="qc-add-url">+ إضافة</button>
                </div>
              </div>
              <div class="field"><label>لون البطاقة</label><div class="note-color-dots">${CARD_COLORS.map((c) => `<button type="button" class="note-color-dot dot-${c.id} ${state.comp.cardColor === c.id ? 'selected' : ''}" data-qcc="${c.id}"></button>`).join('')}</div></div>
              <div class="grid-2" style="align-items:end;">
                <div class="field"><label>اسمك</label><input class="input" id="qc-s" value="${esc(state.comp.senderName)}" /></div>
                <div class="switch-row" style="margin-bottom:16px;"><label>إظهار اسمي</label><input type="checkbox" id="qc-sh" ${state.comp.showSender ? 'checked' : ''} /></div>
              </div>
              <button type="button" class="btn btn-primary btn-block" id="qc-go">نشر على الحائط</button>
            </div></div>
          ` : ''}

          ${state.presentOpen ? `
            <div class="present-overlay ${wallClass}" style="${wallStyle}">
              <div class="present-topbar">
                <span class="present-chip">▶ عرض تقديمي • ${esc(gift.recipientName)}</span>
                <div style="display:flex;gap:8px;">
                  <span class="present-chip">${sIdx + 1} / ${slides.length}</span>
                  <button type="button" class="btn btn-primary btn-sm" id="pres-close">✕ إنهاء</button>
                </div>
              </div>
              <div class="present-stage">
                <button type="button" class="present-nav-btn present-prev" id="pres-prev" ${sIdx === 0 ? 'disabled' : ''}>→</button>
                <article class="present-slide note-color-${esc(sl.cardColor || 'white')}">
                  ${(() => {
                    const photos = Array.isArray(sl.mediaUrls) && sl.mediaUrls.length
                      ? sl.mediaUrls.filter(Boolean)
                      : (sl.mediaUrl && sl.type === 'photo' ? [sl.mediaUrl] : []);
                    if (!photos.length) return '';
                    if (photos.length === 1) return `<img class="present-slide-media" src="${esc(photos[0])}" style="background:transparent;" />`;
                    return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin:0 auto 16px;max-width:720px;">
                      ${photos.map((src) => `<img src="${esc(src)}" style="width:100%;max-height:34vh;object-fit:contain;border-radius:12px;background:transparent;" />`).join('')}
                    </div>`;
                  })()}
                  ${sl.mediaUrl && sl.type === 'video' ? `<video class="present-slide-media" controls src="${esc(sl.mediaUrl)}" style="background:#000;"></video>` : ''}
                  ${sl.title ? `<h2>${esc(sl.title)}</h2>` : ''}
                  ${sl.text ? `<p>${esc(sl.text)}</p>` : ''}
                </article>
                <button type="button" class="present-nav-btn present-next" id="pres-next" ${sIdx === slides.length - 1 ? 'disabled' : ''}>←</button>
              </div>
              <div class="present-bottom">
                <div class="present-progress-track"><div class="present-progress-fill" style="width:${Math.round(((sIdx + 1) / slides.length) * 100)}%"></div></div>
                <button type="button" class="btn btn-secondary btn-sm" id="pres-auto">${state.autoPlay ? '⏸ إيقاف التلقائي' : '▶ تشغيل تلقائي (6ث)'}</button>
              </div>
            </div>
          ` : ''}
        </div>
      `;

      bindNavLinks(appEl);
      // Keep YouTube background audio alive seamlessly across ALL slides, tabs, and views!
      syncPersistentMusic(musicInfo, state.ytPaused, state.musicVolume);
      appEl.querySelector('#fx-fab-btn')?.addEventListener('click', () => { state.fxPopoverOpen = !state.fxPopoverOpen; state.musicPopoverOpen = false; render(); });
      appEl.querySelector('#fx-close-btn')?.addEventListener('click', () => { state.fxPopoverOpen = false; render(); });
      appEl.querySelectorAll('[data-launch-fx]').forEach((b) => b.addEventListener('click', () => {
        launchCelebrationEffect(b.getAttribute('data-launch-fx'));
      }));
      appEl.querySelectorAll('[data-play-fx]').forEach((b) => b.addEventListener('click', () => {
        playFxSound(b.getAttribute('data-play-fx'));
      }));
      appEl.querySelector('#music-fab-btn')?.addEventListener('click', () => { state.musicPopoverOpen = !state.musicPopoverOpen; state.fxPopoverOpen = false; render(); });
      appEl.querySelector('#music-vol-slider')?.addEventListener('input', (e) => {
        const val = Number(e.target.value);
        state.musicVolume = val;
        const lbl = document.getElementById('music-vol-label');
        if (lbl) lbl.textContent = val + '%';
        if (bgAudio) {
          bgAudio.volume = Math.max(0, Math.min(1, val / 100));
          bgAudio.muted = val === 0;
        }
        const ytFrame = document.getElementById('yt-audio-frame');
        if (ytFrame && ytFrame.contentWindow) {
          try {
            ytFrame.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [val] }), '*');
            ytFrame.contentWindow.postMessage(JSON.stringify({ event: 'command', func: val === 0 ? 'mute' : 'unMute', args: [] }), '*');
          } catch {}
        }
      });
      appEl.querySelector('#yt-toggle-btn')?.addEventListener('click', () => { state.ytPaused = !state.ytPaused; render(); });
      appEl.querySelector('#music-close-btn')?.addEventListener('click', () => { state.activeCardMusic = null; state.ytPaused = false; state.musicPopoverOpen = false; render(); });
      appEl.querySelector('#dock-play-btn')?.addEventListener('click', () => {
        if (!bgAudio) return;
        if (bgAudio.paused) bgAudio.play().then(render).catch(() => {});
        else { bgAudio.pause(); render(); }
      });
      appEl.querySelector('#dock-mute-btn')?.addEventListener('click', () => {
        state.musicMuted = !state.musicMuted;
        if (bgAudio) bgAudio.muted = state.musicMuted;
        render();
      });
      appEl.querySelectorAll('[data-vm]').forEach((b) => b.addEventListener('click', () => { state.viewMode = b.getAttribute('data-vm'); render(); }));
      bindAuthButtons(appEl, render);
      appEl.querySelectorAll('[data-del-card]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const memId = btn.getAttribute('data-del-card');
          if (!confirm('هل تريد حذف هذه الرسالة؟')) return;
          gift.memories = (gift.memories || []).filter((m) => m.id !== memId);
          gift.updatedAt = new Date().toISOString();
          const all = getGifts();
          const idx = all.findIndex((x) => x.slug === gift.slug);
          if (idx >= 0) { all[idx] = gift; saveGifts(all); }
          try {
            if (gift.adminToken) {
              await sbSaveRoom(gift);
            } else {
              await sbRpc('delete_room_memory', {
                p_slug: gift.slug,
                p_memory_id: memId,
                p_author_id: getCurrentAuthorId(),
                p_admin_token: '',
                p_site_admin_token: isSiteAdminBrowser() ? getAdminSecret() : '',
              });
            }
          } catch {}
          showToast('تم حذف الرسالة.', 'success');
          render();
        });
      });
      appEl.querySelectorAll('[data-play-mem]').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('a, video, audio, button')) return;
          const memId = card.getAttribute('data-play-mem');
          const mem = getMemories().find((x) => x.id === memId);
          if (!mem) return;
          const src = findAudioInMemory(mem);
          if (!src) return;
          if (bgAudio) { bgAudio.pause(); bgAudio = null; }
          state.activeCardMusic = { ...src, title: mem.title || (mem.showSender && mem.senderName ? 'صوت من ' + mem.senderName : 'صوت الرسالة') };
          state.musicCollapsed = false;
          state.ytPaused = false;
          if (src.type === 'audio') {
            bgAudio = new Audio(src.url);
            bgAudio.muted = state.musicMuted;
            bgAudio.volume = 0.85;
            bgAudio.play().catch(() => {});
          }
          showToast('▶ جارٍ تشغيل الصوت...', 'success');
          render();
        });
      });
      appEl.querySelectorAll('[data-br]').forEach((b) => b.addEventListener('click', () => { state.branchId = b.getAttribute('data-br'); render(); }));
      appEl.querySelector('#sec-in')?.addEventListener('input', (e) => { state.secretInput = e.target.value; });
      appEl.querySelector('#sec-hint')?.addEventListener('click', () => { state.showHint = !state.showHint; render(); });
      appEl.querySelector('#sec-try')?.addEventListener('click', () => {
        if (normalizeAr(state.secretInput) === normalizeAr(gift.secretMessage.answer)) {
          state.secretUnlocked = true;
          showToast('تم فتح الرسالة السرية!', 'success');
        } else {
          state.secretFeedback = 'الإجابة غير صحيحة، حاول مرة أخرى.';
        }
        render();
      });

      appEl.querySelector('#open-pres')?.addEventListener('click', () => { state.presentOpen = true; state.presentIndex = 0; render(); });
      appEl.querySelector('#share-room-btn')?.addEventListener('click', async () => {
        const btn = appEl.querySelector('#share-room-btn');
        if (btn) btn.disabled = true;
        try {
          let synced = false;
          // Ensure room exists in Supabase before copying short link
          const remoteCheck = await sbGetRoom(gift.slug).catch(() => null);
          if (!remoteCheck && gift.adminToken) {
            await sbSaveRoom(gift);
            synced = true;
          } else if (remoteCheck) {
            synced = true;
          }
          const shareUrl = baseHashUrl('/gift/' + gift.slug);
          copyText(shareUrl);
          showToast(synced ? 'تم رفع الغرفة للسحابة ونسخ الرابط القصير!' : 'تم نسخ رابط الغرفة (اضغط حفظ التعديلات من إدارة الغرفة أولًا لرفعها للسحابة).', synced ? 'success' : 'info');
        } catch (err) {
          console.warn('Share sync failed:', err);
          const shareUrl = baseHashUrl('/gift/' + gift.slug);
          copyText(shareUrl);
          showToast('تم نسخ الرابط، لكن تعذر الرفع التلقائي للسحابة: تأكد من الاتصال.', 'error');
        } finally {
          if (btn) btn.disabled = false;
        }
      });
      appEl.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyText(b.getAttribute('data-copy'))));
      appEl.querySelector('#pres-close')?.addEventListener('click', () => { stopAuto(); state.presentOpen = false; render(); });
      appEl.querySelector('#pres-prev')?.addEventListener('click', () => { state.presentIndex = Math.max(0, state.presentIndex - 1); render(); });
      appEl.querySelector('#pres-next')?.addEventListener('click', () => { state.presentIndex = Math.min(slides.length - 1, state.presentIndex + 1); render(); });
      appEl.querySelector('#pres-auto')?.addEventListener('click', () => { state.autoPlay ? stopAuto() : startAuto(); render(); });

      appEl.querySelector('#open-comp')?.addEventListener('click', () => { state.compOpen = true; render(); });
      appEl.querySelector('#comp-close')?.addEventListener('click', () => { state.compOpen = false; render(); });
      appEl.querySelector('#qc-t')?.addEventListener('input', (e) => { state.comp.title = e.target.value; });
      appEl.querySelector('#qc-x')?.addEventListener('input', (e) => { state.comp.text = e.target.value; });
      appEl.querySelector('#qc-s')?.addEventListener('input', (e) => { state.comp.senderName = e.target.value; });
      appEl.querySelector('#qc-sh')?.addEventListener('change', (e) => { state.comp.showSender = e.target.checked; });
      appEl.querySelectorAll('[data-qcc]').forEach((b) => b.addEventListener('click', () => { state.comp.cardColor = b.getAttribute('data-qcc'); render(); }));
      appEl.querySelector('#qc-f')?.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        if (!Array.isArray(state.comp.mediaUrls)) state.comp.mediaUrls = [];
        try {
          for (const f of files.slice(0, 20)) {
            const url = await readFileAsDataUrl(f);
            state.comp.mediaUrls.push(url);
          }
          state.comp.mediaUrl = state.comp.mediaUrls[0] || '';
          showToast(files.length > 1 ? `تم رفع ${Math.min(files.length, 20)} صور إلى السحابة!` : 'تم رفع الصورة إلى السحابة!', 'success');
          render();
        } catch (err) { showToast(err.message, 'error'); }
      });
      appEl.querySelectorAll('[data-qc-rm]').forEach((b) => b.addEventListener('click', () => {
        const i = Number(b.getAttribute('data-qc-rm'));
        state.comp.mediaUrls.splice(i, 1);
        state.comp.mediaUrl = state.comp.mediaUrls[0] || '';
        render();
      }));
      appEl.querySelector('#qc-add-url')?.addEventListener('click', () => {
        const inp = appEl.querySelector('#qc-url');
        const val = String(inp?.value || '').trim();
        if (!val) return;
        if (!Array.isArray(state.comp.mediaUrls)) state.comp.mediaUrls = [];
        state.comp.mediaUrls.push(val);
        state.comp.mediaUrl = state.comp.mediaUrls[0] || '';
        render();
      });
      appEl.querySelector('#qc-go')?.addEventListener('click', async () => {
        const urls = Array.isArray(state.comp.mediaUrls) ? state.comp.mediaUrls.filter(Boolean) : [];
        if (state.comp.mediaUrl && !urls.includes(state.comp.mediaUrl)) urls.unshift(state.comp.mediaUrl);
        if (!state.comp.title.trim() && !state.comp.text.trim() && !urls.length) {
          showToast('أضف نصًا أو صورة واحدة على الأقل.', 'error');
          return;
        }
        const curUser = getCurrentUser();
        const newMem = {
          id: 'mem_' + makeToken(5),
          authorId: getCurrentAuthorId(),
          type: urls.length ? 'photo' : 'text',
          title: state.comp.title,
          text: state.comp.text,
          mediaUrl: urls[0] || '',
          mediaUrls: urls,
          senderName: state.comp.senderName || (curUser ? curUser.username : ''),
          showSender: state.comp.showSender,
          cardColor: state.comp.cardColor,
          visibility: 'visible',
          date: new Date().toISOString().slice(0, 10),
        };
        gift.memories.push(newMem);
        gift.updatedAt = new Date().toISOString();
        const all = getGifts();
        const idx = all.findIndex((x) => x.slug === gift.slug);
        if (idx >= 0) { all[idx] = gift; saveGifts(all); }
        else { all.unshift(gift); saveGifts(all); }
        try {
          const updated = await sbAppendMemory(gift.slug, newMem);
          if (updated) {
            gift.memories = updated.memories;
            const i2 = all.findIndex((x) => x.slug === gift.slug);
            if (i2 >= 0) { all[i2] = { ...all[i2], memories: updated.memories }; saveGifts(all); }
          }
          showToast('تم نشر بطاقتك في السحابة وتظهر الآن للجميع!', 'success');
        } catch {
          showToast('تم حفظ بطاقتك محليًا (تحقق من الاتصال بالإنترنت).', 'info');
        }
        state.lastShareUrl = baseHashUrl('/gift/' + gift.slug);
        state.compOpen = false;
        state.comp = { type: 'photo', title: '', text: '', mediaUrl: '', mediaUrls: [], senderName: state.comp.senderName, showSender: state.comp.showSender, cardColor: 'butter' };
        render();
      });
    }
    render();
  }

  // ========== 5. CONTRIBUTOR VIEW ==========
  async function renderContributor(token, sharedData) {
    let gift = getGifts().find((g) => g.contribToken === token);
    if (!gift && sharedData) {
      const decoded = await decodeSharedGift(sharedData);
      if (decoded) {
        gift = decoded;
        const all = getGifts();
        if (!all.some((x) => x.slug === gift.slug)) {
          all.unshift(gift);
          saveGifts(all);
        }
      }
    }
    if (!gift) {
      appEl.innerHTML = `<main class="container container-narrow" style="padding:60px 18px;text-align:center;"><div class="card"><h2>رابط المساهمة غير صالح</h2><a href="#/" class="btn btn-primary" data-nav="/">الرئيسية</a></div></main>`;
      bindNavLinks(appEl);
      return;
    }
    // Reuse recipient wall with composer opened!
    navigate('/gift/' + gift.slug + (sharedData ? '?d=' + sharedData : ''));
  }

  // ========== 6. SITE ADMIN VISUAL BUILDER ==========
  async function renderAdmin(token) {
    if (token !== getAdminSecret()) {
      appEl.innerHTML = `<main class="container container-narrow" style="padding:60px 18px;text-align:center;"><div class="card"><h2>غير مصرح بالوصول</h2><a href="#/" class="btn btn-primary" data-nav="/">العودة للموقع</a></div></main>`;
      bindNavLinks(appEl);
      return;
    }
    localStorage.setItem(SITE_ADMIN_UNLOCKED_KEY, '1');
    let cfg = await sbLoadSiteConfig();
    let tab = 'canvas';
    let modal = null;
    let dragPayload = null;
    let savingCloud = false;

    async function persist(msg) {
      saveSiteConfig(cfg);
      savingCloud = true;
      render();
      try {
        await sbSaveSiteConfig(token, cfg);
        showToast((msg || 'تم الحفظ') + ' — ظهر الآن لجميع الزوار!', 'success');
      } catch (err) {
        console.warn('Site config cloud save failed:', err);
        showToast('تم الحفظ محليًا فقط (تعذر التحديث السحابي — تحقق من الاتصال أو حجم الشعار).', 'error');
      } finally {
        savingCloud = false;
        render();
      }
    }

    function render() {
      applyTheme(cfg);
      document.title = cfg.siteName + ' — محرر الأدمن المرئي';
      const gifts = getGifts();
      appEl.innerHTML = `
        <header class="topbar">
          <div class="container topbar-inner">
            <a href="#/" class="brand" data-nav="/">${brandMark(cfg, 38)}<span>${esc(cfg.siteName)} — لوحة الأدمن</span></a>
            <div class="topbar-actions">
              <button type="button" class="btn btn-secondary btn-sm" id="sync-cloud-btn" ${savingCloud ? 'disabled' : ''}>${savingCloud ? '⏳ جارٍ النشر...' : '☁️ نشر التعديلات للجميع'}</button>
              <a href="#/" class="btn btn-primary btn-sm" data-nav="/">معاينة الموقع</a>
            </div>
          </div>
        </header>
        <main class="container container-narrow" style="padding:22px 18px 60px;">
          <nav class="tabs">
            <button type="button" class="tab-btn ${tab === 'canvas' ? 'active' : ''}" data-at="canvas">🖱️ المحرر المرئي</button>
            <button type="button" class="tab-btn ${tab === 'gifts' ? 'active' : ''}" data-at="gifts">🔗 الروابط والإهداءات (${gifts.length})</button>
          </nav>

          ${tab === 'canvas' ? `
            <div class="builder-toolbar">
              <button type="button" class="btn btn-primary btn-sm" data-om="brand">🎨 الشعار والاسم والألوان</button>
              <button type="button" class="btn btn-secondary btn-sm" data-om="icons">🖼️ كل الإيموجيات والأيقونات</button>
              <button type="button" class="btn btn-secondary btn-sm" data-om="hero">✍️ الواجهة الرئيسية</button>
              <button type="button" class="btn btn-secondary btn-sm" id="add-cat">+ فئة مناسبة</button>
              <button type="button" class="btn btn-secondary btn-sm" id="add-feat">+ بوكس ميزة</button>
              <button type="button" class="btn btn-secondary btn-sm" data-om="footer">📝 التذييل</button>
            </div>
            <div class="builder-canvas">
              ${(cfg.sections || []).map((sec, idx) => `
                <div class="card" style="padding:12px;">
                  <div class="drag-block ${sec.visible === false ? 'is-hidden' : ''}" draggable="true" data-dg="${idx}" style="border:none;box-shadow:none;padding:2px;">
                    <div style="display:flex;align-items:center;gap:10px;"><span class="drag-handle">⋮⋮</span><strong>${idx + 1}. ${esc(sec.label)}</strong></div>
                    <button type="button" class="btn btn-secondary btn-sm" data-tv="${idx}">${sec.visible === false ? 'إظهار' : 'إخفاء'}</button>
                  </div>
                  ${sec.id === 'categories' ? `
                    <div class="visual-tile-grid">
                      ${(cfg.categories || []).map((cat, ci) => `
                        <button type="button" class="visual-tile ${cat.visible === false ? 'is-hidden' : ''}" data-edit-cat="${ci}">
                          <div style="font-size:1.5rem;">${renderIcon(cat.emoji, cat.iconUrl, 28)}</div>
                          <strong style="display:block;font-size:0.86rem;">${esc(cat.title)}</strong>
                        </button>
                      `).join('')}
                    </div>
                  ` : sec.id === 'features' ? `
                    <div class="visual-tile-grid">
                      ${(cfg.features || []).map((f, fi) => `
                        <button type="button" class="visual-tile ${f.visible === false ? 'is-hidden' : ''}" data-edit-feat="${fi}">
                          <div style="font-size:1.4rem;">${renderIcon(f.emoji, f.iconUrl, 26)}</div>
                          <strong style="display:block;font-size:0.84rem;">${esc(f.title)}</strong>
                        </button>
                      `).join('')}
                    </div>
                  ` : ''}
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="card" style="margin-bottom:14px;">
              <h3 style="margin-top:0;">الروابط</h3>
              <div class="field"><label>رابط الناس العادية</label><div class="link-box"><span class="link-url">${esc(baseHashUrl('/'))}</span><button type="button" class="btn btn-secondary btn-sm" data-copy="${esc(baseHashUrl('/'))}">نسخ</button></div></div>
              <div class="field"><label>رابط الأدمن السري</label><div class="link-box"><span class="link-url">${esc(baseHashUrl('/admin/' + token))}</span><button type="button" class="btn btn-secondary btn-sm" data-copy="${esc(baseHashUrl('/admin/' + token))}">نسخ</button></div></div>
            </div>
            <div class="card">
              <h3 style="margin-top:0;">الغرف والإهداءات (${gifts.length})</h3>
              ${gifts.map((g, idx) => `
                <div class="link-box">
                  <div><strong>${esc(g.recipientName)}</strong> • ${esc(g.occasion)}</div>
                  <div style="display:flex;gap:6px;">
                    <a href="#/gift/${esc(g.slug)}" class="btn btn-secondary btn-sm" data-nav="/gift/${esc(g.slug)}">عرض</a>
                    <button type="button" class="btn btn-danger btn-sm" data-dgift="${idx}">حذف</button>
                  </div>
                </div>
              `).join('') || '<p style="color:var(--text-muted);">لا توجد إهداءات بعد.</p>'}
            </div>
          `}
        </main>

        ${modal ? `
          <div class="modal-backdrop" id="am-bg"><div class="modal-card">
            <div class="modal-header"><h3>${modal.title}</h3><button type="button" class="btn btn-ghost btn-sm" id="am-x">✕</button></div>
            ${modal.kind === 'brand' ? `
              <div class="field"><label>اسم الموقع</label><input class="input" data-md="siteName" value="${esc(modal.draft.siteName)}" /></div>
              <div class="field"><label>الإيموجي</label><input class="input" data-md="logoEmoji" value="${esc(modal.draft.logoEmoji)}" style="margin-bottom:8px;" />
                <div class="emoji-picker-row">${EMOJI_CHOICES.map((e) => `<button type="button" class="emoji-pick-btn ${modal.draft.logoEmoji === e ? 'selected' : ''}" data-me="${e}">${e}</button>`).join('')}</div>
              </div>
              <div class="field"><label>رفع صورة شعار (Logo) أو رابط صورة</label>
                <input type="file" accept="image/*" id="am-logo" />
                <input class="input" style="margin-top:8px;" dir="ltr" placeholder="https://..." data-md="logoUrl" value="${esc(modal.draft.logoUrl || '')}" />
                ${modal.draft.logoUrl ? `<div style="margin-top:8px;display:flex;align-items:center;gap:8px;"><img src="${esc(modal.draft.logoUrl)}" style="width:44px;height:44px;object-fit:contain;border-radius:8px;background-image:repeating-conic-gradient(#e5e5e5 0% 25%,#ffffff 0% 50%);background-size:12px 12px;border:1px solid var(--border);padding:2px;" /><button type="button" class="btn btn-ghost btn-sm" id="am-logo-clear">إزالة الصورة</button></div>` : ''}
              </div>
              <div class="field"><label>اللون الأساسي</label><div class="swatch-row">${COLOR_SWATCHES.map((c) => `<button type="button" class="swatch ${modal.draft.accentColor === c ? 'selected' : ''}" style="background:${c}" data-ma="${c}"></button>`).join('')}</div></div>
              <div class="field"><label>الخلفية الافتراضية</label><div class="wallpaper-grid">${WALLPAPERS.map((w) => `<button type="button" class="wallpaper-option ${modal.draft.defaultWallpaper === w.id ? 'selected' : ''}" data-mw="${w.id}"><span class="wallpaper-thumb wall-bg-${w.id}"></span><span class="wallpaper-label">${w.label}</span></button>`).join('')}</div></div>
            ` : modal.kind === 'icons' ? `
              <p style="font-size:0.86rem;color:var(--text-muted);margin-top:0;">غيّر أي أيقونة في الموقع إلى <strong>إيموجي</strong> أو <strong>صورة مرفوعة</strong> (أو رابط صورة).</p>
              ${Object.keys(modal.draft.uiIcons || defaultSiteConfig().uiIcons).map((k) => {
                const entry = (modal.draft.uiIcons && modal.draft.uiIcons[k]) || { label: k, emoji: '✦', url: '' };
                return `
                  <div class="card-soft" style="margin-bottom:10px;padding:10px 12px;">
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
                      <strong>${renderIcon(entry.emoji, entry.url, 22)} ${esc(entry.label || k)}</strong>
                      ${entry.url ? `<button type="button" class="btn btn-ghost btn-sm" data-ui-clear="${k}">إزالة الصورة</button>` : ''}
                    </div>
                    <div class="grid-2">
                      <input class="input" type="text" value="${esc(entry.emoji)}" data-ui-emoji="${k}" placeholder="إيموجي" />
                      <input type="file" accept="image/*" data-ui-upload="${k}" />
                    </div>
                    <input class="input" style="margin-top:6px;" dir="ltr" type="url" value="${esc(entry.url || '')}" data-ui-url="${k}" placeholder="أو رابط صورة https://..." />
                  </div>
                `;
              }).join('')}
            ` : (modal.kind === 'category' || modal.kind === 'feature') ? `
              <div class="field"><label>الأيقونة (إيموجي)</label>
                <input class="input" data-md="emoji" value="${esc(modal.draft.emoji || '')}" style="margin-bottom:8px;" />
                <div class="emoji-picker-row">${EMOJI_CHOICES.map((e) => `<button type="button" class="emoji-pick-btn ${modal.draft.emoji === e ? 'selected' : ''}" data-item-em="${e}">${e}</button>`).join('')}</div>
              </div>
              <div class="field"><label>أو ارفع صورة للأيقونة / رابط صورة</label>
                <input type="file" accept="image/*" id="am-item-icon" />
                <input class="input" style="margin-top:8px;" dir="ltr" placeholder="https://..." data-md="iconUrl" value="${esc(modal.draft.iconUrl || '')}" />
                ${modal.draft.iconUrl ? `<div style="margin-top:6px;display:flex;align-items:center;gap:8px;"><img src="${esc(modal.draft.iconUrl)}" style="width:40px;height:40px;object-fit:contain;border-radius:8px;" /><button type="button" class="btn btn-ghost btn-sm" id="am-item-clear">إزالة الصورة</button></div>` : ''}
              </div>
              <div class="field"><label>الاسم / العنوان</label><input class="input" data-md="title" value="${esc(modal.draft.title)}" /></div>
              <div class="field"><label>الوصف</label><input class="input" data-md="${modal.kind === 'category' ? 'subtitle' : 'description'}" value="${esc(modal.kind === 'category' ? modal.draft.subtitle : modal.draft.description)}" /></div>
              <div class="switch-row"><label>ظاهر في الموقع</label><input type="checkbox" id="am-vis" ${modal.draft.visible !== false ? 'checked' : ''} /></div>
              <button type="button" class="btn btn-danger btn-sm" id="am-del-item">حذف هذا العنصر</button>
            ` : modal.kind === 'hero' ? `
              <div class="field"><label>العنوان الرئيسي</label><input class="input" data-md="heroTitle" value="${esc(modal.draft.heroTitle)}" /></div>
              <div class="field"><label>الوصف</label><textarea class="textarea" data-md="heroSubtitle">${esc(modal.draft.heroSubtitle)}</textarea></div>
              <div class="field"><label>نص الزر الأساسي</label><input class="input" data-md="heroCtaText" value="${esc(modal.draft.heroCtaText)}" /></div>
            ` : `
              <div class="field"><label>نص التذييل</label><input class="input" data-md="footerText" value="${esc(modal.draft.footerText)}" /></div>
            `}
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
              <button type="button" class="btn btn-secondary btn-sm" id="am-cancel">إلغاء</button>
              <button type="button" class="btn btn-primary btn-sm" id="am-save">حفظ وتطبيق</button>
            </div>
          </div></div>
        ` : ''}
      `;

      bindNavLinks(appEl);
      appEl.querySelectorAll('[data-at]').forEach((b) => b.addEventListener('click', () => { tab = b.getAttribute('data-at'); render(); }));
      appEl.querySelector('#sync-cloud-btn')?.addEventListener('click', () => persist('تم نشر جميع تعديلات الأدمن'));
      appEl.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => copyText(b.getAttribute('data-copy'))));
      appEl.querySelectorAll('[data-tv]').forEach((b) => b.addEventListener('click', () => {
        const s = cfg.sections[Number(b.getAttribute('data-tv'))];
        s.visible = s.visible === false;
        persist('تم تحديث ظهور القسم');
      }));
      appEl.querySelectorAll('[data-dg]').forEach((el) => {
        el.addEventListener('dragstart', () => { dragPayload = Number(el.getAttribute('data-dg')); });
        el.addEventListener('dragover', (e) => e.preventDefault());
        el.addEventListener('drop', (e) => {
          e.preventDefault();
          const to = Number(el.getAttribute('data-dg'));
          if (dragPayload === null || dragPayload === to) return;
          const [m] = cfg.sections.splice(dragPayload, 1);
          cfg.sections.splice(to, 0, m);
          dragPayload = null;
          persist('تم إعادة ترتيب الأقسام');
        });
      });
      appEl.querySelectorAll('[data-om]').forEach((b) => b.addEventListener('click', () => {
        const kind = b.getAttribute('data-om');
        const titles = { brand: '🎨 الشعار والاسم والألوان', icons: '🖼️ كل الإيموجيات والأيقونات', hero: '✍️ الواجهة الرئيسية', footer: '📝 التذييل' };
        const draft = kind === 'icons'
          ? { uiIcons: JSON.parse(JSON.stringify(cfg.uiIcons || defaultSiteConfig().uiIcons)) }
          : { ...cfg };
        modal = { kind, title: titles[kind] || 'تعديل', draft };
        render();
      }));
      appEl.querySelectorAll('[data-edit-cat]').forEach((b) => b.addEventListener('click', () => {
        const idx = Number(b.getAttribute('data-edit-cat'));
        modal = { kind: 'category', index: idx, title: 'تعديل أيقونة وبيانات الفئة', draft: { ...cfg.categories[idx] } };
        render();
      }));
      appEl.querySelectorAll('[data-edit-feat]').forEach((b) => b.addEventListener('click', () => {
        const idx = Number(b.getAttribute('data-edit-feat'));
        modal = { kind: 'feature', index: idx, title: 'تعديل أيقونة وبيانات الميزة', draft: { ...cfg.features[idx] } };
        render();
      }));
      appEl.querySelector('#add-cat')?.addEventListener('click', () => {
        cfg.categories.push({ id: 'cat_' + makeToken(4), occasion: 'مناسبة جديدة', emoji: '🎁', iconUrl: '', title: 'مناسبة جديدة', subtitle: 'وصف قصير', visible: true });
        persist('تمت إضافة فئة جديدة');
      });
      appEl.querySelector('#add-feat')?.addEventListener('click', () => {
        if (!Array.isArray(cfg.features)) cfg.features = [];
        cfg.features.push({ id: 'feat_' + makeToken(4), emoji: '✨', iconUrl: '', title: 'ميزة جديدة', description: 'وصف الميزة', visible: true });
        persist('تمت إضافة بوكس ميزة جديد');
      });
      appEl.querySelectorAll('[data-dgift]').forEach((b) => b.addEventListener('click', () => {
        const list = getGifts();
        list.splice(Number(b.getAttribute('data-dgift')), 1);
        saveGifts(list);
        showToast('تم حذف الإهداء.', 'success');
        render();
      }));

      if (modal) {
        appEl.querySelector('#am-x')?.addEventListener('click', () => { modal = null; render(); });
        appEl.querySelector('#am-cancel')?.addEventListener('click', () => { modal = null; render(); });
        appEl.querySelectorAll('[data-md]').forEach((el) => el.addEventListener('input', () => { modal.draft[el.getAttribute('data-md')] = el.value; }));
        appEl.querySelectorAll('[data-me]').forEach((b) => b.addEventListener('click', () => { modal.draft.logoEmoji = b.getAttribute('data-me'); render(); }));
        appEl.querySelectorAll('[data-ma]').forEach((b) => b.addEventListener('click', () => { modal.draft.accentColor = b.getAttribute('data-ma'); render(); }));
        appEl.querySelectorAll('[data-mw]').forEach((b) => b.addEventListener('click', () => { modal.draft.defaultWallpaper = b.getAttribute('data-mw'); render(); }));
        appEl.querySelector('#am-logo')?.addEventListener('change', async (e) => {
          try { modal.draft.logoUrl = await readFileAsDataUrl(e.target.files[0]); showToast('تم رفع الشعار.', 'success'); render(); }
          catch (err) { showToast(err.message, 'error'); }
        });
        appEl.querySelector('#am-logo-clear')?.addEventListener('click', () => { modal.draft.logoUrl = ''; render(); });
        appEl.querySelectorAll('[data-item-em]').forEach((b) => b.addEventListener('click', () => { modal.draft.emoji = b.getAttribute('data-item-em'); modal.draft.iconUrl = ''; render(); }));
        appEl.querySelector('#am-item-icon')?.addEventListener('change', async (e) => {
          try { modal.draft.iconUrl = await readFileAsDataUrl(e.target.files[0]); showToast('تم رفع الأيقونة.', 'success'); render(); }
          catch (err) { showToast(err.message, 'error'); }
        });
        appEl.querySelector('#am-item-clear')?.addEventListener('click', () => { modal.draft.iconUrl = ''; render(); });
        appEl.querySelector('#am-vis')?.addEventListener('change', (e) => { modal.draft.visible = e.target.checked; });
        appEl.querySelector('#am-del-item')?.addEventListener('click', () => {
          if (modal.kind === 'category') cfg.categories.splice(modal.index, 1);
          if (modal.kind === 'feature') cfg.features.splice(modal.index, 1);
          modal = null;
          persist('تم حذف العنصر');
        });
        appEl.querySelectorAll('[data-ui-emoji]').forEach((el) => el.addEventListener('input', () => {
          modal.draft.uiIcons[el.getAttribute('data-ui-emoji')].emoji = el.value;
        }));
        appEl.querySelectorAll('[data-ui-url]').forEach((el) => el.addEventListener('input', () => {
          modal.draft.uiIcons[el.getAttribute('data-ui-url')].url = el.value;
        }));
        appEl.querySelectorAll('[data-ui-clear]').forEach((b) => b.addEventListener('click', () => {
          modal.draft.uiIcons[b.getAttribute('data-ui-clear')].url = '';
          render();
        }));
        appEl.querySelectorAll('[data-ui-upload]').forEach((el) => el.addEventListener('change', async () => {
          const k = el.getAttribute('data-ui-upload');
          try { modal.draft.uiIcons[k].url = await readFileAsDataUrl(el.files[0]); showToast('تم رفع الأيقونة.', 'success'); render(); }
          catch (err) { showToast(err.message, 'error'); }
        }));
        appEl.querySelector('#am-save')?.addEventListener('click', () => {
          if (modal.kind === 'category') {
            modal.draft.occasion = modal.draft.title || modal.draft.occasion;
            cfg.categories[modal.index] = modal.draft;
          } else if (modal.kind === 'feature') {
            cfg.features[modal.index] = modal.draft;
          } else if (modal.kind === 'icons') {
            cfg.uiIcons = modal.draft.uiIcons;
          } else {
            cfg = { ...cfg, ...modal.draft };
          }
          modal = null;
          persist('تم الحفظ وتحديث جميع الأيقونات!');
        });
      }
    }
    render();
  }

  function route() {
    cleanup();
    const { path, params } = parseHash();
    if (path === '/' || path === '') return renderLanding();
    if (path === '/rooms') return renderRooms(params.get('occasion') || '');
    if (path === '/create') return renderCreator(null, params.get('occasion') || '');
    let m = path.match(/^\/manage\/([^/]+)$/);
    if (m) return renderCreator(decodeURIComponent(m[1]), '');
    m = path.match(/^\/contribute\/([^/]+)$/);
    if (m) return renderContributor(decodeURIComponent(m[1]), params.get('d') || '');
    m = path.match(/^\/gift\/([^/]+)$/);
    if (m) return renderRecipient(decodeURIComponent(m[1]), params.get('present') || '', params.get('d') || '');
    m = path.match(/^\/admin\/([^/]+)$/);
    if (m) return renderAdmin(decodeURIComponent(m[1]));
    return renderLanding();
  }

  window.addEventListener('hashchange', route);
  route();
})();

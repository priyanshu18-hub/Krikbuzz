/* Krikbuzz Live — Real-time WebSocket & REST integration for Stitch UI pages */
(() => {
  const MATCH_ID = 'demo';
  const TOKEN_KEY = 'kb_token';
  const USER_KEY = 'kb_user';
  const LAST_SEQ_KEY = 'kb_last_seq';

  const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
  const getUser = () => {
    try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; }
  };
  const setAuth = (token, user) => {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  };
  const clearAuth = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  };

  let lastSeq = Number(localStorage.getItem(LAST_SEQ_KEY) || '0');
  let latestScoreboard = null;
  let ws = null;
  let reconnectTimer = null;

  function saveSeq(seq) {
    if (seq > lastSeq) {
      lastSeq = seq;
      localStorage.setItem(LAST_SEQ_KEY, String(seq));
    }
  }

  async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(path, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // --- Toast notification (matches Stitch dark theme) ---
  function toast(msg, kind = 'info') {
    let el = document.getElementById('kb-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'kb-toast';
      el.className = 'fixed top-4 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full text-sm font-label shadow-lg border transition-opacity duration-200 pointer-events-none';
      document.body.appendChild(el);
    }
    const styles = {
      ok: 'bg-[#003918] border-[#00E676] text-[#75FF9E]',
      error: 'bg-[#930015] border-[#FF5353] text-[#FFDAD7]',
      info: 'bg-[#262A36] border-[#2C303C] text-white',
    };
    el.className = `fixed top-4 left-1/2 -translate-x-1/2 z-[100] px-4 py-2 rounded-full text-sm font-label shadow-lg border transition-opacity duration-200 ${styles[kind] || styles.info}`;
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 3200);
  }

  // --- Auth Modal (only shown when user clicks sign in or submits protected action) ---
  function openAuthModal(onSuccess) {
    let modal = document.getElementById('kb-auth-modal');
    if (modal) modal.remove();
    modal = document.createElement('div');
    modal.id = 'kb-auth-modal';
    modal.className = 'fixed inset-0 z-[90] bg-black/70 flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="w-full max-w-sm rounded-lg bg-[#1B1F2B] border border-[#2C303C] p-5 shadow-2xl text-white">
        <div class="flex items-center justify-between mb-4">
          <h2 class="font-headline text-xl">Krikbuzz Live Account</h2>
          <button id="kb-auth-close" class="text-[#A7ABBA] hover:text-white text-xl leading-none">&times;</button>
        </div>
        <div class="flex gap-2 mb-4">
          <button id="kb-tab-login" class="flex-1 py-2 rounded-full text-sm font-label bg-[#00E676] text-[#003918]">Sign In</button>
          <button id="kb-tab-signup" class="flex-1 py-2 rounded-full text-sm font-label bg-[#262A36] text-white">Sign Up</button>
        </div>
        <form id="kb-auth-form" class="flex flex-col gap-3">
          <input id="kb-name" type="text" placeholder="Display Name" class="hidden w-full rounded-md bg-[#171B27] border border-[#2C303C] px-3 py-2 text-sm text-white placeholder-[#A7ABBA]" />
          <input id="kb-email" type="email" required placeholder="Email (e.g. fan@krikbuzz.live)" class="w-full rounded-md bg-[#171B27] border border-[#2C303C] px-3 py-2 text-sm text-white placeholder-[#A7ABBA]" />
          <input id="kb-password" type="password" required placeholder="Password" class="w-full rounded-md bg-[#171B27] border border-[#2C303C] px-3 py-2 text-sm text-white placeholder-[#A7ABBA]" />
          <p id="kb-auth-err" class="hidden text-xs text-[#FF5353]"></p>
          <button type="submit" class="w-full py-2.5 rounded-full bg-[#00E676] text-[#003918] font-label text-sm font-semibold">Continue</button>
          <p class="text-[11px] text-[#A7ABBA] text-center">Demo fan: aarav@krikbuzz.live / fan123</p>
        </form>
      </div>
    `;
    document.body.appendChild(modal);

    let mode = 'login';
    const nameEl = modal.querySelector('#kb-name');
    const tabLogin = modal.querySelector('#kb-tab-login');
    const tabSignup = modal.querySelector('#kb-tab-signup');
    const errEl = modal.querySelector('#kb-auth-err');

    const setMode = (m) => {
      mode = m;
      nameEl.classList.toggle('hidden', m === 'login');
      nameEl.required = m === 'signup';
      tabLogin.className = `flex-1 py-2 rounded-full text-sm font-label ${m === 'login' ? 'bg-[#00E676] text-[#003918]' : 'bg-[#262A36] text-white'}`;
      tabSignup.className = `flex-1 py-2 rounded-full text-sm font-label ${m === 'signup' ? 'bg-[#00E676] text-[#003918]' : 'bg-[#262A36] text-white'}`;
      errEl.classList.add('hidden');
    };
    tabLogin.onclick = () => setMode('login');
    tabSignup.onclick = () => setMode('signup');
    modal.querySelector('#kb-auth-close').onclick = () => modal.remove();

    modal.querySelector('#kb-auth-form').onsubmit = async (e) => {
      e.preventDefault();
      errEl.classList.add('hidden');
      try {
        const email = modal.querySelector('#kb-email').value.trim();
        const password = modal.querySelector('#kb-password').value;
        const body = mode === 'signup'
          ? { email, password, name: nameEl.value.trim() }
          : { email, password };
        const data = await api(mode === 'signup' ? '/api/auth/signup' : '/api/auth/login', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        setAuth(data.token, data.user);
        modal.remove();
        toast(`Welcome, ${data.user.name}!`, 'ok');
        if (onSuccess) onSuccess(data.user);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      }
    };
  }

  // --- Shared Scoreboard Updater (for index.html) ---
  const TEAM_COLORS = {
    IND: '#38BDF8',
    AUS: '#FFC400',
    ENG: '#3B82F6',
    PAK: '#10B981',
    SA: '#22C55E',
    NZ: '#CBD5E1',
    SL: '#2563EB',
    WI: '#E11D48',
    BAN: '#059669',
    AFG: '#0EA5E9',
  };

  function applyTeamTheme(match) {
    if (!match) return;
    const c1 = TEAM_COLORS[(match.teamA?.code || '').toUpperCase()] || '#00E676';
    const c2 = TEAM_COLORS[(match.teamB?.code || '').toUpperCase()] || '#FFC400';
    document.documentElement.style.setProperty('--team-primary', c1);
    document.documentElement.style.setProperty('--team-secondary', c2);
    let styleEl = document.getElementById('kb-team-theme');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'kb-team-theme';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `
      .text-primary-container { color: ${c1} !important; }
      .bg-primary-container { background-color: ${c1} !important; color: #080D18 !important; }
      .border-primary-container { border-color: ${c1} !important; }
      .hover\\:bg-primary:hover { background-color: ${c2} !important; color: #080D18 !important; }
      .hover\\:text-primary:hover { color: ${c1} !important; }
      .hover\\:border-primary:hover { border-color: ${c1} !important; }
      .hover\\:border-primary-container:hover { border-color: ${c1} !important; }
      .text-secondary-container { color: ${c2} !important; }
      .bg-secondary-container { background-color: ${c2} !important; color: #080D18 !important; }
      .border-secondary-container { border-color: ${c2} !important; }
      #panel-innings-1 tbody tr:not(:last-child) td:first-child { color: #FFC400 !important; }
      #panel-innings-1 tbody tr td:not(:first-child) { color: #F0F6FC !important; }
      #panel-innings-2 tbody tr td:first-child { color: #38BDF8 !important; }
      #panel-innings-2 tbody tr td:not(:first-child) { color: #F0F6FC !important; }
      svg line[stroke="#00E676"] { stroke: ${c1} !important; }
      svg circle[fill="#00E676"] { fill: ${c1} !important; }
    `;
    try { localStorage.setItem('kb_team_theme', JSON.stringify({ c1, c2 })); } catch {}
  }

  // Apply cached/default team theme immediately to prevent green-to-team color flash
  (function applyInitialTeamTheme() {
    let c1 = '#38BDF8';
    let c2 = '#FFC400';
    try {
      const saved = JSON.parse(localStorage.getItem('kb_team_theme') || 'null');
      if (saved && saved.c1 && saved.c2) { c1 = saved.c1; c2 = saved.c2; }
    } catch {}
    applyTeamTheme({ teamA: { code: '' }, teamB: { code: '' } });
    const styleEl = document.getElementById('kb-team-theme');
    if (styleEl) {
      document.documentElement.style.setProperty('--team-primary', c1);
      document.documentElement.style.setProperty('--team-secondary', c2);
      styleEl.textContent = styleEl.textContent
        .replace(/#00E676/g, c1)
        .replace(/#FFC400/g, c2);
    }
  })();

  let currentCycle = null;

  function updateScoreboardUI(sb) {
    if (!sb) return;
    if (sb.cycle && currentCycle !== null && sb.cycle !== currentCycle) {
      const feed = document.querySelector('[role="feed"]');
      if (feed) feed.innerHTML = '';
    }
    if (sb.cycle) currentCycle = sb.cycle;
    latestScoreboard = sb;

    // Update header score badge across all pages
    document.querySelectorAll('header span').forEach((s) => {
      if (/IND\s+\d+\/\d+\s+\([\d.]+(\s+ov)?\)/.test(s.textContent)) {
        s.textContent = `IND ${sb.runs}/${sb.wickets} (${sb.overs} ov)`;
      }
    });

    // Update big score h1
    const h1 = document.querySelector('h1[data-component-variant="display"]');
    if (h1) h1.textContent = `${sb.runs}/${sb.wickets}`;

    // Update overs label
    document.querySelectorAll('span').forEach((s) => {
      const t = s.textContent.trim();
      if (t.startsWith('overs ')) s.textContent = `overs ${sb.overs}`;
      if (t.startsWith('OV ')) s.textContent = `OV ${sb.activeOverNumber}`;
      if (/^(OPEN FOR OVER|LOCKED\s*[–-]\s*Over)\s+\d+/i.test(t)) {
        const isInProgress = (sb.ballsInCurrentOver || 0) > 0;
        s.textContent = isInProgress
          ? `LOCKED – Over ${sb.activeOverNumber} in progress`
          : `OPEN FOR OVER ${sb.activeOverNumber}`;
      }
    });
    if (location.pathname.includes('predictions')) {
      const h1Pred = document.querySelector('main h1');
      if (h1Pred && /Runs in Over \d+\?/i.test(h1Pred.textContent)) {
        h1Pred.textContent = `Runs in Over ${sb.activeOverNumber}?`;
      }
      const isInProgress = (sb.ballsInCurrentOver || 0) > 0;
      const timerEl = document.getElementById('lock-timer');
      const lockBtn = document.getElementById('lock-btn');
      if (timerEl && isInProgress) {
        timerEl.textContent = 'Locked';
      }
      if (lockBtn && isInProgress) {
        lockBtn.disabled = true;
        lockBtn.classList.add('bg-surface-container-highest', 'text-on-surface-muted', 'cursor-not-allowed');
      }
      if (typeof window._kbRefreshPredictions === 'function') {
        window._kbRefreshPredictions(sb.activeOverNumber);
      }
    }

    // Update CRR, RRR, P'ship in 3-col grid
    const grids = document.querySelectorAll('.grid-cols-3 > div');
    grids.forEach((cell) => {
      const label = cell.querySelector('span:first-child')?.textContent?.trim();
      const val = cell.querySelector('span:last-child');
      if (!label || !val) return;
      if (label === 'CRR') val.textContent = sb.crr;
      if (label === 'RRR') val.textContent = sb.rrr;
      if (label === "P'ship") val.textContent = `${sb.partnershipRuns} (${sb.partnershipBalls})`;
    });

    // Update batsmen line
    const sub = document.querySelector('main span.font-label');
    if (sub && (sub.textContent.includes('*') || sub.dataset.kbBatsmen === '1')) {
      sub.dataset.kbBatsmen = '1';
      sub.textContent = `${sb.striker} • ${sb.nonStriker} vs ${sb.currentBowler}`;
    }

    // Update over progress circles and over run total (only in header, never in #kb-live-lb)
    const overBar = document.querySelector('header .bg-surface-container-low.rounded-md.px-gutter-md');
    if (overBar) {
      const ballsWrap = overBar.querySelector('div.flex.items-center');
      const totalSpan = overBar.querySelector(':scope > span:last-child');
      if (totalSpan && Array.isArray(sb.currentOverBalls)) {
        const overRuns = sb.currentOverBalls.reduce((sum, b) => sum + Number(b.runs || 0), 0);
        totalSpan.textContent = `${overRuns} runs`;
      }
      if (ballsWrap && Array.isArray(sb.currentOverBalls)) {
        ballsWrap.innerHTML = '';
        for (let i = 0; i < 6; i++) {
          const b = sb.currentOverBalls[i];
          const dot = document.createElement('span');
          if (b) {
            const isSix = b.runs === 6;
            const isFour = b.runs === 4;
            const isW = b.isWicket;
            dot.className = `inline-flex items-center justify-center w-6 h-6 rounded-full font-mono text-mono-sm tabular-nums ${
              isW
                ? 'bg-[#FF5353] text-white'
                : isSix
                ? 'bg-secondary-container text-on-secondary-container'
                : isFour
                ? 'bg-primary-container text-on-primary-container'
                : 'bg-surface-container-highest text-on-surface'
            }`;
            dot.textContent = isW ? 'W' : String(b.runs);
          } else {
            dot.className = 'inline-flex items-center justify-center w-6 h-6 rounded-full border border-dashed border-outline-variant text-on-surface-muted font-mono text-mono-sm';
          }
          ballsWrap.appendChild(dot);
        }
      }
    }
  }

  // --- Ball Card Builder (matches Stitch live_match_centre exact styles) ---
  function createBallArticle(ball, isLatest = false) {
    const art = document.createElement('article');
    art.dataset.seq = String(ball.seq);

    if (ball.isWicket) {
      art.className = 'rounded-md bg-error-container border border-wicket-red p-gutter-md flex items-center gap-gutter-md';
      art.innerHTML = `
        <div class="flex flex-col items-center shrink-0 w-11">
          <span class="font-mono text-mono-md text-on-error-container tabular-nums">${ball.overLabel}</span>
          ${isLatest ? '<span class="inline-flex items-center gap-gutter-xs font-label text-label-sm text-on-error-container uppercase"><span class="w-1.5 h-1.5 rounded-full bg-wicket-red animate-live-dot"></span>NOW</span>' : ''}
        </div>
        <span class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-wicket-red text-surface-container-lowest font-headline text-headline-md shrink-0">W</span>
        <div class="flex-1 min-w-0 flex flex-col gap-gutter-xs">
          <p class="font-title text-title-md text-on-error-container">${ball.wicketText || ball.batsman + ' out'}</p>
          <p class="font-body text-body-md text-on-error-container text-pretty">${ball.commentary}</p>
        </div>`;
    } else if (ball.runs === 6) {
      art.className = `rounded-md bg-surface-container${isLatest ? '' : '-low'} border border-secondary-container p-gutter-md flex items-center gap-gutter-md`;
      art.innerHTML = `
        <div class="flex flex-col items-center shrink-0 w-11">
          <span class="font-mono text-mono-md text-secondary-container tabular-nums">${ball.overLabel}</span>
          ${isLatest ? '<span class="inline-flex items-center gap-gutter-xs font-label text-label-sm text-secondary-container uppercase"><span class="w-1.5 h-1.5 rounded-full bg-secondary-container animate-live-dot"></span>NOW</span>' : ''}
        </div>
        <span class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-secondary-container text-on-secondary-container font-headline text-headline-md shrink-0 tabular-nums">6</span>
        <div class="flex-1 min-w-0 flex flex-col gap-gutter-xs">
          <p class="font-title text-title-md text-on-surface">${ball.batsman} • ${ball.bowler}</p>
          <p class="font-body text-body-md text-on-surface-muted text-pretty">${ball.commentary}</p>
        </div>`;
    } else if (ball.runs === 4) {
      art.className = `rounded-md bg-surface-container${isLatest ? '' : '-low'} border ${isLatest ? 'border-primary-container' : 'border-outline-variant'} p-gutter-md flex items-center gap-gutter-md`;
      art.innerHTML = `
        <div class="flex flex-col items-center shrink-0 w-11">
          <span class="font-mono text-mono-md ${isLatest ? 'text-primary-container' : 'text-on-surface-muted'} tabular-nums">${ball.overLabel}</span>
          ${isLatest ? '<span class="inline-flex items-center gap-gutter-xs font-label text-label-sm text-primary-container uppercase"><span class="w-1.5 h-1.5 rounded-full bg-primary-container animate-live-dot"></span>NOW</span>' : ''}
        </div>
        <span class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-primary-container text-on-primary-container font-headline text-headline-md shrink-0 tabular-nums">4</span>
        <div class="flex-1 min-w-0 flex flex-col gap-gutter-xs">
          <p class="font-title text-title-md text-on-surface">${ball.batsman} • ${ball.bowler}</p>
          <p class="font-body text-body-md text-on-surface-muted text-pretty">${ball.commentary}</p>
        </div>`;
    } else {
      art.className = `rounded-md bg-surface-container${isLatest ? '' : '-low'} border ${isLatest ? 'border-primary-container' : 'border-outline-variant'} p-gutter-md flex items-center gap-gutter-md`;
      art.innerHTML = `
        <div class="flex flex-col items-center shrink-0 w-11">
          <span class="font-mono text-mono-md ${isLatest ? 'text-primary-container' : 'text-on-surface-muted'} tabular-nums">${ball.overLabel}</span>
          ${isLatest ? '<span class="inline-flex items-center gap-gutter-xs font-label text-label-sm text-primary-container uppercase"><span class="w-1.5 h-1.5 rounded-full bg-primary-container animate-live-dot"></span>NOW</span>' : ''}
        </div>
        <span class="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-highest ${ball.runs === 0 ? 'text-on-surface-muted' : 'text-on-surface'} font-headline text-headline-md shrink-0 tabular-nums">${ball.runs}</span>
        <div class="flex-1 min-w-0 flex flex-col gap-gutter-xs">
          <p class="font-title text-title-md text-on-surface">${ball.batsman} • ${ball.bowler}</p>
          <p class="font-body text-body-md text-on-surface-muted text-pretty">${ball.commentary}</p>
        </div>`;
    }
    return art;
  }

  function appendBallToFeed(ball) {
    const feed = document.querySelector('[role="feed"]');
    if (!feed) return;
    if (feed.querySelector(`article[data-seq="${ball.seq}"]`)) return;

    // Remove NOW badge from previous top card
    feed.querySelectorAll('article span').forEach((s) => {
      if (s.textContent.trim() === 'NOW') s.remove();
    });

    const el = createBallArticle(ball, true);
    feed.prepend(el);

    // Keep latest 30 balls visible
    while (feed.children.length > 30) {
      feed.lastElementChild.remove();
    }
  }

  // --- Predictions Page Wireup ---
  function initPredictionsPage() {
    const bucketButtons = Array.from(document.querySelectorAll('.bucket-btn, button')).filter((b) =>
      ['0–5', '0-5', '6–10', '6-10', '11+'].some((k) => b.textContent.includes(k))
    );
    const submitBtn =
      document.getElementById('lock-btn') ||
      Array.from(document.querySelectorAll('button')).find((b) =>
        /lock pick|lock prediction|submit|confirm/i.test(b.textContent)
      );
    const summaryEl = document.getElementById('selected-summary');
    const ptsMap = { '0-5': '+10 pts', '6-10': '+10 pts', '11+': '+10 pts' };
    let selectedBucket = '6-10';
    let isSubmitting = false;
    let lockedOver = null;

    function applySelectionUI(bucket) {
      selectedBucket = bucket;
      bucketButtons.forEach((b) => {
        const bBucket = b.getAttribute('data-bucket') || '';
        const match =
          bBucket === bucket ||
          (bucket === '0-5' && (b.textContent.includes('0–5') || b.textContent.includes('0-5'))) ||
          (bucket === '6-10' && (b.textContent.includes('6–10') || b.textContent.includes('6-10'))) ||
          (bucket === '11+' && b.textContent.includes('11+'));
        b.classList.toggle('bg-surface-container-high', match);
        b.classList.toggle('border-2', match);
        b.classList.toggle('border-primary-container', match);
        b.classList.toggle('bg-surface-container-low', !match);
        b.classList.toggle('border', !match);
        b.classList.toggle('border-outline-variant', !match);
      });
      if (summaryEl && lockedOver === null) {
        summaryEl.textContent = `Selected: ${selectedBucket} runs (${ptsMap[selectedBucket] || ''})`;
      }
    }

    function applyLockedUI(over, bucket) {
      lockedOver = over;
      applySelectionUI(bucket);
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.classList.remove('bg-primary-container', 'text-on-primary-container', 'hover:bg-primary');
        submitBtn.classList.add('bg-surface-container-highest', 'text-on-surface-muted', 'cursor-not-allowed');
        const span = submitBtn.querySelector('span');
        if (span) span.textContent = `Locked (${bucket})`;
        else submitBtn.textContent = `Locked (${bucket})`;
      }
      if (summaryEl) {
        summaryEl.textContent = `Locked in for Over ${over}: ${bucket} runs`;
      }
    }

    async function restorePrediction() {
      if (!getToken()) return;
      try {
        const preds = await api(`/api/matches/${MATCH_ID}/predictions`);
        const currentOver = latestScoreboard ? latestScoreboard.activeOverNumber + 1 : null;
        const matchPred =
          (currentOver && preds.find((p) => p.over === currentOver)) ||
          preds[preds.length - 1];
        if (matchPred) {
          applyLockedUI(matchPred.over, matchPred.bucket);
        }
        // Render user's predictions in Recent Overs section
        const recentHeading = Array.from(document.querySelectorAll('h2')).find((h) => /recent overs/i.test(h.textContent));
        const recentList = recentHeading ? recentHeading.parentElement?.nextElementSibling : null;
        if (recentList && Array.isArray(preds)) {
          if (preds.length === 0) {
            recentList.innerHTML = '<p class="text-xs text-on-surface-muted py-2">No recent overs predicted yet. Lock your first pick above!</p>';
          } else {
            const scored = preds.filter((p) => p.scored);
            const hits = scored.filter((p) => p.points > 0).length;
            const accBadge = recentHeading.parentElement?.querySelector('span');
            if (accBadge && scored.length > 0) {
              accBadge.textContent = `${hits}/${scored.length} Correct`;
            }
            recentList.innerHTML = preds
              .slice()
              .sort((a, b) => b.over - a.over)
              .slice(0, 6)
              .map((p) => {
                const isExact = p.points >= 10;
                const isAdj = p.points > 0 && p.points < 10;
                const ptsColor = isExact
                  ? 'text-[#00E676]'
                  : isAdj
                  ? 'text-[#FFC400]'
                  : 'text-on-surface-muted';
                const statusBadge = p.scored
                  ? `<span class="font-mono text-mono-sm ${ptsColor}">+${p.points} pts</span>`
                  : `<span class="font-mono text-mono-sm text-secondary-container">Locked</span>`;
                const actualText = p.scored && p.actualRuns !== undefined ? ` → Actual ${p.actualRuns}` : '';
                return `<div class="rounded-md bg-surface-container border border-outline-variant px-gutter-md py-gutter-sm flex items-center justify-between">
                  <div class="flex items-center gap-gutter-sm">
                    <span class="font-mono text-mono-sm text-on-surface-muted">Over ${p.over} • Picked ${p.bucket}${actualText}</span>
                  </div>
                  ${statusBadge}
                </div>`;
              })
              .join('');
          }
        }
      } catch {
        // Ignore if unauthenticated or no predictions yet
      }
    }

    bucketButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (lockedOver !== null || isSubmitting) return;
        const t = btn.textContent;
        let bucket = btn.getAttribute('data-bucket') || selectedBucket;
        if (t.includes('0–5') || t.includes('0-5')) bucket = '0-5';
        else if (t.includes('6–10') || t.includes('6-10')) bucket = '6-10';
        else if (t.includes('11+')) bucket = '11+';
        applySelectionUI(bucket);
      });
    });

    if (submitBtn) {
      submitBtn.addEventListener('click', async (e) => {
        e.preventDefault();
        if (isSubmitting || lockedOver !== null) return;
        const doSubmit = async () => {
          isSubmitting = true;
          submitBtn.disabled = true;
          const over = latestScoreboard ? latestScoreboard.activeOverNumber + 1 : 1;
          const innings = latestScoreboard ? latestScoreboard.innings : 2;
          try {
            await api(`/api/matches/${MATCH_ID}/predictions`, {
              method: 'POST',
              body: JSON.stringify({ innings, over, bucket: selectedBucket }),
            });
            applyLockedUI(over, selectedBucket);
            toast(`Prediction locked for Over ${over}: ${selectedBucket} runs!`, 'ok');
          } catch (err) {
            submitBtn.disabled = false;
            toast(err.message || 'Failed to lock prediction', 'error');
          } finally {
            isSubmitting = false;
          }
        };
        if (!getToken()) openAuthModal(doSubmit);
        else await doSubmit();
      });
    }

    let lastRefreshedOver = null;
    window._kbRefreshPredictions = (overNum) => {
      if (overNum !== lastRefreshedOver) {
        lastRefreshedOver = overNum;
        lockedOver = null;
        if (submitBtn && (!latestScoreboard || (latestScoreboard.ballsInCurrentOver || 0) === 0)) {
          submitBtn.disabled = false;
          submitBtn.classList.remove('bg-surface-container-highest', 'text-on-surface-muted', 'cursor-not-allowed');
          submitBtn.classList.add('bg-primary-container', 'text-on-primary-container');
          const span = submitBtn.querySelector('span');
          if (span) span.textContent = 'Lock Pick';
        }
        restorePrediction();
      }
    };

    restorePrediction();

    // Live countdown timer for #lock-timer on predictions page (ticks down 1s per second, resets on new over)
    const timerEl = document.getElementById('lock-timer');
    if (timerEl) {
      let secs = 18;
      let lastOver = latestScoreboard ? latestScoreboard.activeOverNumber : null;
      setInterval(() => {
        const curOver = latestScoreboard ? latestScoreboard.activeOverNumber : null;
        if (curOver !== null && curOver !== lastOver) {
          lastOver = curOver;
          secs = 18;
        } else if (secs > 0) {
          secs -= 1;
        }
        timerEl.textContent = `00:${secs < 10 ? '0' + secs : secs}`;
      }, 1000);
    }
  }

  // --- Leaderboard Page Wireup ---
  async function renderLeaderboard(rows) {
    if (!rows || !location.pathname.includes('leaderboard')) return;
    const list = document.querySelector('main');
    if (!list) return;
    let liveWrap = document.getElementById('kb-live-lb');
    if (!liveWrap) {
      liveWrap = document.createElement('section');
      liveWrap.id = 'kb-live-lb';
      liveWrap.className = 'rounded-lg bg-surface-container border border-outline-variant p-gutter-lg flex flex-col gap-gutter-sm';
      list.innerHTML = '';
      list.prepend(liveWrap);
    }
    liveWrap.innerHTML = `
      <div class="flex items-center justify-between mb-1">
        <span class="font-label text-label-sm text-primary-container uppercase tracking-wider">Live Standings</span>
        <span class="font-mono text-mono-sm text-on-surface-muted">${rows.length} fans</span>
      </div>
      ${rows.map((r) => `
        <div class="flex items-center justify-between rounded-md bg-surface-container-low border border-outline-variant px-gutter-md py-gutter-sm">
          <div class="flex items-center gap-gutter-sm">
            <span class="font-mono text-mono-md ${r.rank === 1 ? 'text-secondary-container' : 'text-on-surface-muted'} w-6">#${r.rank}</span>
            <span class="font-title text-title-md text-on-surface">${r.name}</span>
          </div>
          <span class="font-mono text-mono-md text-primary-container tabular-nums">${r.points} pts</span>
        </div>
      `).join('')}
    `;
  }

  // --- Chat Page Wireup ---
  function initChatPage() {
    const form = document.querySelector('form') || document.querySelector('footer');
    const input = document.querySelector('input[type="text"], textarea');
    const sendBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.type === 'submit' || /send/i.test(b.textContent) || b.innerHTML.includes('send')
    );

    let chatErrorEl = document.getElementById('chat-error');
    if (!chatErrorEl && form && form.parentNode) {
      chatErrorEl = document.createElement('div');
      chatErrorEl.id = 'chat-error';
      chatErrorEl.className = 'text-xs text-rose-400 px-3 pt-1 hidden';
      form.parentNode.insertBefore(chatErrorEl, form);
    }

    function showChatError(msg) {
      if (chatErrorEl) {
        chatErrorEl.textContent = msg || '';
        chatErrorEl.classList.toggle('hidden', !msg);
      }
      if (msg) toast(msg, 'error');
    }

    async function sendChat() {
      if (!input) return;
      const text = input.value.trim();
      if (!text) {
        showChatError('Please enter a message before sending.');
        return;
      }
      showChatError('');
      const doSend = async () => {
        try {
          await api(`/api/matches/${MATCH_ID}/chat`, {
            method: 'POST',
            body: JSON.stringify({ text }),
          });
          input.value = '';
        } catch (err) {
          if (err.message && /auth|token|401/i.test(err.message)) {
            openAuthModal(doSend);
          } else {
            showChatError(err.message || 'Failed to send message');
          }
        }
      };
      if (!getToken()) openAuthModal(doSend);
      else await doSend();
    }

    if (form && form.tagName === 'FORM') {
      form.addEventListener('submit', (e) => { e.preventDefault(); sendChat(); });
    }
    if (sendBtn) {
      sendBtn.addEventListener('click', (e) => { e.preventDefault(); sendChat(); });
    }
    if (input) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat(); }
      });
    }
  }

  function appendChatMessage(msg) {
    if (!location.pathname.includes('chat')) return;
    const main = document.querySelector('main');
    if (!main) return;
    const bubble = document.createElement('div');
    bubble.className = 'rounded-md bg-surface-container border border-outline-variant p-gutter-md flex flex-col gap-1';
    bubble.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="font-label text-label-sm text-primary-container">${msg.userName}</span>
        <span class="font-mono text-mono-sm text-on-surface-muted">${new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <p class="font-body text-body-md text-on-surface">${msg.text}</p>
    `;
    main.appendChild(bubble);
    bubble.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }

  // --- Ask the Match Page Wireup ---
  function initAskPage() {
    const input = document.querySelector('input[type="text"], textarea');
    const askBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => b.type === 'submit' || /send|ask/i.test(b.textContent) || b.innerHTML.includes('send')
    );

    let askErrorEl = document.getElementById('ask-error');
    const askForm = input ? input.closest('form') : null;
    if (!askErrorEl && askForm && askForm.parentNode) {
      askErrorEl = document.createElement('div');
      askErrorEl.id = 'ask-error';
      askErrorEl.className = 'text-xs text-rose-400 px-3 pt-1 hidden';
      askForm.parentNode.insertBefore(askErrorEl, askForm);
    }

    async function askQuestion(q) {
      const question = (q || (input ? input.value : '')).trim();
      if (!question) {
        if (askErrorEl) {
          askErrorEl.textContent = 'Please enter a question about the match.';
          askErrorEl.classList.remove('hidden');
        }
        toast('Please enter a question about the match.', 'error');
        return;
      }
      if (askErrorEl) askErrorEl.classList.add('hidden');
      if (input) input.value = '';
      try {
        const { answer } = await api(`/api/matches/${MATCH_ID}/ask`, {
          method: 'POST',
          body: JSON.stringify({ question }),
        });
        const main = document.querySelector('main');
        if (main) {
          const wrap = document.createElement('div');
          wrap.className = 'flex flex-col gap-2 my-2';
          wrap.innerHTML = `
            <div class="self-end max-w-[85%] rounded-md bg-surface-container-high border border-outline-variant px-gutter-md py-gutter-sm text-sm text-white">${question}</div>
            <div class="self-start max-w-[90%] rounded-md bg-surface-container border border-primary-container/60 px-gutter-md py-gutter-sm text-sm text-on-surface">${answer}</div>
          `;
          main.appendChild(wrap);
          wrap.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }
      } catch (err) {
        toast(err.message, 'error');
      }
    }

    if (askBtn) askBtn.addEventListener('click', (e) => { e.preventDefault(); askQuestion(); });
    if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); askQuestion(); } });

    // Bonus: Voice "Ask the match" using Web Speech API
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec && input && input.parentElement) {
      const micBtn = document.createElement('button');
      micBtn.type = 'button';
      micBtn.title = 'Voice Ask';
      micBtn.setAttribute('aria-label', 'Voice Ask the match');
      micBtn.className = 'inline-flex items-center justify-center w-9 h-9 rounded-full bg-surface-container-high border border-outline-variant text-primary-container hover:bg-surface-container-highest shrink-0';
      micBtn.innerHTML = '<span class="material-symbols-outlined text-lg" aria-hidden="true">mic</span>';
      micBtn.onclick = () => {
        const rec = new SpeechRec();
        rec.lang = 'en-IN';
        toast('Listening...', 'info');
        rec.onresult = (ev) => {
          const transcript = ev.results?.[0]?.[0]?.transcript || '';
          if (transcript) askQuestion(transcript);
        };
        rec.onerror = () => toast('Voice input unavailable or denied', 'error');
        rec.start();
      };
      input.parentElement.appendChild(micBtn);
    }
  }

  // --- Scorecard Page Wireup (live data, no hardcoded rows) ---
  async function renderScorecard(sb, balls) {
    if (!location.pathname.includes('scorecard')) return;
    if (!sb) return;

    const panel2 = document.getElementById('panel-innings-2');
    if (!panel2) return;

    const inningsBalls = (balls || []).filter(
      (b) => (!sb.cycle || b.cycle === sb.cycle) && (!b.innings || b.innings === sb.innings)
    );
    const batterMap = new Map();
    const bowlerMap = new Map();
    for (const b of inningsBalls) {
      if (b.batsman) {
        const cur = batterMap.get(b.batsman) || { runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
        const br = b.batterRuns !== undefined ? b.batterRuns : (b.extras === 'WD' || b.extras === 'B' || b.extras === 'LB' ? 0 : b.runs || 0);
        cur.runs += br;
        if (b.extras !== 'WD') cur.balls += 1;
        if (br === 4) cur.fours += 1;
        if (br === 6) cur.sixes += 1;
        if (b.isWicket) cur.out = true;
        batterMap.set(b.batsman, cur);
      }
      if (b.bowler) {
        const cur = bowlerMap.get(b.bowler) || { balls: 0, runs: 0, wickets: 0 };
        if (b.extras !== 'WD' && b.extras !== 'NB') cur.balls += 1;
        const bowlerRuns =
          b.extras === 'B' || b.extras === 'LB'
            ? 0
            : (b.batterRuns !== undefined ? b.batterRuns : Number(b.runs || 0)) + (b.extraRuns || 0);
        cur.runs += bowlerRuns;
        if (b.isWicket) cur.wickets += 1;
        bowlerMap.set(b.bowler, cur);
      }
    }

    // Update Batting - IND header & tbody in #panel-innings-2
    const articles = panel2.querySelectorAll('article');
    const batCard = articles[0];
    if (batCard) {
      const scoreSpan = batCard.querySelector('header > span');
      if (scoreSpan) scoreSpan.textContent = `${sb.runs}/${sb.wickets} (${sb.overs})`;
      const tbody = batCard.querySelector('tbody');
      if (tbody && batterMap.size > 0) {
        tbody.innerHTML = Array.from(batterMap.entries()).map(([name, s]) => {
          const sr = s.balls > 0 ? ((s.runs / s.balls) * 100).toFixed(1) : '0.0';
          const isStriker = name === sb.striker && !s.out;
          return `<tr data-kb-batter="${name}" class="cursor-pointer hover:bg-surface-container-low ${isStriker ? 'bg-surface-container-low/70' : ''}">
            <td class="py-gutter-sm pr-gutter-sm font-title text-title-md ${s.out ? 'text-on-surface-muted' : 'text-on-surface'}">${isStriker ? '<span class="inline-block w-2 h-2 rounded-full bg-primary-container mr-1.5"></span>' : ''}${name}${s.out ? '' : '*'}</td>
            <td class="py-gutter-sm px-gutter-xs text-right ${isStriker ? 'text-primary-container' : 'text-on-surface'} font-semibold">${s.runs}${s.out ? '' : '*'}</td>
            <td class="py-gutter-sm px-gutter-xs text-right text-on-surface">${s.balls}</td>
            <td class="py-gutter-sm px-gutter-xs text-right text-on-surface">${s.fours}</td>
            <td class="py-gutter-sm px-gutter-xs text-right ${s.sixes > 0 ? 'text-secondary-container' : 'text-on-surface'}">${s.sixes}</td>
            <td class="py-gutter-sm pl-gutter-xs text-right text-on-surface-muted">${sr}</td>
          </tr>`;
        }).join('');
      }
      const pshipSpan = batCard.querySelector('footer span:last-child');
      if (pshipSpan) pshipSpan.textContent = `${sb.partnershipRuns} runs (${sb.partnershipBalls} balls)`;
    }

    // Update Bowling - AUS tbody in #panel-innings-2
    const bowlCard = articles[1];
    if (bowlCard) {
      const tbody = bowlCard.querySelector('tbody');
      if (tbody && bowlerMap.size > 0) {
        tbody.innerHTML = Array.from(bowlerMap.entries()).map(([name, s]) => {
          const ov = `${Math.floor(s.balls / 6)}.${s.balls % 6}`;
          const econ = s.balls > 0 ? (s.runs / (s.balls / 6)).toFixed(2) : '0.00';
          return `<tr>
            <td class="py-gutter-sm pr-gutter-sm font-title text-title-md text-on-surface">${name}</td>
            <td class="py-gutter-sm px-gutter-xs text-right text-on-surface">${ov}</td>
            <td class="py-gutter-sm px-gutter-xs text-right text-on-surface">0</td>
            <td class="py-gutter-sm px-gutter-xs text-right text-on-surface">${s.runs}</td>
            <td class="py-gutter-sm px-gutter-xs text-right ${s.wickets > 0 ? 'text-wicket-red font-semibold' : 'text-on-surface'}">${s.wickets}</td>
            <td class="py-gutter-sm pl-gutter-xs text-right text-on-surface-muted">${econ}</td>
          </tr>`;
        }).join('');
      }
    }

    // Enhance existing Fall of Wickets section with all actual wickets
    const fowHeading = Array.from(panel2.querySelectorAll('h2')).find((h) => /fall of wickets/i.test(h.textContent));
    const fowContainer = fowHeading ? fowHeading.nextElementSibling : null;
    if (fowContainer) {
      const fowList = [];
      let runSum = 0;
      let wktSum = 0;
      for (const b of inningsBalls) {
        runSum += Number(b.runs || 0);
        if (b.isWicket) {
          wktSum += 1;
          fowList.push(`<span class="shrink-0 rounded-full bg-surface-container border border-outline-variant px-gutter-md py-gutter-xs font-mono text-mono-sm text-on-surface tabular-nums"><span class="text-wicket-red">${wktSum}-${runSum}</span> ${b.batsman || 'Batter'} (${b.overLabel || ''})</span>`);
        }
      }
      fowContainer.innerHTML = fowList.length
        ? fowList.join('')
        : '<span class="text-xs text-on-surface-muted">No wickets fallen yet.</span>';
    }

    // Enhance existing Wagon Wheel card to work for any selected batter
    const wwCard = Array.from(panel2.querySelectorAll('article')).find((a) => /WAGON WHEEL/i.test(a.textContent));
    if (wwCard) {
      const wwTitle = wwCard.querySelector('h2');
      const wwMeta = wwCard.querySelector('header > span');
      const wwSvg = wwCard.querySelector('svg');
      const zoneAngles = {
        'third man': 35, 'point': 75, 'cover': 105, 'extra cover': 125,
        'long off': 155, 'straight': 180, 'long on': 205, 'midwicket': 235,
        'square leg': 265, 'fine leg': 315,
      };
      function updateWagonWheel(batterName) {
        const stats = batterMap.get(batterName);
        if (!stats) return;
        if (wwTitle) wwTitle.textContent = `${batterName}${stats.out ? '' : '*'} - ${stats.runs} (${stats.balls})`;
        if (wwMeta) wwMeta.textContent = `${stats.fours}x4 • ${stats.sixes}x6`;
        if (wwSvg) {
          wwSvg.querySelectorAll('.kb-ww-shot').forEach((el) => el.remove());
          for (const b of inningsBalls) {
            if (b.batsman !== batterName) continue;
            const br = b.batterRuns !== undefined ? b.batterRuns : (b.extras === 'WD' || b.extras === 'B' || b.extras === 'LB' ? 0 : b.runs || 0);
            if (br <= 0) continue;
            const angle = (zoneAngles[(b.shotZone || 'straight').toLowerCase()] || 180) * (Math.PI / 180);
            const len = br >= 6 ? 112 : br === 4 ? 100 : 65;
            const x2 = 130 + Math.sin(angle) * len;
            const y2 = 130 - Math.cos(angle) * len;
            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.setAttribute('class', 'kb-ww-shot');
            line.setAttribute('x1', '130');
            line.setAttribute('y1', '130');
            line.setAttribute('x2', x2.toFixed(1));
            line.setAttribute('y2', y2.toFixed(1));
            line.setAttribute('stroke', br >= 6 ? '#FFC400' : br === 4 ? 'var(--team-primary, #38BDF8)' : '#94A3B8');
            line.setAttribute('stroke-width', br >= 4 ? '2.5' : '1.5');
            line.setAttribute('stroke-linecap', 'round');
            wwSvg.appendChild(line);
          }
        }
      }
      panel2.querySelectorAll('[data-kb-batter]').forEach((row) => {
        row.addEventListener('click', () => updateWagonWheel(row.getAttribute('data-kb-batter')));
      });
      const firstBatter = Array.from(batterMap.keys())[0];
      if (firstBatter) updateWagonWheel(firstBatter);
    }
  }

  // --- WebSocket Connection with Ordered Reconnect Replay ---
  function connectWS() {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/ws?matchId=${encodeURIComponent(MATCH_ID)}&since=${lastSeq}`;
    ws = new WebSocket(url);

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'snapshot') {
          if (msg.scoreboard) updateScoreboardUI(msg.scoreboard);
          if (msg.leaderboard) renderLeaderboard(msg.leaderboard);
          if (Array.isArray(msg.chat) && location.pathname.includes('chat')) {
            const feed = document.getElementById('chat-feed') || document.querySelector('main');
            if (feed) {
              feed.innerHTML = '';
              msg.chat.forEach((m) => appendChatMessage(m));
            }
          }
        } else if (msg.type === 'ball') {
          saveSeq(msg.ball.seq);
          if (msg.scoreboard) updateScoreboardUI(msg.scoreboard);
          appendBallToFeed(msg.ball);
        } else if (msg.type === 'leaderboard') {
          renderLeaderboard(msg.leaderboard);
        } else if (msg.type === 'chat') {
          appendChatMessage(msg.message);
        }
      } catch {}
    };

    ws.onclose = () => {
      reconnectTimer = setTimeout(connectWS, 1500);
    };
    ws.onerror = () => {
      try { ws.close(); } catch {}
    };
  }

  // --- Boot ---
  document.addEventListener('DOMContentLoaded', () => {
    const p = location.pathname;
    api('/api/matches')
      .then((matches) => {
        const m = Array.isArray(matches) ? matches.find((x) => x.id === MATCH_ID) : null;
        if (m) applyTeamTheme(m);
      })
      .catch(() => {});
    if (p.includes('predictions')) initPredictionsPage();
    if (p.includes('chat')) initChatPage();
    if (p.includes('ask')) initAskPage();
    if (p.includes('leaderboard')) {
      api(`/api/matches/${MATCH_ID}/leaderboard`).then((d) => renderLeaderboard(d.leaderboard)).catch(() => {});
    }
    if (p.includes('scorecard')) {
      document.querySelectorAll('.innings-tab').forEach((tab) => {
        tab.addEventListener('click', () => {
          const inn = tab.getAttribute('data-innings');
          if (inn === '1') {
            applyTeamTheme({ teamA: { code: 'AUS' }, teamB: { code: 'IND' } });
          } else {
            applyTeamTheme({ teamA: { code: 'IND' }, teamB: { code: 'AUS' } });
          }
        });
      });
      Promise.all([
        api('/api/matches'),
        api(`/api/matches/${MATCH_ID}/balls?since=0`),
      ])
        .then(([matches, ballsRes]) => {
          const m = matches.find((x) => x.id === MATCH_ID);
          if (m) applyTeamTheme(m);
          renderScorecard(m ? m.scoreboard : null, ballsRes.balls || []);
        })
        .catch(() => {
          const main = document.querySelector('main') || document.body;
          const err = document.createElement('p');
          err.className = 'text-sm text-[#FF5353] p-4';
          err.textContent = 'Unable to load live scorecard. Retrying via WebSocket...';
          main.prepend(err);
        });
    }
    // Load initial recent balls and scoreboard on live match page so feed is never empty
    if (p === '/live' || p.includes('live')) {
      const feed = document.querySelector('[role="feed"]');
      if (feed) feed.innerHTML = '';
      lastSeq = 0;
      Promise.all([
        api('/api/matches'),
        api(`/api/matches/${MATCH_ID}/balls?since=0`),
      ])
        .then(([matches, ballsRes]) => {
          const m = matches.find((x) => x.id === MATCH_ID);
          if (m) applyTeamTheme(m);
          const sb = m ? m.scoreboard : null;
          if (sb) updateScoreboardUI(sb);
          const allBalls = ballsRes.balls || [];
          const recent = (sb && sb.cycle ? allBalls.filter((b) => b.cycle === sb.cycle) : allBalls).slice(-25);
          recent.forEach((b) => {
            saveSeq(b.seq);
            appendBallToFeed(b);
          });
        })
        .catch(() => {});
    }
    // Register PWA Service Worker for offline scorecard
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    connectWS();
  });
})();

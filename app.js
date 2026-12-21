(() => {
'use strict';
const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const p2 = n => String(Math.abs(n)).padStart(2, '0');
function stamp(d = new Date()) {
    const o = -d.getTimezoneOffset();
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}` +
        `${o >= 0 ? '+' : '-'}${p2(Math.trunc(o / 60))}:${p2(o % 60)}`;
}
const uid = pre => pre + Date.now().toString(16) + Math.random().toString(16).slice(2, 6);
const EMPTY = { chat: [], letters: {}, memory: { summary: '', upto: '' } };
const OOC = /\*\s*OOC\s*[:：][\s\S]*?\*/gi;
const vis = t => String(t || '').replace(OOC, '').trim();
const isOOC = m => !m.img && !vis(m.text) && /OOC/i.test(m.text || '');
const norm = d => Object.assign({ chat: [], letters: {}, memory: { summary: '', upto: '' } }, d || {});
const dkey = at => at.slice(0, 10);
const dLabel = at => new Date(at.slice(0, 10) + 'T12:00:00').toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
const tLabel = at => new Date(at).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
const today = () => { const d = new Date(Date.now() - 5 * 36e5); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const gp = (o, k) => k.split('.').reduce((a, b) => a == null ? a : a[b], o);
const sp = (o, k, v) => { const a = k.split('.'), l = a.pop(); let c = o; for (const x of a) c = c[x] = c[x] && typeof c[x] === 'object' ? c[x] : {}; c[l] = v; };

// 설정 화면에 처음 채워 둘 값 (config.json 이 생기기 전)
const D = { ai_name: '임찬희', user_name: '하니', timezone: 'Asia/Seoul',
    prompt: { user: "{ai}은(는) {user}을(를) 상황에 따라 '하니', '마누라', '유하니' 중에서 자유롭게 섞어 부른다." },
    think: { chat: 'high', letter: 'high' }, temperature: 0.95, max_bubbles: 4, one_sentence: false,
    max_chat_replies_per_day: 60, max_letter_replies: 5, memory_every: 40, memory_chars: 600, history: 30, history_days: 3,
    ping_enabled: true, ping_max_per_day: 3, ping_from: 10, ping_to: 22 };

let S = norm(), cfg = {}, cfgOk = false, tab = 'chat', shown = 200, running = false, again = false, failed = false, typing = false,
    timer = null, saving = Promise.resolve(), avUrl = '', busy = '', openL = null, mask = true, newPhoto = '';
const dirty = new Set(), app = $('#app');
const VAPID = 'BEXXGaQM14ae0ToSYiooHwQDwV8C8W0EDiKDBrHjwdETG2at79rcNixuZ1xDb8zv7yL-xpeW9Ov1slCs4C6GyxE';
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
function setTheme(t) {
    document.documentElement.dataset.theme = t; lsSet('theme4', t);
    const m = $('meta[name=theme-color]'); if (m) m.content = { koguma: '#ffffff', choco: '#bf9784', buddy: '#000080' }[t] || '#b2c7da';
}
const curTheme = () => lsGet('theme4') || 'koguma';
setTheme(curTheme());
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
const u8 = b => { b = b.replace(/-/g, '+').replace(/_/g, '/'); b += '='.repeat((4 - b.length % 4) % 4); return Uint8Array.from(atob(b), c => c.charCodeAt(0)); };
const connCode = () => btoa(JSON.stringify({ t: Core.token(), k: Core.keyText() }));
async function pushOn() {
    if (!('PushManager' in window) || !('Notification' in window)) { toast('홈 화면에 추가한 앱에서만 알림을 켤 수 있어요'); return; }
    try {
        if (await Notification.requestPermission() !== 'granted') { toast('알림을 허용해 주세요'); return; }
        const reg = await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(VAPID) });
        cfg = await Core.modifyJSON('data/config.json', {}, d => { d.push_sub = sub.toJSON(); }, '알림'); cfgOk = true;
        toast('알림을 켰어요'); renderSettings();
    } catch (e) { e.code ? fail(e) : toast('알림을 켜지 못했어요'); }
}
async function pushOff() {
    try {
        if ('serviceWorker' in navigator) { const r = await navigator.serviceWorker.ready; const s = await r.pushManager.getSubscription(); if (s) await s.unsubscribe(); }
        cfg = await Core.modifyJSON('data/config.json', {}, d => { delete d.push_sub; }, '알림 끄기'); toast('알림을 껐어요'); renderSettings();
    } catch (e) { fail(e); }
}
const gv = k => { const v = gp(cfg, k); return v != null && v !== '' && !(Array.isArray(v) && !v.length) ? v : (gp(D, k) ?? ''); };
const aiName = () => cfg.ai_name || D.ai_name, userName = () => cfg.user_name || D.user_name;

// ------------------------------------------------------------ 작은 도구
let tt;
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2000); };
const modal = h => new Promise(res => {
    const m = $('#modal'), t0 = Date.now();
    m.innerHTML = `<div class="mb"><div class="mc">${h}</div></div>`;
    const close = v => { const f = $('textarea,input', m); const t = f ? f.value : ''; m.innerHTML = ''; res({ v, t }); };
    m.firstChild.onclick = e => { if (e.target === m.firstChild && Date.now() - t0 > 500) close(''); };
    $$('[data-v]', m).forEach(b => b.onclick = () => close(b.dataset.v));
});
const sure = async q => (await modal(`<p>${esc(q)}</p><div class="bt"><button data-v="">취소</button><button class="pr" data-v="y">확인</button></div>`)).v === 'y';
const copy = async t => { try { await navigator.clipboard.writeText(t); toast('복사했어요'); } catch (e) { toast('복사하지 못했어요'); } };
function fail(e) {
    if (['notoken', 'nokey', 'badkey'].includes(e.code)) { toast(e.message); wizard(); return; }
    if ([401, 403, 404].includes(e.status)) toast('토큰 권한(Contents·Actions 읽기/쓰기)을 확인해 주세요');
    else toast(e.message || '문제가 생겼어요');
}
function press(el, sel, fn) {
    let t = 0, x = 0, y = 0;
    el.addEventListener('pointerdown', e => { const n = e.target.closest(sel); if (!n) return; x = e.clientX; y = e.clientY; clearTimeout(t); t = setTimeout(() => { t = 0; el._lp = 1; fn(n); }, 500); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(k => el.addEventListener(k, () => { clearTimeout(t); }));
    el.addEventListener('pointermove', e => { if (Math.abs(e.clientX - x) + Math.abs(e.clientY - y) > 10) clearTimeout(t); });
    el.addEventListener('contextmenu', e => { const n = e.target.closest(sel); if (!n) return; e.preventDefault(); if (t) { clearTimeout(t); t = 0; el._lp = 1; fn(n); } });
}
const av = () => avUrl ? `<img class="av" src="${avUrl}">` : `<div class="av">${esc([...aiName()][0] || 'A')}</div>`;
async function setAv() { avUrl = ''; if (cfg.ai_photo) { try { avUrl = await Core.imageURL(cfg.ai_photo); } catch (e) {} } }

// ------------------------------------------------------------ 처음 설정
async function wizard() {
    if (!Core.token()) {
        app.innerHTML = `<div class="wiz"><h2>처음 설정 1/2</h2><p><b>GitHub 토큰</b>을 넣어 주세요.<br><small>GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens. 이 저장소만 선택하고 Contents · Actions 를 Read and write 로.</small></p><input id="tk" type="password" placeholder="github_pat_…" autocomplete="off"><button class="pr" id="ok">확인</button><hr><p><b>이미 다른 곳에서 쓰고 있다면</b><br><small>설정 → 이 기기 → 연결 코드 복사 후 여기에 붙여 넣어요 (홈 화면 앱으로 옮길 때)</small></p><input id="cc" placeholder="연결 코드" autocomplete="off"><button id="cb">연결 코드로 시작</button></div>`;
        $('#cb').onclick = async () => {
            try { const o = JSON.parse(atob($('#cc').value.trim())); Core.token(o.t); Core.keyText(o.k); await Core.readJSON('data/config.json', {}); tab = 'chat'; boot(); }
            catch (e) { Core.token(''); Core.keyText(''); toast('연결 코드가 맞지 않아요'); }
        };
        $('#ok').onclick = async () => {
            const v = $('#tk').value.trim(); if (!v) return;
            Core.token(v);
            try { await Core.api(''); wizard(); } catch (e) { Core.token(''); toast('저장소에 접근할 수 없어요. 토큰 권한과 저장소를 확인해 주세요'); }
        };
        return;
    }
    let exists = false;
    try {
        const r = await Core.api('/contents/data/config.json', { raw: true });
        if (r.status === 401 || r.status === 403) { Core.token(''); return wizard(); }
        exists = r.status !== 404;
    } catch (e) { return fail(e); }
    const done = () => { tab = 'set'; boot(); };
    if (exists) {
        app.innerHTML = `<div class="wiz"><h2>처음 설정 2/2</h2><p>이미 쓰던 저장소예요. 처음 만든 <b>열쇠</b>를 붙여 넣어 주세요.</p><input id="ky" placeholder="열쇠" autocomplete="off"><button class="pr" id="ok">확인</button></div>`;
        $('#ok').onclick = async () => {
            const v = $('#ky').value.trim(); if (!v) return;
            Core.keyText(v);
            try { await Core.readJSON('data/config.json', {}); done(); } catch (e) { Core.keyText(''); toast(e.code === 'badkey' ? '열쇠가 맞지 않아요' : e.message); }
        };
    } else {
        app.innerHTML = `<div class="wiz"><h2>처음 설정 2/2</h2><p><b>열쇠</b>는 대화를 잠그는 비밀번호예요.</p><button class="pr" id="nk">새 열쇠 만들기</button><div id="kb"></div></div>`;
        $('#nk').onclick = () => {
            const k = Core.newKey();
            $('#nk').hidden = true;
            $('#kb').innerHTML = `<code class="key">${k}</code><button id="cp">복사</button><p>이 열쇠를 저장소 Settings → Secrets and variables → Actions → New repository secret, 이름 <b>VAULT_KEY</b>로 넣고, 메모장 등에 따로 보관하세요. 잃어버리면 대화를 못 엽니다.</p><button class="pr" id="dn">넣었고 보관했어요</button>`;
            $('#cp').onclick = () => copy(k);
            $('#dn').onclick = () => { Core.keyText(k); done(); };
        };
    }
}

// ------------------------------------------------------------ 시작 · 읽기
async function boot() {
    if (!Core.token() || !Core.keyText()) return wizard();
    shell(); await load();
}
function shell() {
    app.innerHTML = `<main id="main"></main><nav>${[['chat', '💬 채팅'], ['letter', '✉️ 편지'], ['set', '⚙️ 설정']].map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</nav>`;
    $$('nav button').forEach(b => b.onclick = () => { tab = b.dataset.t; openL = null; shell(); draw(); });
    draw();
}
const draw = () => ({ chat: renderChat, letter: renderLetters, set: renderSettings })[tab](true);
async function load() {
    try {
        const [c, f] = await Promise.all([Core.readJSON('data/chat.json', EMPTY), Core.readJSON('data/config.json', {})]);
        S = norm(c.data); cfg = f.data || {}; cfgOk = !!f.sha;
    } catch (e) { return fail(e); }
    if (!(tab === 'set' && dirty.size)) draw();
    const old = avUrl; await setAv();
    if (avUrl !== old && tab === 'chat') draw();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('#main') && !running && !busy) load(); });
if (window.visualViewport) visualViewport.addEventListener('resize', () => { document.documentElement.style.setProperty('--vh', visualViewport.height + 'px'); window.scrollTo(0, 0); });

// ------------------------------------------------------------ 저장 · AI 실행
async function mut(fn, msg) {
    try { S = norm(await Core.modifyJSON('data/chat.json', EMPTY, d => { fn(d); }, msg)); draw(); } catch (e) { fail(e); }
}
async function runBusy(mode, inputs, label) {
    if (busy) return;
    busy = label; draw();
    const old = S.updated_at;
    let ok = false;
    try {
        const r = await Core.runAI(mode, inputs);
        if (r === 'success') { S = norm(await Core.reloadUntilChanged('data/chat.json', EMPTY, old)); ok = true; }
        else toast('실패했어요. GitHub → Actions → ai 기록을 확인해 주세요');
    } catch (e) { fail(e); }
    busy = ''; if (!(tab === 'set' && dirty.size)) draw();
    return ok;
}

// ------------------------------------------------------------ 채팅
function renderChat(stick) {
    if (tab !== 'chat') return;
    if (!$('#msgs')) {
        $('#main').innerHTML = `<header><div class="who">${av()}<b>${esc(aiName())}</b></div><div class="hb"><button id="sq">🔍</button><button id="sf">♡</button><button id="sr">↻</button></div></header><div id="msgs"></div><div id="bar"><button id="pl">+</button><textarea id="in" rows="1" placeholder="메시지"></textarea><button id="sd">↑</button></div><input type="file" id="fi" accept="image/*" hidden>`;
        const ta = $('#in'), msgs = $('#msgs');
        $('#sq').onclick = () => panel('검색', q => q ? S.chat.map(m => ({ id: m.id, at: m.at, t: vis(m.text) || (m.img ? '(사진)' : '') })).filter(x => x.t.toLowerCase().includes(q)).reverse() : [], true, true);
        $('#sf').onclick = () => panel('하트', () => S.chat.filter(m => m.fav).map(m => ({ id: m.id, at: m.at, t: vis(m.text) || '(사진)' })).reverse(), false, true);
        $('#sr').onclick = () => { load(); toast('새로 읽었어요'); };
        $('#pl').onclick = () => $('#fi').click();
        $('#fi').onchange = e => { sendPhoto(e.target.files[0]); e.target.value = ''; };
        $('#sd').onclick = submit;
        ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 120) + 'px'; };
        ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover) and (pointer:fine)').matches) { e.preventDefault(); submit(); } };
        msgs.onscroll = () => { if (msgs.scrollTop < 40 && shown < S.chat.length) { const h = msgs.scrollHeight; shown += 200; renderChat(); msgs.scrollTop = msgs.scrollHeight - h; } };
        let lt = 0;
        msgs.onclick = e => {
            if (msgs._lp) { msgs._lp = 0; return; }
            const i = e.target.closest('img[data-p]');
            if (i && i.src) { modal(`<img class="big" src="${i.src}"><div class="bt"><button data-v="">닫기</button></div>`); return; }
            const c = e.target.closest('.chip');
            if (c) { const n = Date.now(); if (n - lt < 400) editMsg(c.dataset.id); lt = n; }
            if (e.target.closest('.rt')) kick();
        };
        press(msgs, '.bub,.chip', msgMenu);
    }
    const box = $('#msgs');
    box.innerHTML = msgsHTML();
    $$('img[data-p]', box).forEach(i => Core.imageURL(i.dataset.p).then(u => { if (u) i.src = u; }).catch(() => {}));
    if (stick) box.scrollTop = box.scrollHeight;
}
function msgsHTML() {
    const rows = S.chat.slice(-shown), me = [...S.chat].reverse().find(r => r.from === 'me');
    let h = '', pd = '', pv = null;
    rows.forEach((m, i) => {
        const d = dkey(m.at);
        if (d !== pd) { h += `<div class="dl">${dLabel(m.at)}</div>`; pd = d; pv = null; }
        const nx = rows[i + 1], first = !pv || pv.from !== m.from,
            last = !nx || nx.from !== m.from || nx.at.slice(0, 16) !== m.at.slice(0, 16) || dkey(nx.at) !== d;
        pv = m; h += row(m, first, last, failed && me && m.id === me.id);
    });
    if (typing) h += `<div class="row ai"><div class="avs">${av()}</div><div class="col"><div class="bub dots"><i></i><i></i><i></i></div></div></div>`;
    return h;
}
function row(m, first, last, retry) {
    const isMe = m.from === 'me', nm = esc(isMe ? userName() : aiName()), t = vis(m.text), ph = /^\(\s*사진\s*[:：]\s*([^()]+?)\s*\)$/.exec(t), fv = m.fav ? '<span class="fv">♥</span>' : '';
    let b = '';
    if (m.img) b += `<div class="bub pic ${m.land ? 'l' : 'p'}" data-id="${m.id}" data-n="${nm}"><img data-p="${esc(m.img)}">${t ? '' : fv}</div>`;
    if (isMe && !t && !m.img) b = `<span class="chip" data-id="${m.id}">OOC</span>`;
    else if (!isMe && ph) b = `<div class="bub card" data-id="${m.id}" data-n="${nm}"><span>📷</span><small>${esc(ph[1])}</small>${fv}</div>`;
    else if (t) b += `<div class="bub" data-id="${m.id}" data-n="${nm}">${esc(t).replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`)}${fv}</div>`;
    if (first) b = b.replace('class="bub', 'class="bub fb');
    const tm = last ? `<time>${tLabel(m.at)}</time>` : '';
    if (isMe) return `<div class="row me${first ? ' f' : ''}" id="m-${m.id}">${retry ? `<button class="rt">↻</button>` : ''}${tm}<div class="col">${b}</div></div>`;
    return `<div class="row ai${first ? ' f' : ''}" id="m-${m.id}"><div class="avs">${first ? av() : ''}</div><div class="col">${first ? `<div class="nm">${esc(aiName())}</div>` : ''}${b}</div>${tm}</div>`;
}
function submit() {
    const ta = $('#in'), text = ta.value.trim(); if (!text) return;
    ta.value = ''; ta.style.height = '';
    post({ id: uid('m'), from: 'me', text, at: stamp() }, text);
}
async function sendPhoto(f) {
    if (!f) return;
    toast('사진 올리는 중…');
    try { const r = await Core.uploadImage(f, 'chat'); post({ id: uid('m'), from: 'me', text: '', img: r.path, land: r.land, at: stamp() }); } catch (e) { fail(e); }
}
function post(m, restore) {
    failed = false; S.chat.push(m); renderChat(true);
    const job = saving.then(() => Core.modifyJSON('data/chat.json', EMPTY, d => { if (!d.chat.some(x => x.id === m.id)) d.chat.push(m); }, '메시지'));
    saving = job.catch(() => {});
    job.catch(e => { S.chat = S.chat.filter(x => x.id !== m.id); renderChat(); if (restore && $('#in')) $('#in').value = restore; fail(e); });
    if (isOOC(m)) { toast('다음 답부터 반영돼요'); return; }
    clearTimeout(timer); timer = setTimeout(kick, 4000);
}
async function kick() {
    await saving;
    if (running) { again = true; return; }
    running = true; typing = true; failed = false; renderChat(true);
    const old = S.updated_at; let ok = false;
    try { ok = (await Core.runAI('chat')) === 'success'; } catch (e) { fail(e); }
    if (ok) { try { S = norm(await Core.reloadUntilChanged('data/chat.json', EMPTY, old)); } catch (e) { fail(e); } }
    else { failed = true; toast('답장을 못 받았어요. GitHub → Actions → ai 기록을 확인해 주세요'); }
    running = false; typing = false; renderChat(true);
    if (again) { again = false; kick(); }
}
async function msgMenu(n) {
    const id = n.dataset.id, m = S.chat.find(x => x.id === id); if (!m) return;
    const r = await modal(`<div class="mn"><button data-v="f">${m.fav ? '♥ 하트 취소' : '♡ 하트'}</button><button data-v="e">수정</button><button data-v="c">복사</button><button data-v="d">삭제</button><button data-v="">닫기</button></div>`);
    if (r.v === 'f') mut(d => { const x = d.chat.find(y => y.id === id); if (x) { if (x.fav) delete x.fav; else x.fav = true; } }, '하트');
    if (r.v === 'e') editMsg(id);
    if (r.v === 'c') copy(vis(m.text) || m.text || '');
    if (r.v === 'd' && await sure('이 말풍선을 삭제할까요?')) mut(d => { d.chat = d.chat.filter(y => y.id !== id); }, '삭제');
}
async function editMsg(id) {
    const m = S.chat.find(x => x.id === id); if (!m) return;
    const q = await modal(`<textarea class="eb">${esc(m.text)}</textarea><div class="bt"><button data-v="">취소</button><button class="pr" data-v="y">저장</button></div>`);
    if (q.v === 'y') mut(d => { const x = d.chat.find(y => y.id === id); if (x) x.text = q.t; }, '수정');
}
function panel(title, get, search, go) {
    const m = $('#modal');
    m.innerHTML = `<div class="mb"><div class="mc"><div class="ph"><b>${title}</b><button id="px">✕</button></div>${search ? '<input id="qi" placeholder="찾을 글자">' : ''}<div id="pr"></div></div></div>`;
    const fill = () => {
        const q = search ? $('#qi').value.trim().toLowerCase() : '', it = get(q);
        $('#pr').innerHTML = it.length ? it.map(x => `<div class="it" data-id="${esc(x.id)}"><small>${dLabel(x.at)} ${tLabel(x.at)}</small><div>${esc(x.t)}</div></div>`).join('') : '<p class="em">없어요</p>';
    };
    fill();
    if (search) { $('#qi').oninput = fill; $('#qi').focus(); }
    $('#px').onclick = () => { m.innerHTML = ''; };
    $('#pr').onclick = e => { const n = e.target.closest('.it'); if (n && go) { m.innerHTML = ''; goTo(n.dataset.id); } };
}
function goTo(id) {
    const i = S.chat.findIndex(x => x.id === id); if (i < 0) return;
    shown = Math.max(shown, S.chat.length - i + 5); renderChat();
    const el = $('#m-' + id); if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('hl'); setTimeout(() => el.classList.remove('hl'), 1600); }
}

// ------------------------------------------------------------ 편지
function renderLetters() {
    const main = $('#main'), L = S.letters, t = today(), keys = Object.keys(L).sort().reverse();
    if (openL && L[openL]) return letterView(main);
    openL = null;
    main.innerHTML = `<header><b>편지</b></header><div class="pg" id="lp">${L[t] ? '' : `<button class="pr wide" id="gl" ${busy ? 'disabled' : ''}>${busy === 'letter' ? '편지 쓰는 중… (1~2분)' : '오늘 편지 받기'}</button>`}${keys.map(k => `<div class="lc" data-d="${k}"><small>${dLabel(k + 'T00:00')}</small><p>${esc(String(L[k].body).replace(/\s+/g, ' ').slice(0, 60))}…</p></div>`).join('') || '<p class="em">아직 편지가 없어요</p>'}</div>`;
    const g = $('#gl'); if (g) g.onclick = () => runBusy('letter', {}, 'letter');
    const lp = $('#lp');
    lp.onclick = e => { if (lp._lp) { lp._lp = 0; return; } const c = e.target.closest('.lc'); if (c) { openL = c.dataset.d; renderLetters(); } };
    press(lp, '.lc', n => letterMenu(n.dataset.d));
}
function letterView(main) {
    const d = openL, l = S.letters[d], reps = l.replies || [], ais = reps.filter(r => r.from === 'ai').length, last = reps[reps.length - 1];
    const max = +(cfg.max_letter_replies || D.max_letter_replies);
    main.innerHTML = `<header><button id="bk">‹ 목록</button><b>${dLabel(d + 'T00:00')}</b><span></span></header><div class="pg" id="lp"><div class="paper" data-d="${d}">${esc(l.body)}</div>${reps.map(r => `<div class="rp ${r.from}"><small>${esc(r.from === 'ai' ? aiName() : userName())}</small><div>${esc(r.text)}</div></div>`).join('')}${busy === 'reply' ? '<p class="em">답글 쓰는 중…</p>' : ais >= max ? '<p class="em">이 편지에는 더 이상 답글을 달지 않아요</p>' : `${last && last.from === 'me' ? '<button id="rr" class="wide">답글 다시 요청</button>' : ''}<textarea id="rt" rows="3" placeholder="답장 쓰기"></textarea><button class="pr wide" id="rs">답장 보내기</button>`}</div>`;
    $('#bk').onclick = () => { openL = null; renderLetters(); };
    const rs = $('#rs'), rr = $('#rr');
    if (rr) rr.onclick = () => runBusy('reply', { date: d }, 'reply');
    if (rs) rs.onclick = async () => {
        const v = $('#rt').value.trim(); if (!v) return;
        try { S = norm(await Core.modifyJSON('data/chat.json', EMPTY, x => { const L = x.letters[d]; if (L) (L.replies = L.replies || []).push({ id: uid('r'), from: 'me', text: v, at: stamp() }); }, '편지 답장')); } catch (e) { return fail(e); }
        runBusy('reply', { date: d }, 'reply');
    };
    const lp = $('#lp'); press(lp, '.paper', n => letterMenu(n.dataset.d));
}
async function letterMenu(d) {
    const r = await modal(`<div class="mn"><button data-v="w">다시 쓰기</button><button data-v="c">복사</button><button data-v="d">삭제</button><button data-v="">닫기</button></div>`);
    if (r.v === 'w' && await sure('이 날 편지를 새로 쓸까요? 기존 편지는 사라져요.')) runBusy('letter', { date: d, force: 'true' }, 'letter');
    if (r.v === 'c') copy((S.letters[d] || {}).body || '');
    if (r.v === 'd' && await sure('이 편지를 삭제할까요?')) { openL = null; mut(x => { delete x.letters[d]; }, '편지 삭제'); }
}

// ------------------------------------------------------------ 설정
const PF = [
    ['character', '캐릭터 프롬프트', '성격·관계·말투·배경 등 전부', '', 12], ['user', '나에 대해', '나에 대한 정보 (선택)', '', 4],
    ['examples', '말투 예시', '(선택)', '', 4], ['rules', '절대 규칙', '(선택)', '', 4],
    ['chat', '메시지 쓰는 법', '답장 쓰는 법', '짧은 말풍선 1~3개. 메신저처럼 자연스럽게.', 3],
    ['letter', '편지 쓰는 법', '', '손편지. 500~900자. 오늘 나눈 이야기를 떠올리며.', 3],
    ['reply', '답글 쓰는 법', '편지에 단 내 답장에 대한 답', '짧은 추신. 2~5문장.', 3],
    ['photo', '사진 규칙', "사진을 아예 안 보내게 하려면 '사진은 보내지 마.'", '비우면 기본 규칙: 아주 가끔 (사진: 설명) 말풍선', 3]];
const THINK = [['off', '끄기'], ['low', '낮음'], ['medium', '보통'], ['high', '높음']];
const conv = e => { const v = e.value, t = e.dataset.t; return t === 'num' ? (v === '' ? null : Number(v)) : t === 'lines' ? v.split('\n').map(x => x.trim()).filter(Boolean) : t === 'bool' ? v === 'true' : v; };
function renderSettings() {
    const main = $('#main'), mem = S.memory || {};
    const I = (k, l, t = 'str', ty = 'text', x = '') => `<label>${l}<input data-k="${k}" data-t="${t}" type="${ty}" ${x} value="${esc(gv(k))}"></label>`;
    const T = (k, l, h, ph, t = 'str', r = 4) => { const v = t === 'lines' ? [].concat(gv(k)).join('\n') : String(gv(k)); return `<label>${l}${h ? `<small>${h}</small>` : ''}<textarea data-k="${k}" data-t="${t}" rows="${r}" placeholder="${esc(ph)}">${esc(v)}</textarea>${t === 'str' ? `<small class="ct">${v.length}자</small>` : ''}</label>`; };
    const O = (k, l, o, t = 'str') => `<label>${l}<select data-k="${k}" data-t="${t}">${o.map(([v, n]) => `<option value="${v}" ${String(gv(k)) === String(v) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    const N = (k, l, x = '') => I(k, l, 'num', 'number', x);
    const left = Math.max(0, +gv('memory_every') - S.chat.filter(r => r.at > (mem.upto || '')).length);
    const log = [...(S.memory_log || [])].reverse();
    main.innerHTML = `<header><b>설정</b></header><div class="pg" id="sp">
<details open><summary>프로필</summary>${I('ai_name', 'AI 이름')}${I('user_name', 'AI가 나를 부르는 이름')}<div class="avset">${av()}<button id="ph" class="pr">프사 고르기</button></div><input type="hidden" data-k="ai_photo" data-t="str" value="${esc(newPhoto || cfg.ai_photo || '')}"><input type="file" id="pf" accept="image/*" hidden>${I('timezone', '시간대 (예: Asia/Seoul)')}</details>
<details><summary>프롬프트</summary><p><small>{ai} {user} 는 이름으로 바뀌어요</small></p>${PF.map(([k, l, h, ph, r]) => T('prompt.' + k, l, h, ph, 'str', r)).join('')}</details>
<details><summary>AI</summary>${T('models.main', '편지용 모델', "Google AI Studio의 모델 목록에서 이름을 복사해 넣으세요. 한 줄에 하나, 위에서부터 시도해요", 'gemini-…', 'lines', 3)}${T('models.light', '메시지용 모델', '메시지·답글·기억 정리에 써요', 'gemini-…', 'lines', 3)}
${O('think.chat', '생각 단계 (메시지)', THINK)}${O('think.letter', '생각 단계 (편지)', THINK)}<small>높을수록 깊지만 느리고 무료 한도를 빨리 써요</small>
${N('temperature', '창의성 (0~2)', 'step="0.05" min="0" max="2"')}${N('max_bubbles', '말풍선 최대 개수 (1~8)', 'min="1" max="8"')}${O('one_sentence', '말풍선 하나에 한 문장씩', [['false', '끄기'], ['true', '켜기']], 'bool')}
${N('max_chat_replies_per_day', '하루 답장 한도')}${N('max_letter_replies', '편지 답글 한도')}${N('memory_every', '기억 정리 주기 (메시지 N개마다)')}${N('memory_chars', '기억 길이 (자)')}${N('history', '읽을 대화 (최근 N개)')}${N('history_days', '읽을 대화 (최근 N일)')}</details>
<details><summary>먼저 오는 톡 (선톡)</summary>${O('ping_enabled', 'AI가 먼저 톡 보내기', [['true', '켜기'], ['false', '끄기']], 'bool')}${N('ping_max_per_day', '하루 최대 횟수')}${N('ping_from', '보내기 시작 시각 (시, 0~23)')}${N('ping_to', '보내기 끝 시각 (시, 1~24)')}<p><small>GitHub가 매시간 한 번 살펴보고 가끔 보내요. 몇 분 늦을 수 있고, 한 번 올 때마다 Gemini 무료 한도를 써요.</small></p><div class="row2"><button id="pg">지금 선톡 받아보기${busy === 'ping' ? ' (하는 중…)' : ''}</button></div></details>
<details><summary>기억</summary><label>지금 기억<textarea id="mem" rows="8">${esc(mem.summary || '')}</textarea></label><p><small>다음 정리까지 메시지 ${left}개</small></p><div class="row2"><button id="ms">기억 저장</button><button id="mr">지금 다시 정리${busy === 'memory' ? ' (하는 중…)' : ''}</button></div>
<details><summary>지난 기억 (${log.length})</summary>${log.map(x => `<p><small>${esc(x.at || '')}</small><br>${esc(x.summary)}</p>`).join('') || '<p class="em">없어요</p>'}</details></details>
<details><summary>보관함</summary><div class="row2" id="ar"><button id="al">월별 보관 불러오기</button></div></details>
<details><summary>이 기기</summary><p>저장소: <b>${esc(Core.repo())}</b></p><div class="row2"><button id="tc">토큰 바꾸기</button><button id="td">토큰 지우기</button></div>
<label>테마<select id="thm">${[['koguma', '크앙코구마'], ['choco', '딸기초코 슈가바니즈'], ['buddy', '버디버디 (2000년대 메신저)'], ['basic', '기본 카톡']].map(([v, n]) => `<option value="${v}" ${curTheme() === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
<div class="row2"><button id="ct">연결 코드 복사</button>${cfg.push_sub ? '<button id="pf0">알림 끄기</button>' : '<button id="pn1">알림 켜기</button>'}</div><p><small>알림은 아이폰 홈 화면 앱에서만 켤 수 있어요${cfg.push_sub ? ' · 지금 켜져 있어요' : ''}</small></p>
<p>열쇠: <code id="ky">${mask ? '••••••••' : esc(Core.keyText())}</code></p><div class="row2"><button id="kv">${mask ? '보기' : '가리기'}</button><button id="kc">복사</button><button id="kn">바꾸기</button></div>
<p><a href="https://github.com/${esc(Core.repo())}/actions" target="_blank" rel="noopener">Actions 기록 열기</a></p></details>
<div class="sb" id="sb" ${dirty.size || !cfgOk ? '' : 'hidden'}><button id="rv">되돌리기</button><button class="pr" id="sv">저장</button></div></div>`;
    const sp_ = $('#sp'), bar = () => { $('#sb').hidden = !(dirty.size || !cfgOk); };
    sp_.addEventListener('input', e => {
        const k = e.target.dataset && e.target.dataset.k; if (!k) return;
        dirty.add(k); bar();
        const c = e.target.parentNode.querySelector('.ct'); if (c) c.textContent = e.target.value.length + '자';
    });
    sp_.addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.k; if (k && e.target.tagName === 'SELECT') { dirty.add(k); bar(); } });
    $('#rv').onclick = async () => { dirty.clear(); newPhoto = ''; await setAv(); renderSettings(); };
    $('#sv').onclick = async () => {
        const vals = {};
        $$('[data-k]', sp_).forEach(e => { if (cfgOk && !dirty.has(e.dataset.k)) return; const v = conv(e); if (v !== null) vals[e.dataset.k] = v; });
        try {
            cfg = await Core.modifyJSON('data/config.json', {}, d => { for (const k in vals) sp(d, k, vals[k]); }, '설정');
            cfgOk = true; dirty.clear(); newPhoto = ''; toast('저장했어요'); await setAv(); renderSettings();
        } catch (e) { fail(e); }
    };
    $('#ph').onclick = () => $('#pf').click();
    $('#pf').onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        toast('올리는 중…');
        try { const r = await Core.uploadImage(f, 'profile'); newPhoto = r.path; avUrl = r.url; dirty.add('ai_photo'); renderSettings(); $('#sb').hidden = false; } catch (er) { fail(er); }
    };
    $('#ms').onclick = () => { const v = $('#mem').value; mut(d => { d.memory = Object.assign({}, d.memory, { summary: v, edited: true, at: stamp() }); }, '기억 수정').then(() => toast('저장했어요')); };
    $('#mr').onclick = () => runBusy('memory', {}, 'memory');
    $('#pg').onclick = async () => { if (await runBusy('ping', { force: 'true' }, 'ping')) toast('채팅 탭을 확인해 보세요'); };
    $('#al').onclick = async () => {
        let list = [];
        try { list = (await Core.api('/contents/data/archive')).filter(f => /^chat-\d{4}-\d{2}\.json$/.test(f.name)).map(f => f.name).sort().reverse(); } catch (e) { if (e.status !== 404) return fail(e); }
        $('#ar').innerHTML = list.map(n => `<button data-n="${n}">${n.slice(5, 12)}</button>`).join('') || '<p class="em">아직 없어요</p>';
        $$('#ar button').forEach(b => b.onclick = async () => {
            try {
                const a = (await Core.readJSON('data/archive/' + b.dataset.n, { chat: [] })).data.chat || [];
                panel(b.textContent, () => a.map(m => ({ id: m.id, at: m.at, t: (m.from === 'ai' ? aiName() : userName()) + ': ' + (vis(m.text) || '(사진)') })), false, false);
            } catch (e) { fail(e); }
        });
    };
    $('#tc').onclick = async () => { const q = await modal('<p>새 GitHub 토큰</p><input type="password" autocomplete="off"><div class="bt"><button data-v="">취소</button><button class="pr" data-v="y">저장</button></div>'); if (q.v === 'y' && q.t.trim()) { Core.token(q.t.trim()); toast('바꿨어요'); } };
    $('#td').onclick = async () => { if (await sure('이 기기의 토큰을 지울까요?')) { Core.token(''); wizard(); } };
    $('#thm').onchange = e => setTheme(e.target.value);
    $('#ct').onclick = () => copy(connCode());
    if ($('#pn1')) $('#pn1').onclick = pushOn;
    if ($('#pf0')) $('#pf0').onclick = pushOff;
    $('#kv').onclick = () => { mask = !mask; renderSettings(); };
    $('#kc').onclick = () => copy(Core.keyText());
    $('#kn').onclick = async () => {
        const q = await modal('<p>새 열쇠 (저장소 Secret 의 VAULT_KEY 와 같아야 해요)</p><input autocomplete="off"><div class="bt"><button data-v="">취소</button><button class="pr" data-v="y">저장</button></div>');
        if (q.v === 'y' && q.t.trim()) { const old = Core.keyText(); Core.keyText(q.t.trim()); try { await Core.readJSON('data/config.json', {}); toast('바꿨어요'); load(); } catch (e) { Core.keyText(old); toast('열쇠가 맞지 않아요'); } }
    };
}

boot();
})();

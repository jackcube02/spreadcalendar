(() => {
  'use strict';
  if (location.protocol === 'file:') {
    location.replace('https://spreadcalendar-seoul.sp1473079.chatgpt.site/');
    return;
  }
  try { sessionStorage.removeItem('spread.join'); } catch { /* optional */ }
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const pad = number => String(number).padStart(2, '0');
  const localDate = () => {
    const now = new Date();
    return [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-');
  };
  const dayNumber = date => Number(date.slice(-2));
  const pretty = date => date.replaceAll('-', '.');
  const monthKey = () => year + '-' + pad(month);
  const dateKey = day => monthKey() + '-' + pad(day);
  const lastDay = () => new Date(year, month, 0).getDate();
  const period = event => {
    const first = event.start.slice(0, 4) === event.end.slice(0, 4) ? 5 : 0;
    const start = pretty(event.start.slice(first));
    return event.start === event.end ? start : start + ' – ' + pretty(event.end.slice(first));
  };
  const colors = [
    ['빨강', '#ff1b0b'], ['주황', '#ff8021'], ['노랑', '#e5fa00'], ['초록', '#04e743'],
    ['민트', '#00e9c2'], ['파랑', '#1632ff'], ['보라', '#903cff'], ['분홍', '#ed00aa']
  ];

  const mobile = matchMedia('(max-width: 700px)');
  const [calendar, agenda, dayPanel, editor, picker, tooltip, notice] =
    ['#calendar', '#agenda', '#day', '#editor', '#picker', '#tooltip', '#notice'].map($);
  let year, month, pickerYear, selectedDate, editingId;
  let listMode = false, filter = '', noticeTimer;
  function message(text, undo) {
    clearTimeout(noticeTimer);
    notice.hidden = false;
    $('#notice span').textContent = text;
    const button = $('#notice button');
    button.hidden = !undo;
    button.onclick = () => { notice.hidden = true; undo?.(); };
    noticeTimer = setTimeout(() => { notice.hidden = true; }, undo ? 6500 : 3500);
  }

  const viewKey = 'spreadCalendar.month';
  let events = [], serial = null, rev = null, loadedMonth = '', requestId = 0;
  let pending = false, busy = false, editorRev, offline = false;
  [year, month] = localDate().split('-').slice(0, 2).map(Number);
  try {
    const previous = sessionStorage.getItem(viewKey);
    if (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(previous)) {
      [year, month] = previous.split('-').map(Number);
    }
  } catch { /* Session storage is optional. */ }

  function setConnection(ok) {
    if (!document.body.contains(calendar)) return;
    $('#profile').toggleAttribute('data-offline', !ok);
    $('#sync').textContent = ok ? '전체 직원과 일정 공유 중' : '연결 끊김 · 다시 연결하는 중';
    if (offline === ok) message(ok ? '다시 연결됐습니다.' : '연결이 끊겼습니다. 다시 연결하는 중입니다.');
    offline = !ok;
  }
  async function api(options, query = '') {
    const response = await fetch('/api/calendar' + query, { cache: 'no-store', signal: AbortSignal.timeout(15000), ...options });
    if (response.status === 401 || response.status === 403 && !options || response.redirected) {
      clearSession();
      throw new Error('로그인 후 다시 시도해 주세요.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '요청을 처리하지 못했습니다.');
    return data;
  }
  async function refresh(force = false) {
    if (!calendar.isConnected) return;
    if (!force && (busy || pending || document.hidden || moving || dragStart)) return;
    const token = ++requestId, key = monthKey();
    pending = true;
    try {
      const since = !force && loadedMonth === key && serial !== null ? '&since=' + serial : '';
      const result = await api(null, '?month=' + key + since);
      if (token !== requestId || key !== monthKey()) return;
      setConnection(true);
      if (result.unchanged || moving || dragStart) return;
      const changed = JSON.stringify(events.filter(e=>e.start<=dateKey(lastDay())&&e.end>=dateKey(1))) !==
        JSON.stringify(result.events.filter(e=>e.start<=dateKey(lastDay())&&e.end>=dateKey(1)));
      const firstLoad = rev === null;
      loadedMonth = key;
      events = result.events;
      serial = result.serial;
      if (!notice.hidden && rev !== null && rev !== result.rev) notice.hidden = true;
      rev = result.rev;
      const prevDirectory=directory;
      applyIdentity(result);
      if (firstLoad || changed || JSON.stringify([...prevDirectory])!==JSON.stringify(result.people.map(p=>[p.uid,p])) || $('#month').textContent !== pretty(key)) render();
      if (dayPanel.open) fillDay();
    } catch {
      if (token === requestId) setConnection(false);
    } finally {
      if (token === requestId) pending = false;
    }
  }
  function showMonth() {

    render();
    refresh(true);
  }
  async function change(payload, fromEditor = false, moved = false) {
    if (busy || rev === null) {
      const info = busy ? '저장 중입니다. 잠시 후 다시 시도해 주세요.' : '서버 연결 후 다시 시도해 주세요.';
      if (editor.open) { $('#form-error').textContent = info; $('#form-error').hidden = false; }
      else message(info);
      return;
    }
    busy = true;
    requestId++;
    notice.hidden = true;
    $('#form-error').hidden = true;
    try {
      const data = await api({
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Spread-Calendar': '1' },
        body: JSON.stringify({ rev: fromEditor && editingId ? editorRev : rev, ...payload }),
      });
      rev = data.rev;
      if (fromEditor) editor.close();
      if(payload.op==='create' && selected.size && !selected.has(uid)){selected.add(uid);saveFilter();}
      if (payload.op === 'undo' || payload.op === 'redo') {
        dayPanel.close();
        message(payload.op === 'undo' ? '실행을 취소했습니다.' : '다시 실행했습니다.');
      }
      if (payload.op === 'delete') message('일정을 삭제했습니다.', () => change({ op: 'undo' }));
      if (moved) message('일정을 이동했습니다.', () => change({op:'undo'}));
      if (moved || fromEditor || ['undo', 'redo'].includes(payload.op)) {
        if (data.start > dateKey(lastDay()) || data.end < dateKey(1)) {
          [year, month] = data.start.split('-').slice(0, 2).map(Number);
        }
        if (filter && data.done !== (filter === 'done')) filter = '';
      }
    } catch (error) {
      const text = error instanceof TypeError ? '연결을 확인한 뒤 다시 시도해 주세요.' : error.message;
      if (editor.open) {
        $('#form-error').textContent = text;
        $('#form-error').hidden = false;
      } else message(text);
    } finally {
      if ($('#month').textContent !== pretty(monthKey())) render();
      await refresh(true);
      busy = false;
    }
  }
  const icons = ['🙂','🦊','🐻','🐶','🐱','🐰','🐼','🐸','🐣','🐳','🍀','🍎','🌻','⭐','⚡','🪐'];
  let myIcon = 0, selectedIcon = 0, myName = '', latestAlert = 0;
  const account = $('#account'), team = $('#team'), inbox = $('#inbox');
  const face = i => icons[i] || icons[0];
  const chooser=$('#participants'), credentials=$('#credentials');
  let directory=new Map(), selected=new Set(), uid='', loginID='', draftAvatar='';
  const avatarOf = (id,icon) => directory.get(id)?.avatar || face(icon);
  function avatarNode(value) {
    const node=element('i','avatar');
    node.setAttribute('aria-hidden','true');
    if (value.startsWith('data:image/')) {
      const img=document.createElement('img'); img.alt=''; img.src=value;
      node.append(img);
    } else node.textContent=value;
    return node;
  }
  function signature(person,extra='') {
    const n=element('small','signature');
    n.append(avatarNode(avatarOf(person.owner||person.writer,person.icon)),
      document.createTextNode((person.nickname||person.author)+extra));
    return n;
  }
  const byline=e=>e.author;
  const personMatch=e=>!selected.size||selected.has(e.owner);
  const shown=e=>personMatch(e)&&(!filter||e.done===(filter==='done'));
  function updatePeople(data){
    directory=new Map(data.people.map(p=>[p.uid,p]));
    if(uid!==data.uid){
      uid=data.uid;
      try {selected=new Set(JSON.parse(localStorage.getItem('spreadCalendar.people.'+uid)||'[]'));} catch {selected.clear();}
    }
    loginID=data.login;
    for(const id of selected) if(!directory.has(id)) selected.delete(id);
    $('#profile i').replaceWith(avatarNode(avatarOf(uid,data.icon)));
    $('#configure').textContent=loginID?'비밀번호 변경':'아이디 · 비밀번호 설정';
    updateFilter();
  }
  function updateFilter(){
    const count=selected.size;
    const mine=count===1 && selected.has(uid);
    $('#filter-people span').textContent=!count?'전체':mine?'내 일정':count===1?directory.get([...selected][0]).nickname:count+'명';
    $('#filter-people b').textContent=count;
    $('#filter-people b').hidden=!count;
    $('#filter-people').classList.toggle('is-active',!!count);
    $('#everyone').setAttribute('aria-pressed',!count);
    $('#only-me').setAttribute('aria-pressed',mine);
    const people=[...directory.values()].sort((a,b)=>Number(b.uid===uid)-Number(a.uid===uid));
    $('#choices').replaceChildren(...people.map(p=>{
      const row=element('label','choice');
      const cb=document.createElement('input');
      cb.type='checkbox'; cb.checked=selected.has(p.uid);
      cb.onchange=()=>{
        if(cb.checked) selected.add(p.uid); else selected.delete(p.uid);
        saveFilter();
      };
      row.append(avatarNode(avatarOf(p.uid,p.icon)),element('span','',p.nickname+(p.uid===uid?' (나)':!p.active?' (이전 참여자)':'')),cb);
      return row;
    }));
  }
  function saveFilter(){
    try{localStorage.setItem('spreadCalendar.people.'+uid,JSON.stringify([...selected]));}catch{}
    updateFilter(); render();
  }
  $('#filter-people').onclick=()=>{
    chooser.showModal();
    const rect=$('#filter-people').getBoundingClientRect();
    chooser.style.margin='0';
    chooser.style.left=Math.max(14,Math.min(innerWidth-chooser.offsetWidth-14,rect.left))+'px';
    chooser.style.top=Math.max(14,Math.min(innerHeight-chooser.offsetHeight-14,rect.bottom+12))+'px';
  };
  $('#everyone').onclick=()=>{selected.clear();saveFilter();chooser.close();};
  $('#only-me').onclick=()=>{selected=new Set([uid]);saveFilter();chooser.close();};
  function setAvatar(value) {
    draftAvatar=value;
    $('#avatar-preview').replaceChildren(avatarNode(value||face(selectedIcon)));
    $('#symbol').value=value.startsWith('data:')?'':value;
    $$('#icons button').forEach((b,i)=>b.setAttribute('aria-pressed',!value&&i===selectedIcon));
  }
  $('#symbol').addEventListener('input',e=>{
    if(e.isComposing)return;
    const s=e.target.value.trim();
    const first=[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s)][0]?.segment||'';
    setAvatar(first);
  });
  $('#choose-file').onclick=()=>$('#file').click();
  $('#file').onchange=async e=>{
    const file=e.target.files[0]; e.target.value='';
    if(!file) return;
    const submit=$('#profile-form .primary');
    submit.disabled=true;
    try {
      if(file.size>12*1024*1024||!/^image\/(png|jpeg|webp|gif|avif)$/.test(file.type)) throw Error();
      const bitmap=await createImageBitmap(file);
      const side=Math.min(bitmap.width,bitmap.height);
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=128;
      canvas.getContext('2d').drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,128,128);
      bitmap.close();
      let image=canvas.toDataURL('image/webp',0.84);
      if(image.length>48000) image=canvas.toDataURL('image/jpeg',0.78);
      if(account.open) setAvatar(image);
      $('#profile-form [role=alert]').textContent='';
    }catch{ $('#profile-form [role=alert]').textContent='12MB 이하의 PNG, JPEG, WebP, GIF 또는 AVIF 이미지를 선택해 주세요.'; }
    finally{submit.disabled=false;}
  };
  async function authCommand(data){
    const response=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json','X-Spread-Calendar':'1'},body:JSON.stringify(data)});
    if(!response.ok) throw Error((await response.json()).error||'다시 시도해 주세요.');
  }
  $('#configure').onclick=()=>{
    account.close();
    const form=$('#credentials-form');
    form.reset(); form.querySelector('[role=alert]').textContent='';
    form.elements.login.value=loginID||'';
    form.elements.login.readOnly=!!loginID;
    form.elements.previous.required=!!loginID;
    $('#old-password').hidden=!loginID;
    credentials.showModal();
  };
  $('#credentials-form').onsubmit=e=>{
    e.preventDefault();
    const f=e.currentTarget;
    action(credentials,async()=>{
      await authCommand({...Object.fromEntries(new FormData(f)),op:loginID?'change':'attach'});
      f.reset();credentials.close();location.replace('/');
    });
  };
  credentials.addEventListener('close',()=>$('#credentials-form').reset());
  $('#logout').onclick=()=>action(account,async()=>{
    await authCommand({op:'logout'});
    location.replace(loginID?'/?login=1':'/signout-with-chatgpt?return_to=%2F');
  });

  const sentAt = stamp => {
    const t = new Date(stamp);
    return pad(t.getMonth()+1) + '.' + pad(t.getDate()) + ' ' + pad(t.getHours()) + ':' + pad(t.getMinutes());
  };
  function clearSession() {
    requestId++;
    events = [];
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    document.body.replaceChildren();
    location.replace('/');
  }
  async function teamAPI(input) {
    const post = typeof input !== 'string';
    const r = await fetch('/api/team' + (post ? '' : input), {
      cache: 'no-store', signal: AbortSignal.timeout(15000),
      ...(post ? { method: 'POST', headers: {'Content-Type':'application/json','X-Spread-Calendar':'1'},
        body: JSON.stringify(input) } : {}),
    });
    if (r.status === 401 || r.redirected) { clearSession(); throw new Error('다시 로그인해 주세요.'); }
    const result = await r.json();
    if (!r.ok) throw new Error(result.error);
    return result;
  }
  async function action(panel, run) {
    const error = panel.querySelector('[role=alert]');
    error.textContent = '';
    try { await run(); }
    catch (e) { error.textContent = e instanceof TypeError ? '연결 상태를 확인해 주세요.' : e.message; }
  }
  function applyIdentity(data) {
    myName = data.user;
    myIcon = data.icon;
    updatePeople(data);
    $('#user').textContent = (data.admin ? '관리자' : '참여자')+(loginID?' · '+loginID:'');
    $('#profile span').textContent = myName;
    $('#profile').title = myName + ' · 계정 및 실행 취소';
    $('#manage').hidden = !data.admin;
    $('#alerts b').hidden = !data.unread;
    $('#alerts b').textContent = data.unread > 99 ? '99+' : data.unread;
    $('#alerts').setAttribute('aria-label', '댓글 알림 ' + data.unread + '개');
    if (inbox.open) loadInbox();
    if (team.open) loadPeople();
    if (editor.open && editingId) loadComments(editingId);
  }
  function pickIcon(index) {
    selectedIcon = index;
    setAvatar('');
  }
  icons.forEach((icon,i) => {
    const b = button('',icon,()=>pickIcon(i));
    b.textContent = icon;
    $('#icons').append(b);
  });
  $('#profile').onclick = () => {
    $('#nickname').value = myName;
    pickIcon(myIcon);
    setAvatar(directory.get(uid)?.avatar||'');
    $('#profile-form [role=alert]').textContent = '';
    account.showModal();
  };
  $('#profile-form').onsubmit = e => {
    e.preventDefault();
    action(account,async()=>{
      await teamAPI({op:'profile',nickname:$('#nickname').value.trim(),icon:selectedIcon,avatar:draftAvatar});
      account.close();
      await refresh(true);
      message('프로필을 저장했습니다.');
    });
  };
  $('#manage').onclick = () => {
    account.close();
    $('#link-result').hidden = true;
    $('#invitation').reset();
    team.showModal();
    loadPeople();
  };
  function loadPeople() {
    return action(team, async()=>{
      const {people,links,self} = await teamAPI('?members');
      function show(line,entries,invited) {
        line.replaceChildren();
        if (!entries.length) return;
        line.append(element('h3','', (invited ? '초대 대기 ' : '참여자 ') + entries.length));
        for (const item of entries) {
          const row = element('div','person-row pair');
          const text = element('div','');
          text.append(invited?element('div','','초대 링크 · '+item.id.slice(0,6)):signature({...item,owner:item.id}),
            element('small','',invited ? sentAt(item.expires)+' 만료' : item.login));
          row.append(text);
          if (item.id === self) row.append(element('small','','관리자'));
          else {
            const label = invited ? '초대 취소' : '삭제';
            const remove = button('quiet',(item.login||item.id)+' '+label,()=>{
              if (!invited && !confirm(item.nickname+' 님의 접근을 차단할까요? 작성한 일정과 댓글은 남습니다.')) return;
              action(team,async()=>{
                await teamAPI({op:invited?'revoke':'remove',id:item.id});
                if ($('#link-result').dataset.id === item.id) $('#link-result').hidden = true;
                await loadPeople();
              });
            });
            remove.textContent = label;
            row.append(remove);
          }
          line.append(row);
        }
      }
      show($('#people'),people,false);
      show($('#pending'),links,true);
    });
  }
  $('#invitation').onsubmit = e => {
    e.preventDefault();
    action(team,async()=>{
      const {token,id} = await teamAPI({op:'invite'});
      $('#link-result').hidden = false;
      $('#link-result').dataset.id = id;
      $('#link-result input').value = location.origin + '/?join=1#join=' + token;
      $('#copy').textContent = '복사';
      $('#invitation').reset();
      await loadPeople();
    });
  };
  team.addEventListener('close',()=>{ $('#link-result input').value = ''; });
  $('#copy').onclick = async()=>{
    const input = $('#link-result input');
    input.select();
    try { await navigator.clipboard.writeText(input.value); $('#copy').textContent = '복사됨'; }
    catch { $('#team [role=alert]').textContent = '선택된 링크를 직접 복사해 주세요.'; }
  };
  let threadSequence = 0;
  async function loadComments(id) {
    const seq = ++threadSequence;
    await action($('#thread'),async()=>{
      const {comments} = await teamAPI('?thread='+id);
      if (seq !== threadSequence || id !== editingId || !editor.open) return;
      $('#comment-count').textContent = comments.length;
      $('#comments').replaceChildren(...comments.map(c=>{
        const row = element('div','comment');
        row.append(signature(c,' · '+sentAt(c.sent)),
          element('div','',c.body));
        return row;
      }));
      $('#comments').scrollTop = $('#comments').scrollHeight;
    });
  }
  $('#comment-form').onsubmit = e => {
    e.preventDefault();
    const field = $('#comment-form textarea'), submit = $('#comment-form button'), id = editingId;
    if (!field.value.trim() || submit.disabled) return;
    submit.disabled = true;
    action($('#thread'),async()=>{
      await teamAPI({op:'comment',id,body:field.value});
      if (id === editingId) field.value = '';
      await refresh(true);
    }).finally(()=>{submit.disabled=false;});
  };
  $('#comment-form textarea').onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
      e.preventDefault();
      $('#comment-form').requestSubmit();
    }
  };
  function loadInbox() {
    return action(inbox,async()=>{
      const {alerts,seen} = await teamAPI('?alerts');
      latestAlert = alerts[0]?.id || 0;
      $('#read-all').hidden = latestAlert <= seen;
      $('#feed').replaceChildren(...alerts.map(c=>{
        const b = button('alert-row',c.name+' 댓글 보기',()=>action(inbox,async()=>{
          const {event} = await teamAPI('?thread='+c.event);
          await teamAPI({op:'seen',id:c.id});
          inbox.close();
          if (event.start>dateKey(lastDay()) || event.end<dateKey(1)) [year,month]=event.start.split('-').slice(0,2).map(Number);
          await refresh(true);
          openEditor(event.start,events.find(e=>e.id===event.id)||event);
          $('#thread').scrollIntoView({block:'nearest'});
        }));
        b.classList.toggle('unread',c.id>seen);
        b.append(signature(c,' · '+sentAt(c.sent)),
          element('strong','',c.name),element('span','',c.body));
        return b;
      }));
      if (!alerts.length) $('#feed').append(element('p','hint','아직 새 댓글이 없습니다.'));
    });
  }
  $('#alerts').onclick = () => { inbox.showModal(); loadInbox(); };
  $('#read-all').onclick = () => action(inbox,async()=>{
    await teamAPI({op:'seen',id:latestAlert});
    await refresh(true);
  });
  for (const op of ['undo', 'redo']) {
    $('#' + op).onclick = () => { $('#account').close(); change({ op }); };
  }
  function onDate(date) {
    return events.filter(event => shown(event) && event.start <= date && event.end >= date);
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function button(className, label, action) {
    const node = element('button', className);
    node.type = 'button';
    node.setAttribute('aria-label', label);
    node.onclick = action;
    return node;
  }
  function paint(node, event) {
    node.style.setProperty('--color', colorHex(event.color));
    node.classList.toggle('custom-swatch',event.color>=8);
    if (event.done) {
      node.classList.add('completed');
      node.append($('.filters .swatch svg').cloneNode(true));
    }
  }
  function position(panel, anchor) {
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const gap = 14;
    const width = panel.offsetWidth, height = panel.offsetHeight;
    let x = rect.right + gap, y = rect.top;
    if (panel === picker) { x = rect.left; y = rect.bottom + gap; }
    else if (panel === tooltip) {
      x = rect.left + (rect.width - width) / 2;
      y = rect.top - height - gap;
      if (y < gap) y = rect.bottom + gap;
    } else if (x + width + gap > innerWidth) x = rect.left - width - gap;
    panel.style.margin = '0';
    panel.style.left = Math.max(gap, Math.min(x, innerWidth - width - gap)) + 'px';
    panel.style.top = Math.max(gap, Math.min(y, innerHeight - height - gap)) + 'px';
  }
  function hideTooltip() { tooltip.hidden = true; }
  function addMarker(row, event, column, lane, index, span, tail, resumes, continues) {
    const label = event.name + ' · ' + byline(event) + ' · ' + period(event) + (event.done ? ' · 완료' : '');
    const mark = button('mark', label + (event.mine ? ' 수정' : ' 보기'), () => openEditor(event.start, event));
    paint(mark, event);
    for (const [key, value] of Object.entries({ col: column, lane, index, span, tail })) {
      mark.style.setProperty('--' + key, value);
    }
    if (event.start !== event.end) {
      mark.classList.add('range');
      mark.style.setProperty('--text', !event.done && isDark(event.color) ? '#fff' : '#080808');
      mark.append(element('span','bar-title',event.name));
    }
    if (event.mine) attachMove(mark,event,column);
    function show() {
      tooltip.replaceChildren(document.createTextNode(event.name),
        signature(event,' · ' + period(event) + (event.done ? ' · 완료' : ' · 미완료')));
      tooltip.hidden = false;
      position(tooltip, mark);
    }
    mark.onpointerenter = e => { if (e.pointerType === 'mouse' && !dragStart && !moving) show(); };
    mark.onfocus = () => { if (mark.matches(':focus-visible')) show(); };
    mark.onpointerleave = mark.onblur = hideTooltip;
    row.append(mark);
  }

  // Keep a captured pointer on the original segment as the preview crosses rows.
  let moving = null;
  const shiftedDate = (value, days) => {
    const d = new Date(value + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate()+days);
    return d.toISOString().slice(0,10);
  };
  function attachMove(mark,event,column) {
    mark.classList.add('movable');
    mark.addEventListener('pointerdown',e=>{
      if (e.button !== 0 || !e.isPrimary || busy || moving) return;
      const row = mark.parentNode;
      const cell = row.querySelector('.day').getBoundingClientRect();
      const cols = mobile.matches ? 5 : 10;
      const step = (row.clientWidth-cell.width)/(cols-1);
      const stride = calendar.children[1].offsetTop-calendar.children[0].offsetTop;
      moving = {mark,event,cols,step,stride,dx:0,dy:0,delta:0,x:e.clientX,y:e.clientY,pointer:e.pointerId,active:false};
      mark.setPointerCapture(e.pointerId);
    });
    mark.addEventListener('pointermove',e=>{
      if (!moving || moving.mark!==mark || moving.pointer!==e.pointerId) return;
      const m=moving;
      const dx=e.clientX-m.x, dy=e.clientY-m.y;
      if (!m.active && Math.hypot(dx,dy)<6) return;
      m.active=true;
      mark.classList.add('holding');
      const n=Math.round(dx/m.step)+m.cols*Math.round(dy/m.stride);
      const start=shiftedDate(event.start,n),end=shiftedDate(event.end,n);
      if (start<'1000-01-01'||end>'9999-12-31'||end.startsWith('+')) return;
      m.delta=n;
      mark.style.transform='translate3d('+dx+'px,'+dy+'px,0)';
      tooltip.textContent=period({start,end})+'  ('+(n>0?'+':'')+n+'일)';
      tooltip.hidden=false;
      position(tooltip,mark);
      for (const day of $$('.day')) day.classList.toggle('picking',day.dataset.date>=start&&day.dataset.date<=end);
    });
    mark.addEventListener('pointerup',e=>{
      if (!moving || moving.pointer!==e.pointerId) return;
      const {active,delta}=moving;
      stopMove();
      if (active) {
        mark.onclick = ev=>ev.preventDefault();
        setTimeout(()=>{mark.onclick=()=>openEditor(event.start,event);},250);
        if (delta) moveBy(event,delta);
      }
    });
    mark.addEventListener('lostpointercapture',()=>{if(moving?.mark===mark)stopMove();});
    mark.onkeydown = e=>{
      if (e.shiftKey && ['ArrowLeft','ArrowRight'].includes(e.key)) {
        e.preventDefault(); e.stopPropagation(); moveBy(event,e.key==='ArrowLeft'?-1:1);
      }
    };
  }
  function moveBy(event,delta) {
    const {name,color,done,memo,id}=event;
    change({op:'edit',id,fields:{name,color,done,memo,start:shiftedDate(event.start,delta),
      end:shiftedDate(event.end,delta)}},false,true);
  }
  function stopMove(){
    if (!moving) return;
    moving.mark.classList.remove('holding');
    moving.mark.style.transform='';
    moving=null;
    hideTooltip();
    cancelDrag();
  }
  window.addEventListener('blur',stopMove);
  window.addEventListener('pointercancel',stopMove);

  // Drag between date numbers to prefill a range. Touch keeps native scrolling.
  let dragStart, dragEnd;
  function cancelDrag() {
    dragStart = dragEnd = null;
    calendar.classList.remove('dragging');
    for (const day of $$('.picking')) day.classList.remove('picking');
  }
  calendar.addEventListener('pointerdown', e => {
    const day = e.target.closest('.day');
    if (!day || e.pointerType !== 'mouse' || e.button !== 0) return;
    dragStart = dragEnd = day.dataset.date;
  });
  calendar.addEventListener('pointerover', e => {
    if (!dragStart || !(e.buttons & 1)) return;
    const day = e.target.closest('.day');
    if (!day || day.dataset.date === dragEnd) return;
    dragEnd = day.dataset.date;
    const [first, last] = [dragStart, dragEnd].sort();
    calendar.classList.toggle('dragging', first !== last);
    for (const item of $$('.day')) {
      const date = item.dataset.date;
      item.classList.toggle('picking', first !== last && first <= date && date <= last);
    }
    hideTooltip();
  });
  window.addEventListener('pointerup', e => {
    if (!dragStart) return;
    const [first, last] = [dragStart, dragEnd].sort();
    cancelDrag();
    if (first !== last && calendar.contains(e.target)) openEditor(first, null, last);
  });
  window.addEventListener('pointercancel', cancelDrag);
  window.addEventListener('blur', cancelDrag);

  // Lay out each visible row independently. Overlapping ranges occupy separate lanes.
  function renderCalendar(items) {
    calendar.replaceChildren();
    const columns = mobile.matches ? 5 : 10;
    calendar.style.setProperty('--cols', columns);
    const today = localDate();
    for (let first = 1; first <= 31; first += columns) {
      const last = Math.min(first + columns - 1, lastDay());
      const row = element('div', 'week');
      const occupancy = Array.from({ length: columns }, () => new Set());
      const daily = Array(columns).fill(0);
      for (let d = first; d <= last; d++) {
        const date = dateKey(d);
        const count = onDate(date).length;
        const title = year + '년 ' + month + '월 ' + d + '일';
        const day = button('day', title + (count ? ' 일정 ' + count + '개' : ' 일정 추가'), () => {
          if (count) openDay(date, day);
          else openEditor(date);
        });
        day.style.setProperty('--col', d - first);
        day.textContent = d;
        day.dataset.date = date;
        if (date === today) {
          day.classList.add('current');
          day.setAttribute('aria-current', 'date');
          day.title = '오늘';
        }
        row.append(day);
      }
      const visible = items.filter(e => e.start <= dateKey(last) && e.end >= dateKey(first));
      let lanes = 0;
      const extra = Array(columns).fill(0);
      for (const event of visible.filter(e => e.start !== e.end)) {
        const resumes = event.start < dateKey(first), continues = event.end > dateKey(last);
        const from = resumes ? first : dayNumber(event.start);
        const to = continues ? last : dayNumber(event.end);
        const cells = occupancy.slice(from - first, to - first + 1);
        let lane = 0;
        while (cells.some(cell => cell.has(lane))) lane++;
        cells.forEach(cell => cell.add(lane));
        if (lane >= 2) {
          for (let i = from; i <= to; i++) extra[i - first]++;
          continue;
        }
        addMarker(row, event, from - first, lane, 0, to - from, 1, resumes, continues);
        lanes = Math.max(lanes, lane + 1);
      }
      for (const event of visible.filter(e => e.start === e.end)) {
        const column = dayNumber(event.start) - first;
        const n = daily[column]++;
        const lane = Math.max(-1, ...occupancy[column]) + 1 + Math.floor(n / 3);
        if (lane >= 2) { extra[column]++; continue; }
        addMarker(row, event, column, lane, n % 3, 0, 0, false, false);
        lanes = Math.max(lanes, lane + 1);
      }
      extra.forEach((n, i) => {
        if (!n) return;
        const day = row.children[i];
        const more = button('more', n + '개 일정 더 보기', () => openDay(day.dataset.date, day));
        more.textContent = '+' + n;
        more.style.setProperty('--col', i);
        row.append(more);
      });
      row.style.setProperty('--lanes', lanes);
      calendar.append(row);
    }
  }

  function task(event) {
    const row = element('div', 'task');
    const action = event.done ? '완료 취소' : '완료 처리';
    const toggle = button('task-toggle', event.name + ' ' + action, () => {
      const { id, name, start, end, color, done, memo } = event;
      change({ op: 'edit', id, fields: { name, start, end, color, memo, done: !done } });
    });
    toggle.disabled = !event.mine;
    toggle.title = event.mine ? action : event.author;
    paint(toggle, event);
    const info = button('task-info', event.name + (event.mine ? ' 수정' : ' 보기'), () => openEditor(event.start, event));
    info.append(element('span', '', event.name), signature(event, ' · ' + period(event)));
    row.append(toggle, info);
    return row;
  }
  function fillDay() {
    $('#tasks').replaceChildren(...onDate(selectedDate).map(task));
  }
  function openDay(date, anchor) {
    selectedDate = date;
    $('#date-title').textContent = pretty(date);
    fillDay();
    dayPanel.showModal();
    position(dayPanel, anchor);
  }
  function renderList(items) {
    agenda.replaceChildren(...items.map(task));
    if (!items.length) {
      const empty = element('div', 'empty', filter || selected.size ? '조건에 맞는 일정이 없습니다.' : '이번 달 일정이 없습니다.');
      const add = button('', '일정 추가', () => openEditor(defaultDate()));
      add.textContent = '일정 추가';
      empty.append(add);
      agenda.append(empty);
    }
  }

  function render() {
    hideTooltip();
    if (dragStart) cancelDrag();
    try { sessionStorage.setItem(viewKey, monthKey()); } catch { /* View remains temporary. */ }
    const monthLabel = pretty(monthKey());
    $('#month').textContent = monthLabel;
    $('#month').setAttribute('aria-label', monthLabel + ' 연도와 월 선택');
    document.title = monthLabel + ' · spreadCalendar';
    $('.navigation .prev').disabled = year === 1000 && month === 1;
    $('.navigation .next').disabled = year === 9999 && month === 12;
    const first = dateKey(1), last = dateKey(lastDay());
    const items = events.filter(e => personMatch(e) && e.start <= last && e.end >= first)
      .sort((a, b) => a.start.localeCompare(b.start));
    for (const btn of $$('.filters button')) {
      const { status } = btn.dataset;
      btn.querySelector('b').textContent = items.filter(e => e.done === (status === 'done')).length;
      btn.setAttribute('aria-pressed', filter === status);
      btn.title = filter === status ? '전체 일정 보기' : (status === 'done' ? '완료만 보기' : '남은 일정만 보기');
    }
    const visible = items.filter(e => !filter || e.done === (filter === 'done'));
    calendar.hidden = listMode;
    agenda.hidden = !listMode;
    $('#view span').textContent = listMode ? '달력' : '목록';
    $('#view').setAttribute('aria-label', listMode ? '달력 보기' : '일정 목록 보기');
    $('#view use').setAttribute('href', listMode ? '#grid' : '#list');
    if (listMode) renderList(visible);
    else renderCalendar(visible);
  }

  // Values 0–7 retain the existing palette. Further values store 24-bit RGB.
  const colorHex=value=>colors[value]?.[1]||'#'+(value-8).toString(16).padStart(6,'0');
  const channels=[$('#red'),$('#green'),$('#blue')];
  const custom=()=>Number.parseInt($('#spectrum').value.slice(1),16)+8;
  function isDark(n){
    const linear=colorHex(n).slice(1).match(/../g).map(h=>parseInt(h,16)/255)
      .map(v=>v<=0.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));
    return .2126*linear[0]+.7152*linear[1]+.0722*linear[2]<.18;
  }
  function setColor(value,keepFocus=false) {
    const hex=colorHex(value);
    $('#spectrum').value=hex;
    $('#use-rgb').setAttribute('aria-pressed',value>=8);
    $$('#colors input').forEach((input,i)=>{input.checked=i===value;});
    channels.forEach((c,i)=>{
      c.required=value>=8;
      if(!keepFocus||c!==document.activeElement) c.value=parseInt(hex.slice(1+2*i,3+2*i),16);
    });
  }
  for(const c of channels)c.oninput=()=>{
    setColor(8+channels.reduce((sum,input)=>sum*256+Math.min(255,Math.max(0,Math.trunc(Number(input.value)||0))),0),true);
  };
  $('#colors').onchange=e=>setColor(Number(e.target.value));
  $('#spectrum').oninput=$('#use-rgb').onclick=()=>setColor(custom());

  const defaultDate = () => localDate().startsWith(monthKey()) ? localDate() : dateKey(1);
  colors.forEach(([label, color], index) => {
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'color';
    input.value = index;
    input.title = label;
    input.setAttribute('aria-label', label);
    input.style.setProperty('--color', color);
    $('#colors').append(input);
  });
  function openEditor(date, event, until = date) {
    hideTooltip();
    dayPanel.close();
    editingId = event?.id;
    editorRev = rev;
    const readOnly = !!event && !event.mine;
    $('#author').hidden = !event;
    $('#author').replaceChildren(...(event?[signature(event)]:[]));
    $('#memo').value = event?.memo || '';
    $('#memo').readOnly = readOnly;
    $('#memo').style.height = '';
    if(readOnly) requestAnimationFrame(()=>{const t=$('#memo'); t.style.height=t.scrollHeight+'px';});
    $('#memo-label').hidden = readOnly && !event.memo;
    $('#thread').hidden = !event;
    $('#comment-form').reset();
    $('#comment-count').textContent = '';
    $('#comments').replaceChildren();
    $('#date-menu').hidden=true;
    editor.classList.toggle('readonly',readOnly);
    if (event) loadComments(event.id);
    $('#form-error').hidden = true;
    for (const input of $$('#event-form input')) input.disabled = readOnly;
    $('.form-actions').hidden = readOnly;
    $('#form-title').textContent = readOnly ? '일정 보기' : event ? '일정 수정' : '일정 추가';
    $('#save').textContent = event ? '저장' : '추가';
    $('#remove').hidden = !event;
    $('#name').value = event?.name || '';
    $('#name').setCustomValidity('');
    $('#start').value = date;
    $('#end').value = event?.end || until;
    $('#end').min = date;
    $('#completed').checked = !!event?.done;
    setColor(event?.color??0);
    editor.showModal();
    editor.scrollTop=0;
    if (!readOnly) $('#name').focus();
  }
  $('#name').oninput = () => $('#name').setCustomValidity('');
  const menu = $('#date-menu');
  let picking, dateCursor;
  function pickDate(field) {
    picking=field;
    const raw=field.value || $('#start').value || defaultDate();
    dateCursor=new Date(raw.slice(0,7)+'-01T12:00:00');
    menu.hidden=false;
    drawDates();
    menu.scrollIntoView({block:'nearest'});
  }
  function drawDates() {
    const y=dateCursor.getFullYear(), m=dateCursor.getMonth()+1;
    const month=y+'-'+pad(m);
    $('#date-menu strong').textContent=(picking.id==='start'?'시작일':'종료일')+' · '+pretty(month);
    $('#earlier').disabled=y===1000&&m===1;
    $('#later').disabled=y===9999&&m===12;
    const grid=$('#date-cells');
    grid.replaceChildren(...Array.from('일월화수목금토',d=>element('small','',d)));
    const length=new Date(y,m,0).getDate();
    for(let d=1;d<=length;d++) {
      const value=month+'-'+pad(d);
      const pick=button('date-choice',pretty(value),()=>{
        picking.value=value;
        if (picking.id==='start') setStart();
        else { menu.hidden=true; $('#end').focus({preventScroll:true}); }
      });
      pick.textContent=d;
      if(d===1) pick.style.gridColumnStart=String(dateCursor.getDay()+1);
      if(value===picking.value) pick.classList.add('selected');
      if(value<picking.min) pick.disabled=true;
      grid.append(pick);
    }
  }
  function setStart(){
    const start=$('#start').value, end=$('#end');
    if(!start || !$('#start').validity.valid) return;
    if(end.value===end.min || end.value<start) end.value=start;
    end.min=start;
    end.focus({preventScroll:true});
    pickDate(end);
  }
  $('#earlier').onclick=()=>{dateCursor.setMonth(dateCursor.getMonth()-1);drawDates();};
  $('#later').onclick=()=>{dateCursor.setMonth(dateCursor.getMonth()+1);drawDates();};
  $('#start').onchange=setStart;
  $('#end').onchange=()=>{menu.hidden=true;};
  for(const input of $$('.dates input')){
    input.onclick=e=>{ e.preventDefault(); pickDate(input); };
  }
  editor.addEventListener('pointerdown',e=>{
    if(!e.target.closest('.dates,#date-menu') && !menu.hidden && !e.target.closest('#event-form')) menu.hidden=true;
  });
  editor.addEventListener('click',e=>{
    if (!e.target.closest('.dates,#date-menu,.date-choice') && !menu.hidden && !e.target.closest('#earlier,#later')) menu.hidden=true;
  });
  editor.addEventListener('cancel',e=>{if(!menu.hidden){e.preventDefault();menu.hidden=true;}});
  $('#event-form').onsubmit = e => {
    e.preventDefault();
    const name = $('#name').value.trim();
    if (!name) {
      $('#name').setCustomValidity('일정 제목을 입력해 주세요.');
      $('#name').reportValidity();
      return;
    }
    if ($('#name').disabled) return;
    const fields = { name, memo:$('#memo').value, start: $('#start').value, end: $('#end').value,
      color: Number($('#colors input:checked')?.value??custom()), done: $('#completed').checked };
    change(editingId ? { op: 'edit', id: editingId, fields } : { op: 'create', fields }, true);
  };
  $('#remove').onclick = () => change({ op: 'delete', id: editingId }, true);
  $('#day-add').onclick = () => openEditor(selectedDate);
  $('#add').onclick = () => openEditor(defaultDate());
  $('#view').onclick = () => { listMode = !listMode; render(); };
  for (const btn of $$('.filters button')) {
    btn.onclick = () => { filter = filter === btn.dataset.status ? '' : btn.dataset.status; render(); };
  }
  let slide;
  function shiftMonth(delta) {
    slide?.cancel();
    const next = new Date(year, month - 1 + delta, 1);
    if (next.getFullYear() < 1000 || next.getFullYear() > 9999) return;
    year = next.getFullYear();
    month = next.getMonth() + 1;
    showMonth();
    if (!listMode && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      slide=calendar.animate([{ transform: 'translate3d(0,' + (delta * 30) + 'px,0)', opacity: .65 },
        { transform: 'translateY(0)', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.22,.8,.22,1)' });
    }
  }
  $('.navigation .prev').onclick = () => shiftMonth(-1);
  $('.navigation .next').onclick = () => shiftMonth(1);
  $('.today-btn').onclick = () => {
    [year, month] = localDate().split('-').slice(0, 2).map(Number);
    filter = '';
    listMode = false;
    showMonth();
    $('.current').scrollIntoView({ block: 'nearest' });
  };
  function fillPicker() {
    $('.pick-head strong').textContent = pickerYear;
    $('#picker .prev').disabled = pickerYear === 1000;
    $('#picker .next').disabled = pickerYear === 9999;
    $('#months').replaceChildren();
    for (let i = 1; i <= 12; i++) {
      const option = button(year === pickerYear && i === month ? 'selected' : '', i + '월', () => {
        year = pickerYear;
        month = i;
        picker.close();
        showMonth();
      });
      option.textContent = pad(i);
      $('#months').append(option);
    }
  }
  $('#month').onclick = () => {
    pickerYear = year;
    fillPicker();
    picker.showModal();
    position(picker, $('#month'));
  };
  $('#picker .prev').onclick = () => { pickerYear--; fillPicker(); };
  $('#picker .next').onclick = () => { pickerYear++; fillPicker(); };
  for (const panel of $$('dialog')) {
    panel.querySelector('.close')?.addEventListener('click', () => panel.close());
    panel.addEventListener('click', e => {
      if (e.target !== panel) return;
      const rect = panel.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) panel.close();
    });
  }
  window.addEventListener('keydown', e => {
    if (moving) { if(e.key==='Escape') stopMove(); return; }
    if (team.open || inbox.open || chooser.open || credentials.open) return;
    if (e.isComposing || e.altKey || e.target.matches('input,textarea,[contenteditable]')) return;
    if (e.ctrlKey || e.metaKey) {
      if ((e.code === 'KeyZ' || e.key.toLowerCase() === 'z') && !editor.open && !picker.open) {
        e.preventDefault();
        if ($('#account').open) $('#account').close();
        if (!e.repeat) change({ op: e.shiftKey ? 'redo' : 'undo' });
      }
      return;
    }
    if ($('dialog[open]')) return;
    if (['ArrowLeft','ArrowUp','ArrowRight','ArrowDown'].includes(e.key)) {
      e.preventDefault();
      shiftMonth(['ArrowLeft','ArrowUp'].includes(e.key) ? -1 : 1);
    }
    if (e.key.toLowerCase() === 'n') openEditor(defaultDate());
    if (e.key === 'Escape' && dragStart) { cancelDrag(); return; }
    if (e.key === 'Escape') { hideTooltip(); filter = ''; render(); }
  });
  window.addEventListener('resize', () => {
    hideTooltip();
    if (picker.open) position(picker, $('#month'));
    if (dayPanel.open) position(dayPanel, $$('.day')[dayNumber(selectedDate) - 1]);
  });
  mobile.addEventListener('change', render);
  window.addEventListener('scroll', hideTooltip);
  let total = 0, lastWheel = -Infinity, flippedAt = -Infinity, previous = 0;
  const canFlip = () => !listMode && !$('dialog[open]') && !dragStart && !moving && !busy;
  function atLimit(direction) {
    return direction < 0 ? scrollY <= 2 : scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  }
  window.addEventListener('wheel', e => {
    if (!canFlip() || e.ctrlKey || e.metaKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const now=performance.now(), dy=e.deltaY*(e.deltaMode===1?20:e.deltaMode===2?innerHeight:1);
    const gap=now-lastWheel;
    const reverse=dy*previous<0 && Math.abs(dy)>2;
    const impulse=Math.abs(dy)>Math.max(12,Math.abs(previous)*1.55);
    if (gap>110 || reverse) total=0;
    lastWheel=now;
    previous=dy;
    if (!atLimit(dy)) { flippedAt=now; total=0; return; }
    e.preventDefault();
    if (now-flippedAt<220 && !reverse) return;
    if (gap<=110 && !reverse && !impulse && total===0 && now-flippedAt<800) return;
    if (Math.abs(dy)<1.5) return;
    total+=dy;
    if (Math.abs(total)>=38) {
      shiftMonth(Math.sign(total));
      total=0;
      flippedAt=now;
    }
  }, {passive:false});
  let touch;
  calendar.addEventListener('touchstart', e => {
    touch = !e.target.closest('.movable') && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY,
      top: atLimit(-1), bottom: atLimit(1) } : null;
  }, { passive: true });
  calendar.addEventListener('touchend', e => {
    if (!touch || !canFlip()) return;
    const dy = touch.y - e.changedTouches[0].clientY;
    const dx = touch.x - e.changedTouches[0].clientX;
    if (Math.abs(dy) > Math.max(55, Math.abs(dx) * 1.3) && (dy > 0 ? touch.bottom : touch.top)) {
      shiftMonth(Math.sign(dy));
    }
    touch = null;
  });
  let today = localDate();
  function tick() {
    if (today !== localDate()) { today = localDate(); render(); }
    refresh();
  }
  window.addEventListener('focus', tick);
  document.addEventListener('visibilitychange', tick);
  setInterval(tick, 1800);
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  showMonth();
})();

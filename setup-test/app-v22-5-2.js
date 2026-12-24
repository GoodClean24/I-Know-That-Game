
(() => {
  'use strict';

  const BUILD = '3.1.8-party-v22.5.2';
  const Q = window.IKT_QUESTIONS;
  const FIREBASE_CONFIG = window.IKT_FIREBASE_CONFIG || {};
  const params = new URLSearchParams(location.search);
  const VIEW = window.IKT_VIEW || (params.get('view') === 'tv' ? 'tv' : params.get('view') === 'player' ? 'player' : 'host');
  // Environment is configured by release HTML, never via a URL override.
  const ENV = window.IKT_ENV === 'live' ? 'live' : 'staging';
  const PRACTICE = params.get('practice') === '1';
  const ENV_SUFFIX = ENV === 'live' ? '' : '_SETUP_TEST';
  const SESSION_SUFFIX = ENV_SUFFIX + (PRACTICE ? '_PRACTICE' : '');
  const GAME_CODE = 'FAMILY_MAIN' + SESSION_SUFFIX;
  const ROSTER_DOC = 'FAMILY_ROSTER' + SESSION_SUFFIX;
  const USED_DOC = 'FAMILY_QUESTION_HISTORY' + ENV_SUFFIX;
  const storageSuffix = ENV + (PRACTICE ? '-practice' : '');
  function routeUrl(file, practice=PRACTICE){
    const url = new URL(file, location.href);
    if(practice) url.searchParams.set('practice','1');
    return url.href;
  }
  function practiceLinks(){
    return '<div class="home-join-copy" style="padding:12px 0">'+
      '<h2 style="color:'+(PRACTICE?'#f1ce71':'#9ddacc')+'">'+(PRACTICE?'PRACTICE MODE — NO QUESTIONS ARCHIVED':ENV==='staging'?'STAGING — LIVE HISTORY IS UNTOUCHED':'LIVE GAME — QUESTIONS ARE ARCHIVED')+'</h2>'+
      '<div style="display:flex;flex-wrap:wrap;gap:12px;margin:10px 0">'+
      '<a class="secondary" href="'+esc(routeUrl('tv.html'))+'" target="_blank" rel="noopener">OPEN TV</a>'+
      '<a class="secondary" href="'+esc(routeUrl('player.html'))+'" target="_blank" rel="noopener">OPEN PHONE JOIN</a>'+
      '<a class="secondary" href="'+esc(routeUrl('index.html',!PRACTICE))+'">'+(PRACTICE?'EXIT PRACTICE MODE':'ENTER PRACTICE MODE')+'</a></div></div>';
  }
  const REQUESTED_CODE = GAME_CODE;
  const app = document.getElementById('app');

  const MODES = {
    trivia:{label:'TRIVIA GAME', total:30},
    showdown:{label:'FAMILY SHOWDOWN', total:20}
  };

  const deepClone = obj => JSON.parse(JSON.stringify(obj));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
  const visualAssetHtml = (item, extraClass='') => {
    if(item?.visualSrc){
      const portrait = item.category==='WHO AM I?' ? ' portrait' : '';
      return `<div class="visual-image-frame ${esc(extraClass)}${portrait}">
        <img src="${esc(item.visualSrc)}" alt="Trivia visual" referrerpolicy="no-referrer"
          onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
        <div class="visual-fallback" style="display:none">${esc(item.visual||'?')}</div>
      </div>`;
    }
    return `<div class="visual-text-fallback ${esc(extraClass)}">${esc(item?.visual||item?.icon||'?')}</div>`;
  };
  const uid = () => Math.random().toString(36).slice(2,9);
  const code4 = () => {
    const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s=''; for(let i=0;i<4;i++) s += chars[Math.floor(Math.random()*chars.length)];
    return s;
  };
  const now = () => Date.now();

  class Cloud {
    constructor(){
      this.db = null;
      this.enabled = Boolean(FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.apiKey);
      if(this.enabled){
        try{
          if(!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
          this.db = firebase.firestore();
          // More reliable for Safari / AirPlay testing environments.
          try{
            this.db.settings({
              experimentalAutoDetectLongPolling:true,
              useFetchStreams:false
            });
          }catch(settingsErr){
            console.warn('Firestore transport settings already applied', settingsErr);
          }
        }catch(err){
          console.error(err);
          this.enabled = false;
        }
      }
    }

    gameDoc(code){ return this.db.collection('iktGameStates').doc(code); }
    displayDoc(code){ return this.db.collection('iktDisplays').doc(code); }
    rosterDoc(){ return this.gameDoc(ROSTER_DOC); }
    usedDoc(){ return this.gameDoc(USED_DOC); }
    async loadUsed(){
      if(PRACTICE)throw new Error('Practice must never access permanent question history.');
      if(!this.enabled)throw new Error('Shared question history is unavailable.');
      const snap=await this.usedDoc().get({source:'server'});
      return new Set(snap.exists?(snap.data().usedKeys||[]):[]);
    }
    // Transaction prevents two sessions from claiming the same question.
    async reserveQuestion(candidates,mode){
      if(PRACTICE)throw new Error('Practice cannot archive questions.');
      if(!['trivia','showdown'].includes(mode))throw new Error('Invalid game mode for question history.');
      if(!this.enabled)throw new Error('Shared question history is unavailable.');
      if(!candidates.length)throw new Error('No unused questions remain.');
      return this.db.runTransaction(async tx=>{
        const ref=this.usedDoc(), snap=await tx.get(ref);
        const used=new Set(snap.exists?(snap.data().usedKeys||[]):[]);
        const q=candidates.find(q=>!used.has(questionKey(q)));
        if(!q)throw new Error('No unused questions remain. Add new questions before continuing.');
        const key=questionKey(q), stamp=Date.now();
        used.add(key);
        // Archive before opening a question, including any question later passed,
        // changed, timed out or abandoned. Never release history on Undo.
        tx.set(ref,{usedKeys:[...used],updatedAtMs:stamp,
          usedRecords:{[key]:{questionId:q.id,mode,reservedAtMs:stamp}}},{merge:true});
        return q.id;
      });
    }
    subscribeRoster(cb){
      if(!this.enabled) return () => {};
      return this.rosterDoc().onSnapshot(s => cb(s.exists ? (s.data().members || {}) : {}),
        err => { console.error('Roster subscription', err); rosterError=err.message; if(VIEW==='host' && state.phase==='players')renderHost(); });
    }
    async registerPlayer(playerId, name, team, playing){
      if(!this.enabled) throw new Error('Firebase is not enabled.');
      const ref=this.rosterDoc();
      // Transaction preserves other players' registrations.
      await this.db.runTransaction(async tx => {
        const snap=await tx.get(ref);
        const members=snap.exists ? (snap.data().members || {}) : {};
        const key='p_'+playerId;
        const old=members[key] || {};
        const duplicate=Object.entries(members).find(([id,v]) => id!==key && v.name?.toLowerCase()===name.toLowerCase());
        if(duplicate) throw new Error('That name is already registered. Ask the Host if this is your old name.');
        members[key]={...old,name,team,playing,updatedAtMs:Date.now()};
        tx.set(ref,{members,updatedAtMs:Date.now()});
      });
    }
    async takeOverPlayer(playerId, name, team, playing){
      const ref=this.rosterDoc();
      await this.db.runTransaction(async tx=>{
        const snap=await tx.get(ref);
        const members=snap.exists ? (snap.data().members||{}) : {};
        const key='p_'+playerId;
        const found=Object.entries(members).find(([id,v]) => id!==key && v.name?.trim().toLowerCase()===name.trim().toLowerCase());
        if(!found) throw new Error('This name is no longer registered. Try JOIN GAME.');
        delete members[found[0]];
        members[key]={name:found[1].name,team:team||found[1].team,playing,updatedAtMs:Date.now()};
        tx.set(ref,{members,updatedAtMs:Date.now()});
      });
    }
    async changeRosterPlayer(playerId, action){
      if(!['toggle','remove'].includes(action))throw new Error('Invalid roster action');
      const ref=this.rosterDoc();
      await this.db.runTransaction(async tx=>{
        const snap=await tx.get(ref);
        const members=snap.exists?(snap.data().members||{}):{};
        const key='p_'+playerId;
        if(!members[key])throw new Error('Player no longer registered');
        if(action==='remove')delete members[key];
        else members[key]={...members[key],playing:!members[key].playing,updatedAtMs:Date.now()};
        tx.set(ref,{members,updatedAtMs:Date.now()});
      });
    }
    async setPlayerPlaying(playerId, playing){
      const ref=this.rosterDoc();
      await this.db.runTransaction(async tx => {
        const snap=await tx.get(ref);
        if(!snap.exists) throw new Error('Player not registered yet.');
        const members=snap.data().members || {};
        const key='p_'+playerId;
        if(!members[key]) throw new Error('Player not registered yet.');
        members[key]={...members[key],playing,updatedAtMs:Date.now()};
        tx.update(ref,{members,updatedAtMs:Date.now()});
      });
    }


    async save(code,state){
      if(!this.enabled) throw new Error('Firebase is not enabled.');
      const clean = deepClone(state);
      clean.updatedAtMs = Date.now();
      clean.build = BUILD;
      await this.gameDoc(code).set(clean);
    }

    async setPhase(code,phase){
      if(!this.enabled) throw new Error('Firebase is not enabled.');
      // update() throws if the document doesn't exist, instead of merge-set's
      // behavior of silently creating a new sparse document. That throw is
      // exactly the signal we want if code/doc targeting is ever wrong.
      await this.gameDoc(code).update({
        phase,
        updatedAtMs:Date.now(),
        build:BUILD
      });
      // Read back directly from the server (not local cache) so we get proof
      // of what Firestore actually persisted, not just that our write call
      // resolved without throwing.
      const confirmSnap = await this.gameDoc(code).get({source:'server'});
      const confirmedPhase = confirmSnap.exists ? confirmSnap.data().phase : undefined;
      if(confirmedPhase !== phase){
        throw new Error(`Server confirms phase="${confirmedPhase}", expected "${phase}". Doc: iktGameStates/${code}`);
      }
      return confirmedPhase;
    }

    async load(code){
      if(!this.enabled) return null;
      const snap = await this.gameDoc(code).get();
      return snap.exists ? snap.data() : null;
    }

    subscribeGame(code,cb){
      if(!this.enabled) return () => {};
      return this.gameDoc(code).onSnapshot(s => {
        if(!s.exists) return;
        cb(s.data());
      }, err => {
        console.error('Game subscription failed',err);
        app.innerHTML=`<div class="tv-error"><div class="tv-error-card"><h1>TV SYNC ERROR</h1><p>${esc(err.message||err)}</p><p>BUILD ${BUILD}</p></div></div>`;
      });
    }

    subscribeConnection(code,cb){
      if(!this.enabled) return () => {};
      return this.displayDoc(code).onSnapshot(s => {
        if(!s.exists) return;
        cb(s.data().displayLastSeenMs || 0);
      }, err => console.error('Connection subscription failed',err));
    }

    async displayHeartbeat(code){
      if(!this.enabled) return;
      await this.displayDoc(code).set({
        displayLastSeenMs:Date.now(),
        build:BUILD
      });
    }
  }

  const cloud = new Cloud();

  function initialState(){
    return {
      code:'',
      mode:'',
      phase:'home',
      gameStartAtMs:null,
      joinPausedAtMs:null,
      lateJoinEligibleFrom:{},
      answerStartsAtMs:null,
      buzzOrder:[],
      buzzerWinnerId:null,
      players:[],
      teams:{family1:{name:'FAMILY 1',score:0,members:[]},family2:{name:'FAMILY 2',score:0,members:[]}},
      teamCount:2,
      teamAssignments:{},
      attemptedTeams:[],
      familyTimerDeadlineMs:null,
      familyTimerRemainingMs:null,
      familyTimerSeconds:30,
      triviaTimerSeconds:15,
      buzzerReadSeconds:5,
      activePlayer:null,
      attemptedPlayers:[],
      triviaIntroDeadlineMs:null,
      triviaAnswerDeadlineMs:null,
      triviaTimerRemainingMs:null,
      triviaTimerStage:'',
      triviaTurnDurationSeconds:null,
      questionIndex:0,
      questionOrder:[],
      practiceSeenKeys:[], // temporary session state, cleared on new game
      currentQuestion:null,
      hintsUsed:[],
      revealed:false,
      resolved:false,
      activeTeam:null,
      stealTeam:null,
      resolution:'',
      tvOverride:'',
      resultOverlay:null,
      displayLastSeenMs:0,
      special:null,
      createdAtMs:Date.now(),
      updatedAtMs:Date.now(),
      syncRevision:0,
      scoreAdjustments:[]
    };
  }

  let state = initialState();
  let familyRoster = [];
  let joinBusy = false;
  let familyEditDraft = null; // Local only until SAVE; live TV/game phase does not change.
  let rosterUnsubscribe = null;
  let rosterError = '';
  let registrationUnsubscribe = null;
  let history = [];
  let tvPreviewOpen = false;
  let connectWatcher = null;
  let rapidTimerHandle = null;
  let familyTimeoutBusy = false;
  let triviaTimeoutBusy = false;
  let lastSyncStatus = cloud.enabled ? 'READY' : 'FIREBASE OFF';
  let lastSyncError = '';
  let startupDecision = false;
  let hostBootPending = VIEW==='host';
  let savedGameToResume = null;
  let startupError = '';
  let homeConfirmUntil = 0;
  let homeConfirmTimer = null;
  let bootAttempt = 0;
  let bootCheckResolved = false;
  let allowUncheckedStart = false;

  function questionKey(q){
    return String(q?.question||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
  }
  function questionBank(mode){
    if(!['showdown','trivia'].includes(mode))return Q[mode]||[];
    const seen=new Set();
    return [...Q.nextgen,...Q.oldschool,...Q.showdown].filter(q=>{
      const key=questionKey(q);
      if(!key||seen.has(key))return false;
      seen.add(key);return true;
    });
  }
  function mixedBank(bank,previousCategory=''){
    const pool=[...bank];
    for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
    const ordered=[];
    while(pool.length){
      const k=pool.findIndex(q=>q.category!==previousCategory);
      const q=pool.splice(k<0?0:k,1)[0];
      ordered.push(q);previousCategory=q.category;
    }
    return ordered;
  }
  // A used question is never released, even if sync subsequently fails.
  // Existing completed V21 games cannot be reconstructed from the saved state.
  async function reserveSlot(index, replacement=false){
    const planned=state.questionOrder[index];
    const future=new Set(state.questionOrder.slice(index+1));
    const bank=questionBank(state.mode).filter(q=>!future.has(q.id)&&q.id!==state.currentQuestion?.id);
    const candidates=mixedBank(bank,state.currentQuestion?.category||'');
    if(!replacement){
      const preferred=getQuestion(planned);
      if(preferred)candidates.unshift(preferred);
    }
    if(PRACTICE){
      const seen=new Set(state.practiceSeenKeys||[]);
      const q=candidates.find(q=>!seen.has(questionKey(q)));
      if(!q)throw new Error('No unused practice questions remain in this game.');
      seen.add(questionKey(q));state.practiceSeenKeys=[...seen];
      return q.id;
    }
    return cloud.reserveQuestion(candidates,state.mode);
  }
  let questionTransitionBusy=false;
  function getQuestion(id){
    for(const bank of [Q.nextgen,Q.oldschool,Q.showdown,Q.bonus,Q.omega]){
      const f=bank.find(x=>x.id===id); if(f) return f;
    }
    return null;
  }
  function shuffledIds(arr){
    return arr.map(x=>x.id).sort(()=>Math.random()-.5);
  }
  function currentPoints(){
    return 1;
  }

  // A single synced deadline drives the Host and TV displays without writing to
  // Firestore on every tick. Only the Host decides when a timeout deducts points.
  function familySeconds(s=state){
    if(s.mode!=='showdown' || !s.activeTeam || s.resolved) return null;
    if(s.answerStartsAtMs && Date.now()<s.answerStartsAtMs)return null;
    const ms=s.familyTimerDeadlineMs!=null
      ? Math.max(0,Number(s.familyTimerDeadlineMs)-Date.now())
      : Math.max(0,Number(s.familyTimerRemainingMs||0));
    return Math.ceil(ms/1000);
  }
  function answerTimerSetting(){
    return state.mode==='showdown' ? Number(state.familyTimerSeconds||30) : Number(state.triviaTimerSeconds||15);
  }
  function timerSettingHtml(){
    const v=answerTimerSetting();
    return `<div class="host-timer-setting"><label for="hostTimerSeconds"><strong>ANSWER TIMER</strong></label><button class="secondary" data-timer-step="-5" ${v<=5?'disabled':''}>− 5s</button><span class="timer-setting-value">${v}s</span><button class="secondary" data-timer-step="5" ${v>=120?'disabled':''}>+ 5s</button><span class="small-muted">Applies to the next turn</span></div>`;
  }
  function buzzerReadSettingHtml(){
    const seconds=Math.max(1,Math.min(10,Number(state.buzzerReadSeconds??5)));
    return `<div class="host-timer-setting"><label><strong>BEFORE BUZZERS OPEN</strong></label><button class="secondary" data-buzzer-read-step="-1" ${seconds<=1?'disabled':''}>− 1s</button><span class="timer-setting-value">${seconds}s</span><button class="secondary" data-buzzer-read-step="1" ${seconds>=10?'disabled':''}>+ 1s</button><span class="small-muted">Question reading time · next question</span></div>`;
  }
  async function setBuzzerReadSeconds(n){
    if(!Number.isInteger(n)||n<1||n>10)return;
    state.buzzerReadSeconds=n;
    await sync();
  }
  async function setTimerSeconds(n){
    if(!Number.isInteger(n) || n<5 || n>120 || n%5!==0)return;
    const k=state.mode==='showdown'?'familyTimerSeconds':'triviaTimerSeconds';
    if(Number(state[k]||0)===n)return;
    state[k]=n;
    await sync();
  }
  function stopTriviaClock(){
    state.activePlayer=null;
    state.triviaIntroDeadlineMs=null;
    state.triviaAnswerDeadlineMs=null;
    state.triviaTimerRemainingMs=null;
    state.triviaTimerStage='';
    state.triviaTurnDurationSeconds=null;
    state.answerStartsAtMs=null;
  }
  function triviaSeconds(s=state){
    if(s.mode!=='trivia'||!s.activePlayer||s.resolved)return null;
    if(s.answerStartsAtMs && Date.now()<s.answerStartsAtMs)return null;
    const deadline=s.triviaAnswerDeadlineMs;
    const ms=deadline!=null?Math.max(0,Number(deadline)-Date.now()):Math.max(0,Number(s.triviaTimerRemainingMs||0));
    return Math.ceil(ms/1000);
  }
  function freezeTriviaClock(){
    if(!state.activePlayer)return;
    const deadline=state.triviaAnswerDeadlineMs;
    if(deadline!=null){
      state.triviaTimerRemainingMs=Math.max(0,deadline-Date.now());
      state.triviaIntroDeadlineMs=null;
      state.triviaAnswerDeadlineMs=null;
    }
  }
  function resumeTriviaClock(){
    if(!state.activePlayer||state.resolved||state.triviaTimerRemainingMs==null)return;
    const deadline=Date.now()+state.triviaTimerRemainingMs;
    state.triviaAnswerDeadlineMs=deadline;
    state.triviaTimerRemainingMs=null;
  }
  async function claimTriviaPlayer(id, queued=false){
    if(state.mode!=='trivia'||state.resolved||state.revealed||state.activePlayer||state.attemptedPlayers.includes(id)||!state.players.some(p=>p.id===id)||Number(state.lateJoinEligibleFrom?.[id]??0)>state.questionIndex)return;
    snapshotForUndo();
    state.activePlayer=id;
    state.triviaTimerStage='answer';
    state.triviaTurnDurationSeconds=Number(state.triviaTimerSeconds||15);
    state.triviaIntroDeadlineMs=null;
    scheduleTurnNotice();
    state.triviaAnswerDeadlineMs=(state.answerStartsAtMs||Date.now())+state.triviaTurnDurationSeconds*1000;
    state.triviaTimerRemainingMs=null;
    state.resolution=state.players.find(p=>p.id===id).name+' BUZZED';
    await sync();
  }
  async function wrongTrivia(timedOut=false){
    const id=state.activePlayer;
    if(state.mode!=='trivia'||!id||state.resolved||state.attemptedPlayers.includes(id))return;
    const p=state.players.find(x=>x.id===id);
    if(!p)return;
    snapshotForUndo();
    p.score-=1;
    state.attemptedPlayers.push(id);
    stopTriviaClock();
    // Release the answering slot so the next adjudicated buzzer may answer.
    state.activePlayer=null;
    state.buzzerWinnerId=null;
    state.resolution=`${p.name.toUpperCase()} −1 · ${timedOut?'TIME UP':'WRONG'}`;
    state.resultOverlay=null;
    emitWrongFlash(timedOut);
    if(state.players.every(x=>Number(state.lateJoinEligibleFrom?.[x.id]??0)>state.questionIndex||state.attemptedPlayers.includes(x.id))){
      state.resolved=true;
      state.revealed=true;
    }
    if(!state.resolved && advanceQueuedBuzz())return;
    await sync();
  }
  function stopFamilyClock(){
    state.familyTimerDeadlineMs=null;
    state.familyTimerRemainingMs=null;
    state.answerStartsAtMs=null;
  }
  function freezeFamilyClock(){
    if(state.familyTimerDeadlineMs!=null){
      state.familyTimerRemainingMs=Math.max(0,state.familyTimerDeadlineMs-Date.now());
      state.familyTimerDeadlineMs=null;
    }
  }
  function resumeFamilyClock(){
    if(state.activeTeam && !state.resolved && state.familyTimerDeadlineMs==null && state.familyTimerRemainingMs!=null){
      state.familyTimerDeadlineMs=Date.now()+state.familyTimerRemainingMs;
      state.familyTimerRemainingMs=null;
    }
  }
  // One independent receipt clock per browser. A delayed Firestore snapshot
  // still starts a full four-second reaction; repeat snapshots never restart it.
  const wrongFlashSeen = new Set();
  const debugWrongFlash=params.get('debug')==='1';
  let lastWrongDebug='';
  function logWrongDebug(status,s,event){
    if(!debugWrongFlash)return;
    const key=[status,event?.id,s?.currentQuestion?.id,s?.phase,s?.tvOverride].join('|');
    if(key===lastWrongDebug)return;
    lastWrongDebug=key;
    console.log('[IKT X]',status,{view:VIEW,eventId:event?.id||'',eventQuestion:event?.questionId||'',currentQuestion:s?.currentQuestion?.id||'',phase:s?.phase,override:s?.tvOverride||'',label:event?.label||''});
  }
  let receivedWrongFlash = null;
  function emitWrongFlash(timedOut){
    state.wrongFlash={
      id:uid()+'-'+Date.now(),
      questionId:state.currentQuestion?.id||'',
      label:timedOut?'TIME UP':'WRONG',
      hostEndAtMs:Date.now()+4000
    };
  }
  function observeWrongFlash(s,localNow=performance.now()){
    const event=s?.wrongFlash;
    if(s?.phase!=='question'||!event?.id||event.questionId!==s.currentQuestion?.id){
      logWrongDebug(s?.phase!=='question'?'ignored: phase':!event?.id?'ignored: no event':'ignored: question mismatch',s,event);
      receivedWrongFlash=null;
      return;
    }
    if(wrongFlashSeen.has(event.id))return;
    wrongFlashSeen.add(event.id);
    receivedWrongFlash={id:event.id,questionId:event.questionId,label:event.label,expiresAt:localNow+4000};
    logWrongDebug('received: X starts',s,event);
  }
  function visibleWrongFlash(s,localNow=performance.now()){
    const event=receivedWrongFlash;
    const visible=s?.phase==='question'&&!s.tvOverride&&event&&event.id===s.wrongFlash?.id&&event.questionId===s.currentQuestion?.id&&event.expiresAt>localNow?event:null;
    if(s?.wrongFlash?.id)logWrongDebug(visible?'visible: X':!event?'hidden: no received event':s.tvOverride?'hidden: TV override':event.expiresAt<=localNow?'hidden: expired':'hidden: mismatched state',s,s.wrongFlash);
    return visible;
  }
  // Wrong (4s), name announcement (3s), then the entire Host answer time.
  // The two turn overlays occupy the exact same question rectangle.
  const seenTurnNotices=new Set();
  let receivedTurnNotice=null;
  function scheduleTurnNotice(){
    const wrong=state.wrongFlash;
    const start=Math.max(Date.now(),Number(wrong?.hostEndAtMs||0));
    state.answerStartsAtMs=start+3000;
    state.turnNotice={id:uid()+'-'+Date.now(),questionId:state.currentQuestion?.id||'',wrongId:wrong?.id||'',startAtMs:start};
  }
  function observeTurnNotice(s,localNow=performance.now()){
    const notice=s?.turnNotice;
    if(s?.phase!=='question'||s.resolved||!notice?.id||notice.questionId!==s.currentQuestion?.id){
      receivedTurnNotice=null;
      return;
    }
    if(seenTurnNotices.has(notice.id))return;
    seenTurnNotices.add(notice.id);
    const wrong=receivedWrongFlash?.id===notice.wrongId?receivedWrongFlash:null;
    // If a wrong event and next turn arrive together, show the X first in full.
    const startsAt=Math.max(localNow,wrong?.expiresAt||0);
    // An already-running turn on a late/reloaded display should not restart.
    if(!wrong&&Date.now()>=Number(s.answerStartsAtMs||0))return;
    receivedTurnNotice={id:notice.id,questionId:notice.questionId,startsAt,endsAt:startsAt+3000};
  }
  function visibleTurnNotice(s,localNow=performance.now()){
    if(s?.phase!=='question'||s.resolved||s.tvOverride)return false;
    if(s.turnNotice?.id){
      const notice=receivedTurnNotice;
      return Boolean(notice&&notice.id===s.turnNotice.id&&notice.questionId===s.currentQuestion?.id&&localNow>=notice.startsAt&&localNow<notice.endsAt);
    }
    return !!s.answerStartsAtMs&&Date.now()<s.answerStartsAtMs;
  }
  function questionDisplayStage(s){
    if(visibleWrongFlash(s))return 'wrong';
    if(visibleTurnNotice(s))return 'notice';
    if(!s?.resolved&&(s?.activePlayer||s?.activeTeam))return 'timer';
    return 'idle';
  }
  function refreshFamilyClockDisplays(){
    for(const el of document.querySelectorAll('[data-opening-countdown]')){
      const s=VIEW==='tv'?tvState:state;
      el.textContent=Math.max(0,Math.ceil((Number(s?.gameStartAtMs||0)-Date.now())/1000));
    }
    // Make the winner announcement disappear exactly when the answer clock begins.
    const displayState=VIEW==='tv'?tvState:state;
    if(displayState?.phase==='question'&&!displayState.tvOverride){
      const stage=questionDisplayStage(displayState);
      const root=VIEW==='tv'?app:document.getElementById('tvPreviewBody');
      const displayed=root?.querySelector('[data-tv-question-stage]');
      if(displayed&&displayed.dataset.tvQuestionStage!==stage){
        if(VIEW==='tv')app.innerHTML=tvHtml(displayState,false);
        else if(tvPreviewOpen)renderTVPreview();
      }
    }
    for(const el of document.querySelectorAll('[data-trivia-countdown]')){
      const current=VIEW==='tv'?tvState:state;
      if(!current)continue;
      const sec=triviaSeconds(current);
      el.textContent=sec==null?'--':`${sec}s`;
      el.classList.toggle('timer-urgent',sec!=null && sec<=5);
    }
    if(VIEW==='host' && state.mode==='trivia' && state.phase==='question' && state.activePlayer && !state.resolved && !['pause','join'].includes(state.tvOverride)){
      if(state.triviaTimerStage==='answer' && state.triviaAnswerDeadlineMs!=null && triviaSeconds(state)===0 && !triviaTimeoutBusy){
        triviaTimeoutBusy=true;
        wrongTrivia(true).finally(()=>{triviaTimeoutBusy=false;});
      }
    }
    for(const el of document.querySelectorAll('[data-family-countdown]')){
      // The Host uses its local state, while the independent TV uses its
      // received Firestore snapshot. Preview always uses local state.
      const current=VIEW==='tv' ? tvState : state;
      if(!current)continue;
      const sec=familySeconds(current);
      el.textContent=sec===null?'--':`${sec}s`;
      el.classList.toggle('timer-urgent',sec!==null && sec<=10);
    }
    if(VIEW==='host' && state.mode==='showdown' && state.phase==='question' &&
       state.activeTeam && !state.resolved && !familyEditDraft &&
       !['pause','join'].includes(state.tvOverride) && state.familyTimerDeadlineMs!=null &&
       familySeconds(state)===0 && !familyTimeoutBusy){
      familyTimeoutBusy=true;
      wrongFamily(true).finally(()=>{familyTimeoutBusy=false;});
    }
  }
  setInterval(refreshFamilyClockDisplays,200);

  async function sync(){
    state.updatedAtMs = Date.now();
    state.syncRevision = (state.syncRevision||0) + 1;
    observeWrongFlash(state);
    observeTurnNotice(state);
    renderHost();
    if(tvPreviewOpen) renderTVPreview();

    if(cloud.enabled && state.code){
      lastSyncStatus='SENDING…';
      renderHost();
      try{
        await cloud.save(state.code,state);
        lastSyncStatus=`SYNCED · ${String(state.phase||'').toUpperCase()}`;
        lastSyncError='';
      }catch(err){
        console.error('Cloud save failed',err);
        lastSyncStatus='SYNC ERROR';
        lastSyncError=err.message || String(err);
        renderHost();
        return false;
      }
      renderHost();
    }
    return true;
  }
  function snapshotForUndo(){
    history.push(deepClone(state));
    if(history.length>30) history.shift();
  }
  async function undo(){
    if(!history.length) return;
    const currentTvOverride = state.tvOverride;
    state = history.pop();
    // Undo reverses the last GAME action without changing whether the TV is
    // currently showing the score or paused.
    state.tvOverride = currentTvOverride;
    if(state.mode==='showdown' && state.activeTeam && !state.resolved){
      // Restoring an expired attempt must not instantly time it out again.
      const remaining=familySeconds(state);
      state.familyTimerDeadlineMs=Date.now()+Math.max(10000,(remaining??Number(state.familyTimerSeconds||30))*1000);
      state.familyTimerRemainingMs=null;
    }
    if(state.mode==='trivia' && state.activePlayer && !state.resolved){
      // Give a restored answer turn usable time rather than re-expiring it.
      const remainingMs=state.triviaTimerStage==='answer' ? (state.triviaAnswerDeadlineMs!=null ? Math.max(0,state.triviaAnswerDeadlineMs-Date.now()) : Number(state.triviaTimerRemainingMs||0)) : Number(state.triviaTimerSeconds||15)*1000;
      state.triviaTimerStage='answer';
      state.triviaIntroDeadlineMs=null;
      state.triviaAnswerDeadlineMs=Date.now()+Math.max(10000,remainingMs);
      state.triviaTimerRemainingMs=null;
    }
    await sync();
  }

  function rosterForMode(){
    return familyRoster.filter(p => p.playing && (state.mode==='showdown' || state.mode==='trivia' || p.team===state.mode));
  }
  function applyRosterToSetup(){
    if(state.phase!=='players' && !(state.phase==='lobby'&&state.mode==='trivia')) return;
    const eligible=rosterForMode();
    if(state.mode==='showdown'){
      for(const [key,team] of Object.entries(state.teams)){
        team.members=eligible.filter(p=>state.teamAssignments[p.id]===key).map(p=>p.name);
      }
    }else{
      state.players=eligible.slice(0,15).map(p=>({id:p.id,name:p.name,score:0}));
    }
    renderHost();
  }
  function ensureRosterListener(){
    if(rosterUnsubscribe || !cloud.enabled)return;
    rosterUnsubscribe=cloud.subscribeRoster(members=>{
      familyRoster=Object.entries(members).map(([key,p])=>({...p,id:key.slice(2)}))
        .filter(p=>p.name && (p.team==='nextgen'||p.team==='oldschool'))
        .sort((a,b)=>a.name.localeCompare(b.name));
      applyRosterToSetup();
      if(VIEW==='host' && ['question','countdown'].includes(state.phase)){
        if(state.mode==='trivia')void syncLateJoinTrivia();
        else if(state.mode==='showdown')renderHost();
      }
    });
  }
  function setMode(mode){
    if(!bootCheckResolved&&!allowUncheckedStart)return;
    state = initialState();
    familyEditDraft=null;
    history=[];
    state.code=GAME_CODE;
    state.mode=mode;
    state.phase='players';
    applyRosterToSetup();
    ensureRosterListener();
    sync();
    watchHostConnection();
  }

  async function prepareGame(){
    const used=PRACTICE ? new Set() : await cloud.loadUsed();
    if(PRACTICE)state.practiceSeenKeys=[];
    const bank=questionBank(state.mode).filter(q=>!used.has(questionKey(q)));
    if(!bank.length)throw new Error('No unused questions remain. Add new questions before starting.');
    state.questionOrder=mixedBank(bank).slice(0,MODES[state.mode].total).map(q=>q.id);
    state.questionIndex=0;
    loadCurrentQuestion();
  }

  function loadCurrentQuestion(){
    const id=state.questionOrder[state.questionIndex];
    state.currentQuestion = getQuestion(id);
    state.wrongFlash=null;
    state.turnNotice=null;
    state.lastAward=null;
    state.hintsUsed=[];
    state.revealed=false;
    state.resolved=false;
    state.resolution='';
    state.resultOverlay=null;
    state.stealTeam=null;
    state.buzzOrder=[];
    state.buzzerWinnerId=null;
    window.IKT_HOST_BUZZER?.cancelRound({silent:true});
    stopFamilyClock();
    stopTriviaClock();state.attemptedPlayers=[];
    if(state.mode==='showdown'){state.activeTeam=null;state.attemptedTeams=[];}
  }

  async function enterGameLobby(){
    if(state.phase!=='players')return;
    applyRosterToSetup();
    if(state.mode==='showdown'){
      if(Object.values(state.teams).filter(t=>t.members.length).length<2)return;
    }else if(state.players.length<1)return;
    state.phase='lobby';
    state.tvOverride='';
    await sync();
  }

  let startingGame=false;
  async function startGame(){
    if(startingGame || state.phase!=='lobby') return;
    if(state.mode==='showdown'){
      if(Object.values(state.teams).filter(t=>t.members.length).length<2) return;
    }else if(state.players.length<1) return;
    startingGame=true;
    lastSyncStatus='STARTING…';
    try{
      await prepareGame();
      state.phase='countdown';
      state.gameStartAtMs=Date.now()+10000;
      state.tvOverride='';
      state.buzzOrder=[];
      history=[];
      // TV gets its single 10-second opening countdown; phones stay waiting.
      await sync();
      if(lastSyncStatus==='SYNC ERROR') throw new Error(lastSyncError || 'TV sync failed');
      scheduleOpeningQuestion();
      lastSyncStatus='GAME START COUNTDOWN';
    }catch(err){
      lastSyncStatus='SYNC ERROR';lastSyncError=err.message||String(err);
      alert('Game start failed: '+lastSyncError);
    }finally{startingGame=false;renderHost();}
  }

  let openingTimer=null;
  function scheduleOpeningQuestion(){
    if(openingTimer)clearTimeout(openingTimer);
    if(state.phase!=='countdown')return;
    const expected=state.gameStartAtMs;
    openingTimer=setTimeout(async()=>{
      if(state.phase!=='countdown'||state.gameStartAtMs!==expected||state.tvOverride==='join')return;
      try{
        questionTransitionBusy=true;
        const id=await reserveSlot(0);
        if(state.phase!=='countdown'||state.gameStartAtMs!==expected||state.tvOverride==='join')return;
        state.questionOrder[0]=id;
        loadCurrentQuestion();
        state.phase='question';
        state.gameStartAtMs=null;
        await sync();
        if(lastSyncStatus==='SYNC ERROR')throw new Error(lastSyncError||'TV sync failed');
        // First question appears, then A5.9's reading gate.
        window.IKT_HOST_BUZZER?.startRound();
      }catch(err){
        state.phase='lobby';state.gameStartAtMs=null;
        await sync();
        alert('Question could not be safely opened: '+err.message);
      }finally{questionTransitionBusy=false;renderHost();}
    },Math.max(0,Number(expected||0)-Date.now()));
  }
  function autoStartPhoneRound(){
    if(state.phase!=='question'||state.resolved||state.activePlayer||state.activeTeam||state.tvOverride==='join')return;
    // On a new question, launch the A5 reading period automatically.
    window.IKT_HOST_BUZZER?.startRound();
  }

  async function useHint(n){
    if(state.hintsUsed.includes(n)) return;
    snapshotForUndo();
    state.hintsUsed.push(n);
    if(state.mode==='trivia' && state.activePlayer && !state.resolved && state.triviaTimerStage==='answer'){
      if(state.triviaAnswerDeadlineMs!=null)state.triviaAnswerDeadlineMs+=5000;
      else if(state.triviaTimerRemainingMs!=null)state.triviaTimerRemainingMs+=5000;
    }
    if(state.mode==='showdown' && state.activeTeam && !state.resolved){
      if(state.familyTimerDeadlineMs!=null)state.familyTimerDeadlineMs+=5000;
      else if(state.familyTimerRemainingMs!=null)state.familyTimerRemainingMs+=5000;
    }
    await sync();
  }
  async function revealAnswer(){
    if(state.revealed) return;
    // In Family Showdown, do not allow the TV answer to appear until the
    // answering/steal sequence is fully resolved.
    if((state.mode==='showdown' || state.mode==='trivia') && !state.resolved) return;
    snapshotForUndo();
    state.revealed=true;
    await sync();
  }

  function addResultOverlay(big,sub,kind='score'){
    state.resultOverlay={big,sub,kind};

    // Functional-test mode: there is no separate Firebase TV yet, so a TV
    // reaction would otherwise expire before the Host manually opens Preview.
    // Open the built-in TV immediately for visible reactions.
    if(!cloud.enabled && !tvPreviewOpen){
      setTimeout(()=>openTVPreview(),0);
    }

    setTimeout(async()=>{
      if(state.resultOverlay && state.resultOverlay.big===big){
        state.resultOverlay=null;
        await sync();
      }
    },2500);
  }

  async function revealThenResult(big,sub,kind='score',award=null){
    // A delayed award must never appear after an undo, a new question or a new game.
    const originalState=state;
    const questionId=state.currentQuestion?.id;
    const originalPhase=state.phase;
    const sameResult=()=>state===originalState&&state.currentQuestion?.id===questionId&&state.phase===originalPhase&&(!award||state.lastAward?.id===award.id);
    const saved=await sync();
    if(award&&saved===false){
      alert('The point was added on Host, but TV sync failed. Check the connection and scoreboard before making any score adjustment.');
      return;
    }

    setTimeout(async()=>{
      if(!sameResult())return;
      state.resultOverlay={big,sub,kind};

      if(!cloud.enabled && !tvPreviewOpen){
        setTimeout(()=>openTVPreview(),0);
      }

      await sync();

      setTimeout(async()=>{
        if(
          sameResult()&&state.resultOverlay &&
          state.resultOverlay.big===big &&
          state.resultOverlay.sub===sub
        ){
          state.resultOverlay=null;
          await sync();
        }
      },2000);
    },2000);
  }

  async function wrongGuess(){
    if(state.mode==='showdown' || state.resolved || state.revealed) return;
    if(state.mode==='trivia'){
      if(state.activePlayer && state.triviaTimerStage==='answer')await wrongTrivia(false);
      return;
    }
    addResultOverlay('✕','WRONG — SOMEONE ELSE CAN ANSWER','wrong');
    await sync();
  }

  function applyRegularPoint(target,targetId){
    const before=Number(target.score);
    if(!Number.isSafeInteger(before)){alert('Invalid score. Use ADJUST SCORES before awarding the point.');return null;}
    const after=before+1;
    target.score=after;
    const award={id:uid()+'-'+Date.now(),questionId:state.currentQuestion?.id||'',targetId,mode:state.mode,before,after};
    state.lastAward=award;
    return award;
  }
  async function awardIndividual(playerId){
    if(state.phase!=='question'||state.resolved)return;
    const p=state.players.find(x=>x.id===playerId);
    if(state.answerStartsAtMs&&Date.now()<state.answerStartsAtMs)return;
    if(!p || (state.mode==='trivia' && (playerId!==state.activePlayer || state.triviaTimerStage!=='answer' || triviaSeconds(state)===0)))return;
    snapshotForUndo();
    const award=applyRegularPoint(p,playerId);
    if(!award)return;
    stopTriviaClock();
    state.resolved=true;
    state.revealed=true;
    state.resolution=`${p.name.toUpperCase()} +1 POINT · TOTAL ${award.after}`;
    await revealThenResult(`${p.name.toUpperCase()} +1`,`POINT AWARDED · TOTAL: ${award.after}`,'score',award);
  }

  async function passQuestion(){
    if(state.resolved) return;
    snapshotForUndo();

    stopFamilyClock();
    stopTriviaClock();
    state.resolved=true;
    state.revealed=true;
    state.resolution='NO POINTS';

    await revealThenResult('NO POINTS','NO POINTS AWARDED','neutral');
  }

  async function claimFamily(team,playerName='',queued=false){
    if(state.mode!=='showdown'||state.resolved||state.activeTeam||!state.teams[team]||state.attemptedTeams.includes(team)||!state.teams[team].members.length)return;
    snapshotForUndo();
    state.activeTeam=team;
    scheduleTurnNotice();
    state.familyTimerDeadlineMs=(state.answerStartsAtMs||Date.now())+Number(state.familyTimerSeconds||30)*1000;
    state.familyTimerRemainingMs=null;
    state.resultOverlay=null;state.resolution=playerName ? `${playerName} BUZZED FOR ${state.teams[team].name}` : state.teams[team].name+' ANSWERING';await sync();
  }
  async function awardTeam(team){
    if(state.phase!=='question'||state.resolved||team!==state.activeTeam||!state.teams[team])return;
    if(state.answerStartsAtMs&&Date.now()<state.answerStartsAtMs)return;
    if(familySeconds(state)===0){await wrongFamily(true);return;}
    snapshotForUndo();
    const award=applyRegularPoint(state.teams[team],team);
    if(!award)return;
    stopFamilyClock();
    state.resolved=true;state.revealed=true;
    state.resolution=`${state.teams[team].name} +1 POINT · TOTAL ${award.after}`;
    await revealThenResult(`${state.teams[team].name} +1`,`POINT AWARDED · TOTAL: ${award.after}`,'score',award);
  }
  async function wrongFamily(timedOut=false){
    const team=state.activeTeam;
    if(!team||state.resolved||state.attemptedTeams.includes(team))return;
    snapshotForUndo();
    stopFamilyClock();
    state.teams[team].score-=1;
    state.attemptedTeams.push(team);
    state.activeTeam=null;
    state.buzzerWinnerId=null;
    state.resolution=state.teams[team].name+(timedOut?' -1 · TIME UP':' -1 · NEXT FAMILY MAY ANSWER');
    state.resultOverlay=null;
    emitWrongFlash(timedOut);
    if(Object.entries(state.teams).every(([k,t])=>!t.members.length||state.attemptedTeams.includes(k))){
      state.resolved=true;state.revealed=true;
    }
    if(!state.resolved && advanceQueuedBuzz())return;
    await sync();
  }
  function advanceQueuedBuzz(){
    if(state.resolved||state.activePlayer||state.activeTeam)return;
    const next=(state.buzzOrder||[]).find(p=>{
      if(state.mode==='trivia')return state.players.some(v=>v.id===p.playerId)&&!state.attemptedPlayers.includes(p.playerId)&&Number(state.lateJoinEligibleFrom?.[p.playerId]??0)<=state.questionIndex;
      const family=state.teamAssignments[p.playerId];
      return !!family&&!!state.teams[family]?.members.length&&!state.attemptedTeams.includes(family)&&Number(state.lateJoinEligibleFrom?.[p.playerId]??0)<=state.questionIndex;
    });
    if(!next)return false; // Host manual backup remains if no queued eligible buzzes.
    state.buzzerWinnerId=next.playerId;
    if(state.mode==='trivia')void claimTriviaPlayer(next.playerId,true);
    else void claimFamily(state.teamAssignments[next.playerId],next.playerName,true);
    return true;
  }

  async function nextQuestion(){
    if(questionTransitionBusy||state.phase!=='question'||!state.resolved||!state.revealed)return;
    if(state.questionIndex>=state.questionOrder.length-1){finishGame();return;}
    questionTransitionBusy=true;
    const originalState=state, next=state.questionIndex+1;
    try{
      const id=await reserveSlot(next);
      if(state!==originalState||state.phase!=='question')return;
      enrollPendingTrivia();
      state.questionIndex=next;
      state.questionOrder[next]=id;
      history=[]; // Undo cannot return to a previous question.
      loadCurrentQuestion();
      await sync();
      if(lastSyncStatus==='SYNC ERROR')throw new Error(lastSyncError||'TV sync failed');
      autoStartPhoneRound();
    }catch(err){alert('Could not open the next unused question: '+err.message);}
    finally{questionTransitionBusy=false;renderHost();}
  }
  async function changeQuestion(){
    if(questionTransitionBusy||state.phase!=='question'||state.resolved||state.activePlayer||state.activeTeam||state.tvOverride)return;
    questionTransitionBusy=true;
    const originalState=state,index=state.questionIndex;
    try{
      const id=await reserveSlot(index,true);
      if(state!==originalState||state.phase!=='question')return;
      state.questionOrder[index]=id;
      history=[];
      loadCurrentQuestion();
      await sync();
      if(lastSyncStatus==='SYNC ERROR')throw new Error(lastSyncError||'TV sync failed');
      autoStartPhoneRound();
    }catch(err){alert('Could not replace the question: '+err.message);}
    finally{questionTransitionBusy=false;renderHost();}
  }
  async function toggleTvOverride(type){
    // Score and Pause are display controls, not gameplay actions, so they do
    // not belong in the Undo history.
    const wasPaused=state.tvOverride==='pause';
    state.tvOverride = state.tvOverride===type ? '' : type;
    if(state.mode==='trivia' && state.activePlayer){
      if(state.tvOverride==='pause')freezeTriviaClock();
      else if(wasPaused)resumeTriviaClock();
    }
    if(state.mode==='showdown' && state.activeTeam){
      if(state.tvOverride==='pause')freezeFamilyClock();
      else if(wasPaused && !familyEditDraft)resumeFamilyClock();
    }
    await sync();
    // During local/demo testing, automatically surface the TV so the control
    // visibly does something even without a second device connected.
    if(!cloud.enabled && !tvPreviewOpen) openTVPreview();
  }
  async function clearOverride(){
    if(!state.tvOverride) return;
    const wasPaused=state.tvOverride==='pause';
    state.tvOverride='';
    if(wasPaused){resumeTriviaClock();resumeFamilyClock();}
    await sync();
  }

  function sortedPlayers(){
    return [...state.players].sort((a,b)=>b.score-a.score || a.name.localeCompare(b.name));
  }
  async function finishGame(){
    snapshotForUndo();
    state.phase='final';
    state.tvOverride='';
    state.special=null;
    await sync();
  }

  function showSpecialMenu(){
    const existing=document.getElementById('specialMenu');
    if(existing) existing.remove();

    const shared = `
      <button class="secondary" data-sp="logo">LOGO CHALLENGE</button>
      <button class="secondary" data-sp="who">WHO AM I?</button>
      <button class="secondary" data-sp="object">WHAT IS THIS?</button>
      <button class="secondary" data-sp="artist">NAME THAT ARTIST</button>
      <button class="secondary" data-sp="movie">MOVIE / TV CHALLENGE</button>
    `;

    const showdownOnly = `
      <button class="secondary" data-sp="bonus">★+ BONUS VAULT</button>
      <button class="secondary" data-sp="rapid">⚡ RAPID FIRE</button>
      <button class="secondary" data-sp="omega">Ω OMEGA</button>
    `;

    const o=document.createElement('div');
    o.id='specialMenu';o.className='overlay';
    o.innerHTML=`<div class="modal">
      <h2>SPECIAL ROUNDS</h2>
      <div class="modal-actions">
        ${state.mode==='showdown' ? showdownOnly + shared : shared}
      </div>
      ${state.mode!=='showdown'?`<div class="small-muted" style="margin-top:10px">Individual specials are worth 1 point and do not advance the regular question count.</div>`:''}
      <div style="margin-top:10px;text-align:right"><button class="secondary" id="closeSpecial">CLOSE</button></div>
    </div>`;
    document.body.appendChild(o);
    o.querySelector('#closeSpecial').onclick=()=>o.remove();
    o.querySelectorAll('[data-sp]').forEach(b=>b.onclick=()=>{o.remove();startSpecial(b.dataset.sp);});
  }

  function visualSpecialBank(type){
    const bank = Q.specials?.[type] || Q.specials?.logo || [];
    return deepClone(bank);
  }

  async function startSpecial(type){
    snapshotForUndo();
    if(type==='bonus'){
      const q=Q.bonus[Math.floor(Math.random()*Q.bonus.length)];
      state.special={
        type:'bonus',
        stage:'question',
        question:q,
        value:3,
        revealed:false,
        resolved:false,
        result:'',
        hintsUsed:[]
      };
    }else if(type==='rapid'){
      const items=deepClone(Q.rapid).sort(()=>Math.random()-.5);
      state.special={
        type:'rapid',
        stage:'intro',
        team:'nextgen',
        items,
        index:0,
        correct:0,
        passed:[],
        running:false,
        endAt:0,
        advancing:false,
        results:{}
      };
    }else if(type==='omega'){
      const q=Q.omega[Math.floor(Math.random()*Q.omega.length)];
      state.special={
        type:'omega',
        stage:'intro',
        question:q,
        revealed:false,
        locked:false,
        hintsUsed:[]
      };
    }else{
      const fullBank=visualSpecialBank(type);
      const bank=fullBank.sort(()=>Math.random()-.5).slice(0,5);
      state.special={
        type:'visual',
        kind:type,
        title:bank[0]?.title || 'SPECIAL ROUND',
        icon:bank[0]?.icon || '?',
        stage:'question',
        questions:bank,
        index:0,
        question:bank[0] || null,
        revealed:false,
        resolved:false,
        resolution:'',
        hintsUsed:[]
      };
    }
    // Entering a Special must always take control of the live TV.
    // A leftover Show Score / Pause override would otherwise mask the
    // special even though the Host successfully entered it.
    state.tvOverride='';
    state.resultOverlay=null;
    state.phase='special';

    await sync();

    // Verify the real server document, not just local Host state.
    if(cloud.enabled && state.code){
      try{
        const snap = await cloud.gameDoc(state.code).get({source:'server'});
        const server = snap.exists ? snap.data() : null;
        const serverSpecial = server?.special;
        const serverKind = serverSpecial?.kind || serverSpecial?.type || '';
        const expectedKind = type;

        if(server?.phase !== 'special' || serverKind !== expectedKind){
          throw new Error(
            `TV special sync check failed. Server phase="${server?.phase}", special="${serverKind}", expected "${expectedKind}".`
          );
        }

        lastSyncStatus=`SPECIAL SENT · ${String(expectedKind).toUpperCase()}`;
        lastSyncError='';
        renderHost();
      }catch(err){
        console.error('SPECIAL TV SYNC VERIFY FAILED',err);
        lastSyncStatus='SYNC ERROR';
        lastSyncError=err.message || String(err);
        renderHost();
        alert(`Special did not reach the TV state: ${lastSyncError}`);
      }
    }
  }

  async function exitSpecial(){
    stopRapidTimer();
    state.special=null;
    state.phase='question';
    await sync();
  }

  async function bonusSetValue(v){
    const s=state.special;
    if(!s || s.type!=='bonus' || s.resolved) return;
    s.value=v;
    await sync();
  }

  async function bonusHint(n){
    const s=state.special;
    if(!s || s.type!=='bonus') return;
    snapshotForUndo();
    s.hintsUsed=[...(s.hintsUsed||[]),n].filter((x,i,a)=>a.indexOf(x)===i);
    await sync();
  }

  async function bonusWrong(){
    const s=state.special;
    if(!s || s.type!=='bonus' || s.resolved || s.revealed) return;
    addResultOverlay('✕','WRONG — SOMEONE ELSE CAN ANSWER','wrong');
    await sync();
  }

  async function bonusAward(team){
    const s=state.special;
    if(!s || s.type!=='bonus' || s.resolved) return;
    snapshotForUndo();

    const pts=Number(s.value||0);
    state.teams[team].score += pts;
    s.resolved=true;
    s.revealed=true;
    s.result=`${state.teams[team].name} +${pts}`;

    await revealThenResult(
      `${state.teams[team].name} +${pts}`,
      `BONUS POINT${pts===1?'':'S'} AWARDED`,
      'score'
    );
  }

  async function bonusPass(){
    const s=state.special;
    if(!s || s.type!=='bonus' || s.resolved) return;
    snapshotForUndo();

    s.resolved=true;
    s.revealed=true;
    s.result='NO POINTS';

    await revealThenResult('NO POINTS','NO POINTS AWARDED','neutral');
  }

  async function bonusNext(){
    const s=state.special;
    if(!s || s.type!=='bonus' || !s.resolved || !s.revealed) return;
    snapshotForUndo();

    const choices=Q.bonus.filter(q=>q.id!==s.question?.id);
    const bank=choices.length?choices:Q.bonus;
    const q=bank[Math.floor(Math.random()*bank.length)];

    s.question=q;
    s.revealed=false;
    s.resolved=false;
    s.result='';
    s.hintsUsed=[];
    state.resultOverlay=null;
    await sync();
  }

  function stopRapidTimer(){
    if(rapidTimerHandle){clearInterval(rapidTimerHandle);rapidTimerHandle=null;}
  }
  async function rapidStart(){
    const s=state.special;
    s.stage='game';s.running=true;s.endAt=Date.now()+60000;
    await sync();
    stopRapidTimer();
    rapidTimerHandle=setInterval(async()=>{
      if(!state.special || state.special.type!=='rapid'){stopRapidTimer();return;}
      if(Date.now()>=state.special.endAt){
        state.special.running=false;state.special.stage='finish';
        stopRapidTimer();await sync();
      }else{
        renderHost();
        if(tvPreviewOpen) renderTVPreview();
      }
    },250);
  }
  function restartRapidTimerAfterResume(){
    stopRapidTimer();
    const s=state.special;
    if(state.phase!=='special' || s?.type!=='rapid' || s.stage!=='game' || !s.running) return;
    const finishIfExpired=async()=>{
      const current=state.special;
      if(!current || current!==s || state.phase!=='special'){
        stopRapidTimer();return;
      }
      if(Date.now()>=Number(s.endAt||0)){
        s.running=false;
        s.stage='finish';
        stopRapidTimer();
        await sync();
      }else{
        renderHost();
        if(tvPreviewOpen)renderTVPreview();
      }
    };
    rapidTimerHandle=setInterval(finishIfExpired,250);
    finishIfExpired();
  }
  async function rapidAdvance(awardPoint){
    const s=state.special;
    if(!s || s.type!=='rapid' || !s.running || s.stage!=='game' || s.advancing) return;

    s.advancing=true;
    const item=s.items[s.index];

    if(awardPoint){
      s.correct += 1;
      state.teams[s.team].score += 1;
    }else if(item){
      s.passed.push(item);
    }

    s.index += 1;

    if(s.index>=s.items.length){
      s.running=false;
      s.stage='finish';
      stopRapidTimer();
    }

    s.advancing=false;

    // Immediate local redraw so the next logo changes the instant the
    // Host taps the button instead of waiting for a sync round-trip.
    renderHost();
    if(tvPreviewOpen) renderTVPreview();

    await sync();
  }

  async function rapidCorrect(){
    await rapidAdvance(true);
  }

  async function rapidPass(){
    await rapidAdvance(false);
  }

  async function rapidSwitchTeam(){
    const s=state.special;
    if(!s || s.type!=='rapid') return;

    s.results=s.results||{};
    s.results[s.team]={correct:s.correct,passed:s.passed.length};

    s.team = s.team==='nextgen'?'oldschool':'nextgen';
    s.items=deepClone(Q.rapid).sort(()=>Math.random()-.5);
    s.index=0;
    s.correct=0;
    s.passed=[];
    s.stage='intro';
    s.running=false;
    s.endAt=0;
    s.advancing=false;
    await sync();
  }

  async function omegaHint(n){
    const s=state.special;
    if(!s || s.type!=='omega') return;
    snapshotForUndo();
    s.hintsUsed=[...(s.hintsUsed||[]),n].filter((x,i,a)=>a.indexOf(x)===i);
    await sync();
  }

  async function omegaStage(stage){
    state.special.stage=stage;
    if(stage==='reveal') state.special.revealed=true;
    await sync();
  }
  async function omegaAward(team){
    snapshotForUndo();
    state.teams[team].score += 1;
    state.special.stage='winner';
    state.special.winner=team;
    await sync();
  }

  /* ---------------- HOST RENDER ---------------- */
  function headerHtml(){
    const mode=MODES[state.mode]?.label || 'I KNOW THAT!';
    const cloudClass=cloud.enabled?'on':'demo';
    const cloudText=cloud.enabled?'FIREBASE ON':'FIREBASE OFF';
    const tvOn = state.displayLastSeenMs && (Date.now()-state.displayLastSeenMs)<25000;
    return `<header class="host-header">
      <div class="left-actions">
        <button class="secondary" id="homeBtn">⌂ HOME</button>
        ${['question','countdown'].includes(state.phase)&&state.tvOverride!=='join'?`<button class="secondary" id="openLateJoinBtn">▣ ADD PLAYERS / JOIN QR ${state.mode==='showdown'&&lateJoinCandidates().length?'('+lateJoinCandidates().length+' WAITING)':''}</button>`:''}
        ${state.phase!=='home'&&state.mode?`<button class="secondary" id="tvPreviewBtn" type="button" data-action="tv-preview">TV PREVIEW</button>`:''}
      </div>
      <div class="brand">
        <img src="assets/compact_logo.png" class="logo" alt="I KNOW THAT!">
        <div class="brandtext"><div class="tiny">HOST CONTROLS · ${PRACTICE?'PRACTICE — NO ARCHIVE':ENV==='staging'?'STAGING':'LIVE'} · BUILD ${BUILD}</div><div class="mode">${esc(mode)}</div></div>
      </div>
      <div class="right-status">
        <div class="sync-pill ${lastSyncStatus==='SYNC ERROR'?'bad':'good'}" title="${esc(lastSyncError)}">${esc(lastSyncStatus)}</div>
        <div class="cloud-pill ${cloudClass}">${cloudText}</div>
        <div class="tv-pill ${tvOn?'on':''}">${tvOn?'TV CONNECTED':cloud.enabled?'TV WAITING':'NO TV'}</div>
      </div>
    </header>`;
  }

  function renderHost(){
    if(VIEW!=='host') return;
    app.innerHTML=`<div class="host-shell">${headerHtml()}<main class="host-main" id="hostMain">${hostPhaseHtml()}</main></div>`;
    bindHost();
  }

  function hostPhaseHtml(){
    if(state.tvOverride==='join') return lateJoinHostHtml();
    if(familyEditDraft) return editFamiliesHtml();
    if(hostBootPending) return `<div class="setup-wrap"><div class="modal"><h2>CHECKING FOR SAVED GAME…</h2><p>Please keep this page open.</p></div></div>`;
    if(startupDecision) return resumeChoiceHtml();
    switch(state.phase){
      case 'home': return homeHtml();
      case 'players': return playersHtml();
      case 'lobby': return gameLobbyHtml();
      case 'countdown': return questionHostHtml(); // Only TV shows opening countdown; Host can see the prepared question/control layout.
      case 'question': return questionHostHtml();
      case 'special': return specialHostHtml();
      case 'final': return finalHostHtml();
      default:return homeHtml();
    }
  }

  function resumeChoiceHtml(){
    const age=savedGameToResume ? Math.max(0,Math.floor((Date.now()-Number(savedGameToResume.updatedAtMs||0))/60000)) : 0;
    return `<div class="setup-wrap"><section class="instructions-host">
      <h1>GAME IN PROGRESS</h1>
      <p style="text-align:center">Saved ${age} minute${age===1?'':'s'} ago · ${esc(savedGameToResume?.mode||'GAME').toUpperCase()} · Question ${Number(savedGameToResume?.questionIndex||0)+1}</p>
      <div class="center-actions">
        <button class="primary" id="resumeSavedGame">RESUME GAME</button>
        <button class="secondary" id="discardSavedGame">START NEW</button>
      </div>
      <div class="small-muted" style="text-align:center">One Host only. Opening a second Host can overwrite the saved game.</div>
    </section></div>`;
  }
  async function resetToHome(){
    stopRapidTimer();
    state=initialState();
    state.code=GAME_CODE;
    history=[];
    startupDecision=false;
    hostBootPending=false;
    bootCheckResolved=true;
    startupError='';
    savedGameToResume=null;
    state.phase='home';
    state.tvOverride='';
    // Reset the public TV state without changing Host's home screen.
    if(cloud.enabled) {
      try {
        const tvIdle=deepClone(state);
        tvIdle.phase='connect';
        await cloud.save(GAME_CODE,tvIdle);
        lastSyncStatus='TV READY';
        lastSyncError='';
      }catch(err){
        lastSyncStatus='SYNC ERROR';
        lastSyncError=err.message||String(err);
        console.error('TV idle sync failed',err);
      }
    }
    watchHostConnection();
    renderHost();
  }
  async function bootHost(){
    const attempt=++bootAttempt;
    hostBootPending=true;
    startupError='';
    renderHost();
    ensureRosterListener();
    if(!cloud.enabled){
      startupError='Firebase unavailable; saved game could not be checked.';
      hostBootPending=false;
      bootCheckResolved=false;
      renderHost();
      return;
    }
    try{
      // A hung Firestore read must not leave the Host stuck forever.
      const saved=await Promise.race([
        cloud.load(GAME_CODE),
        new Promise((_,reject)=>setTimeout(()=>reject(new Error('Saved-game check timed out after 10 seconds.')),10000))
      ]);
      if(attempt!==bootAttempt) return; // Ignore late completions from prior RETRY attempts.
      bootCheckResolved=true;
      allowUncheckedStart=false;
      const active=['question','special','final'].includes(saved?.phase);
      const age=Date.now()-Number(saved?.updatedAtMs||0);
      if(active && age>=0 && age<6*60*60*1000){
        savedGameToResume=saved;
        startupDecision=true;
        hostBootPending=false;
        renderHost();
      }else{
        await resetToHome();
      }
    }catch(err){
      if(attempt!==bootAttempt) return;
      // Do not overwrite a remote game after a failed read or timeout.
      startupError='Could not check for saved game: '+(err.message||String(err));
      lastSyncStatus='SYNC ERROR';
      lastSyncError=startupError;
      hostBootPending=false;
      bootCheckResolved=false;
      renderHost();
    }
  }
  function bootErrorActionsHtml(){
    if(!startupError || bootCheckResolved || allowUncheckedStart)return '';
    return `<div class="center-actions" style="margin-top:12px">
      <button class="primary" id="retrySavedCheck">RETRY</button>
      <button class="secondary" id="ignoreSavedCheck">CONTINUE WITHOUT SAVED GAME</button>
    </div><div class="demo-note" style="text-align:center">Game selection is locked until RETRY succeeds or you explicitly confirm continuing. Continuing may overwrite saved staging scores.</div>`;
  }
  function homeHtml(){
    return `<div class="home-wrap"><section class="home-card">
      <div class="home-hero">
        <img src="assets/compact_logo.png" class="logo" alt="I KNOW THAT!">
        <h1>THE FAMILY GAME OF THEN, NOW & EVERYTHING IN BETWEEN</h1>
      </div>
      <div class="mode-grid mode-grid-two">
        <button class="mode-card" data-mode="trivia" ${(!bootCheckResolved&&!allowUncheckedStart)?'disabled':''}><div class="icon">!</div><div><h2>TRIVIA GAME</h2></div><div class="go">START GAME →</div></button>
        <button class="mode-card showdown" data-mode="showdown" ${(!bootCheckResolved&&!allowUncheckedStart)?'disabled':''}><div class="icon">⚡</div><div><h2>FAMILY SHOWDOWN</h2></div><div class="go">START SHOWDOWN →</div></button>
      </div>
      ${practiceLinks()}
      <div class="home-join">
        ${!PRACTICE&&ENV==='staging'?'<img class="home-qr" src="assets/scan-to-join-staging.png" alt="QR code for the player registration page">':''}
        <div class="home-join-copy"><h2>${!PRACTICE&&ENV==='staging'?'SCAN TO JOIN':'PHONE JOIN LINK'}</h2><p>${!PRACTICE&&ENV==='staging'?'Open your phone camera and scan to add your name.':'Open this link on each player’s phone.'}</p><div class="home-join-link">${esc(routeUrl('player.html'))}</div></div>
      </div>
      ${startupError?`<div class="demo-note">${esc(startupError)}</div>`:""}
      ${bootErrorActionsHtml()}
    </section></div>`;
  }

  function gameLobbyHtml(){
    const players=state.mode==='showdown' ? familyRoster.filter(p=>p.playing && state.teamAssignments[p.id] && state.teams[state.teamAssignments[p.id]]) : state.players;
    return `<div class="game-lobby-layout">
      <section class="lobby-panel">
        <div class="lobby-logo"><img src="assets/compact_logo.png" alt="I KNOW THAT!"></div>
        <h1>${state.mode==='showdown'?'FAMILY SHOWDOWN':'TRIVIA GAME'} · READY TO START?</h1>
        <p>Check the phones on the left. The question will stay hidden on the Host and TV until you start.</p>
        <div class="lobby-roster-note">${players.length} PLAYER${players.length===1?'':'S'} REGISTERED ${state.mode==='showdown'?'· '+Object.keys(state.teams).length+' FAMILIES':''}</div>
        <button class="primary lobby-start" id="lobbyStart" data-action="start-game">▶ START GAME</button>
        <div class="small-muted">The TV counts down from 10 once, then displays Question 1. You can change the hidden reading delay during gameplay.</div>
        <button class="secondary" id="lobbyBack">← EDIT ${state.mode==='showdown'?'FAMILIES':'PLAYERS'}</button>
      </section>
      <aside class="host-buzzer-sidebar lobby-buzzer-sidebar">${window.IKT_HOST_BUZZER?.hostHtml()||'Waiting for phones…'}</aside>
    </div>`;
  }

  function playersHtml(){
    if(state.mode==='showdown') return showdownSetupHtml();
    const eligible=rosterForMode();
    const included=state.mode==='showdown'?eligible:eligible.slice(0,15);
    const excluded=state.mode==='showdown'?[]:eligible.slice(15);
    const enough=state.mode==='showdown'
      ? eligible.some(p=>p.team==='nextgen') && eligible.some(p=>p.team==='oldschool')
      : included.length>=1;
    const visibleRoster=familyRoster.filter(p=>state.mode==='showdown'||state.mode==='trivia'||p.team===state.mode);
    const names=visibleRoster.map(p=>`<div class="player-chip" style="grid-template-columns:32px minmax(0,1fr) auto auto">
      <span class="player-num">${p.playing?'✓':'–'}</span>
      <span class="player-name">${esc(p.name)}${state.mode==='showdown'?` · ${p.team==='nextgen'?'NEXT GEN':'OLD SCHOOL'}`:''}</span>
      <button class="secondary" data-roster-toggle="${esc(p.id)}" style="padding:5px">${p.playing?'SIT OUT':'PLAY'}</button>
      <button class="danger-btn" data-roster-remove="${esc(p.id)}" style="padding:5px">REMOVE</button>
    </div>`).join('');
    return `<div class="setup-wrap"><section class="setup-card">
      <div class="setup-head"><div><h1>WHO'S PLAYING?</h1><p>Players join from their phones. The Host may sit out or remove any name.</p></div>
      <div class="setup-count">${included.length} PLAYING</div></div>
      <div class="setup-body">
        <div class="small-muted" style="margin-bottom:10px">PLAYER LINK (SAME EVERY TIME)</div>
        <div class="display-url" style="font-size:15px;margin-bottom:16px">${esc(routeUrl('player.html'))}</div>
        ${excluded.length?`<div class="demo-note" style="margin-bottom:10px">15 MAX — ${excluded.length} NOT INCLUDED: ${excluded.map(p=>esc(p.name)).join(', ')}</div>`:''}
        <div class="player-grid">${names||'<div class="small-muted">Waiting for players to join…</div>'}</div>
        ${timerSettingHtml()}
        ${rosterError?`<div class="demo-note">ROSTER ERROR: ${esc(rosterError)}</div>`:''}
      </div>
      <div class="setup-footer"><span class="small-muted">Only marked PLAYING names count. TV connects automatically.</span><button class="primary" id="startFromSetup" ${enough?'':'disabled'}>CONTINUE TO LOBBY →</button></div>
    </section></div>`;
  }
  function showdownSetupHtml(){
    const active=familyRoster.filter(p=>p.playing);
    const teams=Object.entries(state.teams);
    const assigned=active.filter(p=>state.teams[state.teamAssignments[p.id]]);
    const eligibleFamilies=teams.filter(([id,t])=>t.members.length);
    const canStart=eligibleFamilies.length>=2 && assigned.length>=2;
    const available=active.filter(p=>!state.teams[state.teamAssignments[p.id]]);
    const options=(current='')=>`<option value="">Unassigned</option>${teams.map(([id,t])=>`<option value="${id}" ${current===id?'selected':''}>${esc(t.name)}</option>`).join('')}`;
    const bucket=(id,t)=>`<section class="family-setup-bucket">
      <label class="small-muted">FAMILY NAME <input class="family-name-input" data-family-name="${id}" maxlength="38" value="${esc(t.name)}"></label>
      <div class="family-bucket-count">${t.members.length} PLAYER${t.members.length===1?'':'S'}</div>
      ${active.filter(p=>state.teamAssignments[p.id]===id).map(p=>`<div class="family-member"><strong>${esc(p.name)}</strong><select class="family-move" data-family-assign="${esc(p.id)}" aria-label="Move ${esc(p.name)}">${options(id)}</select></div>`).join('') || '<div class="small-muted">No players assigned yet</div>'}
    </section>`;
    return `<div class="setup-wrap"><section class="setup-card">
      <div class="setup-head"><div><h1>FAMILY SHOWDOWN SETUP</h1><p>Create your families and assign players. Each family needs at least one player.</p></div><div class="setup-count">${assigned.length} ASSIGNED</div></div>
      <div class="setup-body">
        ${timerSettingHtml()}
        <div class="family-number"><label for="familyCount"><strong>NUMBER OF FAMILIES</strong></label><input type="number" id="familyCount" min="2" step="1" value="${state.teamCount}" style="width:90px"><button class="secondary" id="applyFamilyCount">APPLY</button></div>
        <h3>UNASSIGNED PLAYERS (${available.length})</h3>
        <div class="family-unassigned">${available.map(p=>`<div class="family-member"><strong>${esc(p.name)}</strong><select class="family-move" data-family-assign="${esc(p.id)}" aria-label="Assign ${esc(p.name)}">${options()}</select></div>`).join('') || '<div class="small-muted">Everyone is assigned!</div>'}</div>
        <h3>FAMILIES</h3><div class="family-buckets">${teams.map(([id,t])=>bucket(id,t)).join('')}</div>
        <div class="small-muted" style="margin-top:12px">${familyRoster.filter(p=>!p.playing).length} sitting out · A player can be moved by selecting another family.</div>
        ${rosterError?`<div class="demo-note">ROSTER ERROR: ${esc(rosterError)}</div>`:''}
      </div>
      <div class="setup-footer"><span class="small-muted">At least 2 families with players are needed. Players join using the QR code on the homepage.</span><button class="primary" id="startFromSetup" ${canStart?'':'disabled'}>CONTINUE TO LOBBY →</button></div>
    </section></div>`;
  }
  function setFamilyCount(n){
    if(!Number.isInteger(n)||n<2||n>100){alert('Enter 2 to 100 families.');return;}
    if(n<state.teamCount){
      const toRemove=Object.keys(state.teams).filter(k=>Number(k.replace('family',''))>n);
      if(toRemove.some(k=>state.teams[k]?.members?.length) && !confirm('Players in removed families will become unassigned. Continue?'))return;
      for(const k of toRemove){delete state.teams[k];}
      for(const [player,k] of Object.entries(state.teamAssignments))if(!state.teams[k])delete state.teamAssignments[player];
    }else for(let i=state.teamCount+1;i<=n;i++)state.teams['family'+i]={name:'FAMILY '+i,score:0,members:[]};
    state.teamCount=n;applyRosterToSetup();
  }
  function setFamilyAssignment(playerId,teamId){
    if(!familyRoster.some(p=>p.id===playerId)|| (teamId&&!state.teams[teamId]))return;
    if(teamId)state.teamAssignments[playerId]=teamId;else delete state.teamAssignments[playerId];
    applyRosterToSetup();
  }
  function commitFamilyNames(){
    document.querySelectorAll('[data-family-name]').forEach(el=>{
      const team=state.teams[el.dataset.familyName];
      if(team)team.name=el.value.trim().slice(0,38)||team.name;
    });
  }
  // Editing the teams is an overlay-like Host-only screen: the current game phase,
  // question, scores, attempts, and TV state remain untouched until SAVE.
  function beginFamilyEdit(){
    if(state.mode!=='showdown'||!['question','special'].includes(state.phase))return;
    freezeFamilyClock();
    familyEditDraft={
      teams:deepClone(state.teams),
      count:Number(state.teamCount)||Object.keys(state.teams).length,
      assignments:deepClone(state.teamAssignments)
    };
    sync();
  }
  function editFamiliesHtml(){
    const d=familyEditDraft;
    const active=familyRoster.filter(p=>p.playing);
    const teams=Object.entries(d.teams);
    const unassigned=active.filter(p=>!d.teams[d.assignments[p.id]]);
    const options=(current='')=>`<option value="">Unassigned</option>${teams.map(([id,t])=>`<option value="${id}" ${current===id?'selected':''}>${esc(t.name)}</option>`).join('')}`;
    const rows=(items)=>items.map(p=>`<div class="family-member"><strong>${esc(p.name)}</strong><select class="family-move" data-edit-assign="${esc(p.id)}" aria-label="Move ${esc(p.name)}">${options(d.assignments[p.id]||'')}</select></div>`).join('')||'<div class="small-muted">No players</div>';
    return `<div class="setup-wrap"><section class="setup-card">
      <div class="setup-head"><div><h1>EDIT FAMILIES</h1><p>Update teams without restarting. Current scores and question will be preserved.</p></div><div class="setup-count">GAME PAUSED ON HOST</div></div>
      <div class="setup-body">
        <div class="family-number"><label for="editFamilyCount"><strong>NUMBER OF FAMILIES</strong></label><input type="number" id="editFamilyCount" min="2" max="100" step="1" value="${d.count}" style="width:90px"><button class="secondary" id="editApplyFamilyCount">APPLY</button></div>
        <h3>UNASSIGNED PLAYERS (${unassigned.length})</h3><div class="family-unassigned">${rows(unassigned)}</div>
        <h3>FAMILIES</h3><div class="family-buckets">${teams.map(([id,t])=>`<section class="family-setup-bucket">
          <label class="small-muted">FAMILY NAME <input class="family-name-input" data-edit-family-name="${id}" maxlength="38" value="${esc(t.name)}"></label>
          <div class="family-bucket-count">${active.filter(p=>d.assignments[p.id]===id).length} PLAYERS · SCORE ${state.teams[id]?.score??0}</div>
          ${rows(active.filter(p=>d.assignments[p.id]===id))}
        </section>`).join('')}</div>
        <p class="small-muted">New players can register while this screen is open. They will appear here when you refresh the editor.</p>
      </div>
      <div class="setup-footer"><button class="secondary" id="cancelFamilyEdit">CANCEL</button><button class="primary" id="saveFamilyEdit">SAVE & RETURN TO QUESTION →</button></div>
    </section></div>`;
  }
  function captureEditNames(){
    if(!familyEditDraft)return;
    document.querySelectorAll('[data-edit-family-name]').forEach(el=>{
      const t=familyEditDraft.teams[el.dataset.editFamilyName];
      if(t)t.name=el.value.trim().slice(0,38)||t.name;
    });
  }
  function changeEditCount(n){
    const d=familyEditDraft;if(!d)return;
    if(!Number.isInteger(n)||n<2||n>100){alert('Enter 2 to 100 families.');return;}
    if(n<d.count){
      const removed=Object.keys(d.teams).filter(k=>Number(k.slice(6))>n);
      const scored=removed.filter(k=>(state.teams[k]?.score||0)!==0);
      if(scored.length){alert('Cannot remove a family with a score. Keep that family to preserve all scores.');return;}
      if(removed.some(k=>Object.values(d.assignments).includes(k))&&!confirm('Players in removed families will become unassigned. Continue?'))return;
      for(const k of removed)delete d.teams[k];
      for(const [pid,k] of Object.entries(d.assignments))if(!d.teams[k])delete d.assignments[pid];
    }else for(let i=d.count+1;i<=n;i++)d.teams['family'+i]={name:'FAMILY '+i,score:0,members:[]};
    d.count=n;renderHost();
  }
  async function saveFamilyEdit(){
    if(!familyEditDraft)return;
    captureEditNames();
    const d=familyEditDraft;
    const active=familyRoster.filter(p=>p.playing);
    const populated=Object.keys(d.teams).filter(id=>active.some(p=>d.assignments[p.id]===id));
    if(populated.length<2){alert('At least two families must have active players.');return;}
    // Any team currently answering must remain in the game and have players.
    if(state.activeTeam && !populated.includes(state.activeTeam)){
      alert('The family currently answering needs at least one player. Finish its turn first.');return;
    }
    for(const [id,t] of Object.entries(state.teams)){
      if(!d.teams[id] && (t.score!==0||state.attemptedTeams.includes(id)||state.activeTeam===id)){
        alert('Cannot remove a family that has scored or attempted this question.');return;
      }
    }
    snapshotForUndo();
    for(const [id,t] of Object.entries(d.teams)){
      t.score=state.teams[id]?.score??0;
      t.members=active.filter(p=>d.assignments[p.id]===id).map(p=>p.name);
    }
    state.teams=d.teams;
    state.teamAssignments=d.assignments;
    state.teamCount=d.count;
    familyEditDraft=null;
    if(state.tvOverride!=='pause')resumeFamilyClock();
    await sync();
  }

  // Late arrivals join the existing saved game; never prepareGame(), reset scores,
  // change the question, or clear prior buzz history here.
  function lateJoinUrl(){return routeUrl('player.html');}
  function lateJoinCandidates(){
    const enrolled=new Set(state.players.map(p=>p.id));
    return familyRoster.filter(p=>p.playing &&
      (state.mode==='showdown' ? !state.teamAssignments[p.id] : !enrolled.has(p.id)));
  }
  function lateJoinHostHtml(){
    const candidates=lateJoinCandidates();
    const teamOptions=Object.entries(state.teams||{}).map(([id,t])=>`<option value="${esc(id)}">${esc(t.name)}</option>`).join('');
    return `<div class="setup-wrap"><section class="setup-card late-join-host">
      <div class="setup-head"><div><h1>ADD PLAYERS · GAME PAUSED</h1><p>Current question, scores, and buzz order are saved. New players can answer starting with the next question.</p></div><div class="setup-count">${esc(state.mode==='showdown'?'FAMILY SHOWDOWN':'TRIVIA GAME')}</div></div>
      <div class="setup-body late-join-grid">
        <div class="late-join-qr">${!PRACTICE&&ENV==='staging'?'<img src="assets/scan-to-join-staging.png" alt="Scan to join this game">':''}<strong>JOIN THIS GAME</strong><small>${esc(lateJoinUrl())}</small></div>
        <div class="late-join-list"><h2>NEW ARRIVALS</h2>
          ${Object.entries(state.lateJoinEligibleFrom||{}).filter(([id,n])=>Number(n)===state.questionIndex+1).map(([id])=>{
            const p=familyRoster.find(v=>v.id===id);
            const team=state.mode==='showdown'?state.teams[state.teamAssignments[id]]?.name:null;
            return `<div class="late-join-person"><strong>✓ ${esc(p?.name||state.players.find(v=>v.id===id)?.name||'Player')}</strong><span>${esc(team||'JOINED · 0 POINTS')} · PLAYS NEXT QUESTION</span></div>`;
          }).join('')}
          ${candidates.length?candidates.map(p=>`<div class="late-join-person"><strong>${esc(p.name)}</strong>${state.mode==='showdown'?`<select data-join-team="${esc(p.id)}" aria-label="Choose family for ${esc(p.name)}"><option value="">Choose family…</option>${teamOptions}</select><button class="teal-btn" data-join-assign="${esc(p.id)}">ASSIGN TO FAMILY</button>`:'<span>JOINING TRIVIA · 0 POINTS</span>'}</div>`).join(''):'<p class="small-muted">Waiting for someone to register on their phone…</p>'}
          <p class="small-muted">${state.mode==='showdown'?'Assign each late arrival to a family before resuming.':'Newly registered players are added automatically with 0 points.'}</p>
          <button class="primary" id="resumeLateJoin">▶ RESUME SAME GAME</button>
        </div>
      </div></section></div>`;
  }
  function enrollPendingTrivia(){
    if(state.mode!=='trivia'||!['question','countdown'].includes(state.phase))return false;
    let changed=false;
    for(const p of lateJoinCandidates()){
      if(state.players.length>=15)break;
      if(state.players.some(v=>v.id===p.id))continue;
      state.players.push({id:p.id,name:p.name,score:0});
      // Do not allow a late arrival to jump in after the question is shown.
      const eligible=state.phase==='countdown'?state.questionIndex:state.questionIndex+1;
      (state.lateJoinEligibleFrom ||= {})[p.id]=eligible;
      // Undo is for answers/scores; do not undo a player's admission.
      for(const previous of history){
        if(previous.mode==='trivia'&&!previous.players.some(v=>v.id===p.id)){
          previous.players.push({id:p.id,name:p.name,score:0});
          (previous.lateJoinEligibleFrom ||= {})[p.id]=eligible;
        }
      }
      changed=true;
    }
    return changed;
  }
  async function syncLateJoinTrivia(){
    if(state.mode!=='trivia'||!['question','countdown'].includes(state.phase)||joinBusy)return;
    joinBusy=true;
    const original=state;
    try{
      if(enrollPendingTrivia())await sync();else renderHost();
    }finally{
      joinBusy=false;
      renderHost();
      // A roster update received during the preceding write still gets admitted.
      if(state===original&&state.players.length<15&&lateJoinCandidates().length)void syncLateJoinTrivia();
    }
  }
  async function openLateJoin(){
    if(state.tvOverride==='join'||!['question','countdown'].includes(state.phase))return;
    // During the first opening countdown, adding people is safe; shifting the
    // start deadline keeps the one-time countdown intact when play resumes.
    state.joinPausedAtMs=Date.now();
    state.tvOverride='join';
    // A queued unanswered round is cancelled; the same question gets a new
    // reading window after resuming. Never assign an accidental answer.
    if(!state.activePlayer&&!state.activeTeam)window.IKT_HOST_BUZZER?.cancelRound({silent:true});
    await sync();
    // Include phones already registered before the Host opens the join screen.
    if(state.mode==='trivia')await syncLateJoinTrivia();
  }
  async function assignLateJoinFamily(id,teamId){
    if(state.tvOverride!=='join'||state.mode!=='showdown'||!state.teams[teamId])return;
    const p=familyRoster.find(x=>x.id===id&&x.playing);
    if(!p||state.teamAssignments[id])return;
    snapshotForUndo();
    state.teamAssignments[id]=teamId;
    if(!state.teams[teamId].members.includes(p.name))state.teams[teamId].members.push(p.name);
    (state.lateJoinEligibleFrom ||= {})[id]=state.questionIndex+1;
    await sync();
  }
  async function resumeLateJoin(){
    if(state.tvOverride!=='join')return;
    // If a roster update is still syncing, do not resume until it completes.
    if(joinBusy){alert('A player is joining. Wait a moment, then resume.');return;}
    if(state.mode==='trivia')await syncLateJoinTrivia();
    const unassigned=lateJoinCandidates();
    if(state.mode==='trivia'&&unassigned.length&&!confirm('The 15-player limit has been reached. Resume without the remaining arrivals?'))return;
    if(state.mode==='showdown' && unassigned.length){
      if(!confirm(`${unassigned.length} registered player(s) are not assigned to a family yet. Resume anyway?`))return;
    }
    const delay=Math.max(0,Date.now()-Number(state.joinPausedAtMs||Date.now()));
    for(const key of ['gameStartAtMs','answerStartsAtMs','triviaAnswerDeadlineMs','triviaIntroDeadlineMs','familyTimerDeadlineMs']){
      if(state[key]!=null)state[key]=Number(state[key])+delay;
    }
    state.tvOverride='';state.joinPausedAtMs=null;
    await sync();
    if(state.phase==='countdown')scheduleOpeningQuestion();
    else if(state.phase==='question'&&!state.resolved&&!state.activePlayer&&!state.activeTeam)autoStartPhoneRound();
  }

  function showdownPlayersHtml(){ return playersHtml(); }
  function displayUrl(){ return routeUrl('tv.html'); }

  function rulesForMode(){
    if(state.mode==='showdown') return [
      ['FAMILIES FACE OFF.','Discuss with your team before your final answer.'],
      ['THE POINTS GO UP.','Each correct answer earns one point; wrong answers cost one.'],
      ['A MISS CAN BECOME A STEAL.','The other team may get one shot at the points.'],
      ['EXPECT A FEW SURPRISES.','Use hints and try your best. Special rounds are not active tonight.']
    ];
    return [
      ['LISTEN TO THE QUESTION.','Keep your answer to yourself until you are called on.'],
      ['USE A HINT IF YOU NEED IT.','Hints do not normally cost points.'],
      ['GET IT RIGHT. GET THE POINT.','If you miss, someone else may get a steal chance.'],
      ['HIGHEST SCORE WINS.','Bragging rights are absolutely included.']
    ];
  }

  function instructionsHostHtml(){
    return `<div class="setup-wrap"><section class="instructions-host">
      <h1>INSTRUCTIONS ARE ON THE TV</h1>
      <div class="rule-grid">${rulesForMode().map((r,i)=>`<div class="rule"><div class="rule-num">${i+1}</div><div><b>${r[0]}</b><span>${r[1]}</span></div></div>`).join('')}</div>
      <div class="center-actions"><button class="secondary" id="previewInstructions">TV PREVIEW</button><button class="primary" id="startGame" data-action="start-game">START GAME →</button></div>
    </section></div>`;
  }

  function questionHostHtml(){
    const q=state.currentQuestion;
    if(!q) return `<div class="setup-wrap"><div class="modal"><h2>No question loaded.</h2></div></div>`;
    const points=currentPoints();
    const teamTurn=state.mode==='showdown'
      ? `<div class="turn-banner">${state.activeTeam ? `${esc(state.teams[state.activeTeam]?.name||'FAMILY')} IS ANSWERING` : 'WAITING FOR A FAMILY TO BUZZ'}</div>`
      : '';
    const revealLocked = !state.resolved;

    return `${state.phase==='countdown'?'<div class="host-starting-note">TV OPENING COUNTDOWN · BUZZERS WAITING</div>':''}<div class="game-grid with-buzzer-sidebar ${state.phase==='countdown'?'host-prestart':''}">
      <aside class="host-buzzer-sidebar">${window.IKT_HOST_BUZZER?.hostHtml()||'<div>PHONE BUZZERS WAITING</div>'}</aside>
      <section class="question-panel">
        <div class="qtop">

          <div class="qcat">${esc(q.category)}</div>
          <div class="qpts">${points} POINT${points===1?'':'S'}</div>
        </div>

        <div class="qcard">
          ${teamTurn}
          <div class="qtext">${esc(q.question)}</div>

          <div class="host-private">
            <div class="host-answer">
              <div class="private-label">ANSWER · HOST ONLY</div>
              <div class="private-answer">${esc(q.answer)}</div>
            </div>
            <div class="host-hints">
              <div class="host-hint ${state.hintsUsed.includes(1)?'sent':''}">
                <div class="private-label">HINT 1 · ${state.hintsUsed.includes(1)?'ON TV':'HOST ONLY'}</div>
                <div>${esc(q.hint1)}</div>
              </div>
              <div class="host-hint ${state.hintsUsed.includes(2)?'sent':''}">
                <div class="private-label">HINT 2 · ${state.hintsUsed.includes(2)?'ON TV':'HOST ONLY'}</div>
                <div>${esc(q.hint2||'No second hint.')}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="primary-controls">
          <button class="secondary" id="hint1" ${state.hintsUsed.includes(1)?'disabled':''}>${state.hintsUsed.includes(1)?'✓ HINT 1 ON TV':'💡 SHOW HINT 1 ON TV'}</button>
          <button class="secondary" id="hint2" ${state.hintsUsed.includes(2)?'disabled':''}>${state.hintsUsed.includes(2)?'✓ HINT 2 ON TV':'💡 SHOW HINT 2 ON TV'}</button>
          <button class="green-btn" id="reveal" ${(state.revealed||revealLocked)?'disabled':''}>${state.revealed?'✓ ANSWER IS ON TV':revealLocked?'FINISH ANSWER FIRST':'SHOW ANSWER ON TV'}</button>
        </div>

        ${timerSettingHtml()}
        ${buzzerReadSettingHtml()}
        <div class="sub-controls">
          <button class="secondary" id="changeQ" ${questionTransitionBusy||state.phase!=='question'||state.resolved||state.activePlayer||state.activeTeam||state.tvOverride?'disabled':''}>↻ CHANGE QUESTION</button>
          <button class="secondary" id="undoBtn" ${history.length?'':'disabled'}>↶ UNDO</button>
          <button class="secondary" id="adjustScoresBtn">± ADJUST SCORES</button>
          <button class="secondary" id="showScore">${state.tvOverride==='scoreboard'?'← RETURN TO QUESTION':'▤ SHOW SCORE'}</button>
          <button class="secondary" id="pauseTv">${state.tvOverride==='pause'?'▶ RESUME TV':'Ⅱ PAUSE TV'}</button>
          ${state.mode==='showdown'?'<button class="secondary" id="editFamiliesBtn">✎ EDIT FAMILIES</button>':''}
        </div>
      </section>

      ${state.mode==='showdown'?showdownControlHtml():individualControlHtml()}
    </div>`;
  }

  function individualControlHtml(){
    const readyForNext=state.resolved && state.revealed;
    const answering=state.players.find(p=>p.id===state.activePlayer);
    return `<aside class="score-control score-control-pinned">
      <div class="pinned-standing"><div class="score-title">INDIVIDUAL SCORE</div>
      <div class="player-score-list">${sortedPlayers().map(p=>`<div class="pscore"><span>${esc(p.name)}</span><strong>${p.score}</strong></div>`).join('')}</div></div>
      <div class="score-action-area">
      ${state.resolved?'<div class="small-muted" style="text-align:center">Question complete.</div>':answering?`
        <div class="small-muted" style="text-align:center">${esc(answering.name)} IS ANSWERING</div>
        <div class="family-clock"><span>ANSWER TIME</span><strong data-trivia-countdown>${triviaSeconds(state)}s</strong></div>
        <button class="teal-btn" data-award-player="${esc(answering.id)}">✓ SHOW ANSWER ON TV · +1</button>
        <button class="wrong-btn" id="wrongGuess">✕ WRONG · −1 / NEXT PLAYER</button>
      `:`<div class="small-muted waiting-phone-buzz" style="text-align:center">WAITING FOR PHONE BUZZERS</div>
        <details class="host-buzz-override"><summary>HOST OVERRIDE · MANUAL BUZZ</summary>
        ${state.players.map(p=>`<button class="secondary" style="width:100%;margin:3px 0" data-claim-player="${esc(p.id)}" ${state.attemptedPlayers.includes(p.id)||Number(state.lateJoinEligibleFrom?.[p.id]??0)>state.questionIndex?'disabled':''}>${esc(p.name)} ${state.attemptedPlayers.includes(p.id)?'· ALREADY ANSWERED':Number(state.lateJoinEligibleFrom?.[p.id]??0)>state.questionIndex?'· NEXT QUESTION':'BUZZED'}</button>`).join('')}
        </details>
      `}
      <button class="secondary" id="passQ" ${state.resolved?'disabled':''}>PASS · NOBODY KNOWS</button>
      <div class="resolution ${state.resolved?'done':''}">${esc(state.resolution||'WAITING FOR FIRST BUZZ')}</div>
      <button class="primary next-button" id="nextQ" ${readyForNext?'':'disabled'}>NEXT QUESTION →</button>
      <div class="gate">${readyForNext?'Question complete.':'15-second default per player. Hints add 5 seconds. Wrong or timeout costs −1.'}</div>
      </div>
    </aside>`;
  }

  function showdownControlHtml(){
    const ready=state.resolved && state.revealed;
    const allFamilies=Object.entries(state.teams);
    return `<aside class="score-control score-control-pinned"><div class="pinned-standing"><div class="score-title">FAMILY SCORE</div>
      <div class="team-standing-list">${Object.entries(state.teams).sort((a,b)=>b[1].score-a[1].score).map(([id,t])=>`<div class="team-score-card"><span class="tname">${esc(t.name)}</span><span class="tscore">${t.score}</span></div>`).join('')}</div></div>
      <div class="score-action-area">
      ${state.resolved?'<div class="small-muted" style="text-align:center">Question complete.</div>':state.activeTeam?`
        <div class="small-muted" style="text-align:center">${esc(state.teams[state.activeTeam].name)} is answering</div>
        <div class="family-clock"><span>FAMILY DISCUSSION</span><strong data-family-countdown>${familySeconds(state)}s</strong></div>
        <button class="teal-btn" data-award-team="${state.activeTeam}">✓ SHOW ANSWER ON TV · +1</button>
        <button class="wrong-btn" id="wrongFamily">✕ WRONG · −1 / NEXT FAMILY</button>
      `:`<div class="small-muted waiting-phone-buzz" style="text-align:center">WAITING FOR FAMILY BUZZERS</div>
        <details class="host-buzz-override"><summary>HOST OVERRIDE · MANUAL BUZZ</summary>
        ${allFamilies.map(([id,t])=>`<button class="secondary" style="width:100%;margin:3px 0" data-claim-family="${id}" ${(!t.members.length||state.attemptedTeams.includes(id))?'disabled':''}>${esc(t.name)} ${!t.members.length?'· NO PLAYERS':state.attemptedTeams.includes(id)?'· ALREADY ANSWERED':'BUZZED'}</button>`).join('')}
        </details>
      `}
      <button class="secondary" id="passQ" ${state.resolved?'disabled':''}>PASS · NOBODY KNOWS</button>
      <div class="resolution ${state.resolved?'done':''}">${esc(state.resolution||'WAITING FOR FIRST BUZZ')}</div>
      <button class="primary next-button" id="nextQ" ${ready?'':'disabled'}>NEXT QUESTION →</button>
      <div class="gate">${ready?'Question complete.':`Each family has one ${answerTimerSetting()}-second discussion attempt. Hints add 5 seconds while answering. A timeout costs −1.`}</div>
      </div>
    </aside>`;
  }
  function specialHostHtml(){
    const s=state.special;
    if(!s) return questionHostHtml();
    if(s.type==='bonus') return bonusHostHtml(s);
    if(s.type==='rapid') return rapidHostHtml(s);
    if(s.type==='omega') return omegaHostHtml(s);
    return visualHostHtml(s);
  }

  function bonusHostHtml(s){
    const q=s.question;
    const wrongActive=state.resultOverlay?.kind==='wrong';
    const ready=s.resolved && s.revealed;

    return `<div class="game-grid">
      <section class="question-panel">
        <div class="qtop">
          <div class="qcount">SPECIAL</div>
          <div class="qcat">★+ BONUS VAULT</div>
          <div class="qpts">+${s.value} POINT${s.value===1?'':'S'}</div>
        </div>

        <div class="qcard">
          <div class="qtext">${esc(q.question)}</div>

          <div class="host-private">
            <div class="host-answer">
              <div class="private-label">ANSWER · HOST ONLY</div>
              <div class="private-answer">${esc(q.answer)}</div>
            </div>

            <div class="host-hints">
              <div class="host-hint ${s.hintsUsed?.includes(1)?'sent':''}">
                <div class="private-label">HINT 1 · ${s.hintsUsed?.includes(1)?'ON TV':'HOST ONLY'}</div>
                <div>${esc(q.hint1)}</div>
              </div>
              <div class="host-hint ${s.hintsUsed?.includes(2)?'sent':''}">
                <div class="private-label">HINT 2 · ${s.hintsUsed?.includes(2)?'ON TV':'HOST ONLY'}</div>
                <div>${esc(q.hint2)}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="primary-controls">
          <button class="secondary" id="bonusHint1" ${s.hintsUsed?.includes(1)?'disabled':''}>${s.hintsUsed?.includes(1)?'✓ HINT 1 ON TV':'💡 SHOW HINT 1 ON TV'}</button>
          <button class="secondary" id="bonusHint2" ${s.hintsUsed?.includes(2)?'disabled':''}>${s.hintsUsed?.includes(2)?'✓ HINT 2 ON TV':'💡 SHOW HINT 2 ON TV'}</button>
          <button class="green-btn" disabled>${s.revealed?'✓ ANSWER IS ON TV':'ANSWER REVEALS WITH SCORE / PASS'}</button>
        </div>

        <div class="sub-controls">
          <button class="secondary" id="undoBtn" ${history.length?'':'disabled'}>↶ UNDO</button>
          <button class="secondary" id="showScore">${state.tvOverride==='scoreboard'?'← RETURN TO QUESTION':'▤ SHOW SCORE'}</button>
          <button class="secondary" id="pauseTv">${state.tvOverride==='pause'?'▶ RESUME TV':'Ⅱ PAUSE TV'}</button>
          <button class="secondary" id="exitSpecial">← RETURN TO SHOWDOWN</button>
        </div>
      </section>

      <aside class="score-control">
        <div class="score-title">TEAM SCORE</div>

        <div class="team-score-card">
          <span class="tname">NEXT GEN</span>
          <span class="tscore">${state.teams.nextgen.score}</span>
        </div>
        <div class="team-score-card old">
          <span class="tname">OLD SCHOOL</span>
          <span class="tscore">${state.teams.oldschool.score}</span>
        </div>

        <div class="bonus-value-box">
          <div class="bonus-value-label">BONUS POINT VALUE</div>
          <div class="value-row">
            ${[1,2,3,5].map(v=>`<button class="secondary bonus-value-btn ${s.value===v?'selected':''}" data-bonus-value="${v}" ${s.resolved?'disabled':''}>+${v}</button>`).join('')}
          </div>
        </div>

        ${wrongActive?`<div class="host-wrong-confirm">✕ WRONG SENT TO TV</div>`:''}

        <button class="wrong-btn ${wrongActive?'active':''}" id="bonusWrong" ${(!s.resolved&&!s.revealed&&!wrongActive)?'':'disabled'}>
          ${wrongActive?'✕ WRONG SENT TO TV':'✕ WRONG · KEEP QUESTION OPEN'}
        </button>

        <button class="teal-btn" data-bonus-team="nextgen" ${s.resolved?'disabled':''}>NEXT GEN +${s.value}</button>
        <button class="primary" data-bonus-team="oldschool" ${s.resolved?'disabled':''}>OLD SCHOOL +${s.value}</button>
        <button class="secondary" id="bonusPass" ${s.resolved?'disabled':''}>PASS · NO POINTS</button>

        <div class="resolution ${s.resolved?'done':''}">${esc(s.result||'WAITING FOR AN ANSWER')}</div>

        <button class="primary next-button" id="bonusNext" ${ready?'':'disabled'}>DRAW ANOTHER BONUS →</button>
      </aside>
    </div>`;
  }

  function rapidRemaining(s){
    if(!s.running) return s.stage==='finish'?0:60;
    return Math.max(0,Math.ceil((s.endAt-Date.now())/1000));
  }

  function rapidHostHtml(s){
    const item=s.items[Math.min(s.index,s.items.length-1)];
    const itemNum=Math.min(s.index+1,s.items.length);

    return `<div class="game-grid">
      <section class="question-panel">
        <div class="qtop">
          <div class="qcount">${s.stage==='game'?`LOGO ${itemNum} OF ${s.items.length}`:'SPECIAL'}</div>
          <div class="qcat">⚡ RAPID FIRE · ${state.teams[s.team].name}</div>
          <div class="qpts">1 POINT EACH</div>
        </div>

        <div class="qcard rapid-qcard">
          ${s.stage==='intro'?`
            <div class="rapid-intro-big">60 SECONDS</div>
            <div class="qtext">NAME EACH LOGO AS FAST AS YOU CAN.</div>
          `:s.stage==='finish'?`
            <div class="rapid-intro-big">ROUND COMPLETE</div>
            <div class="qtext">${s.correct} POINT${s.correct===1?'':'S'} EARNED</div>
          `:`
            <div class="rapid-host-logo">${visualAssetHtml(item,'rapid')}</div>
            <div class="host-private rapid-answer-private">
              <div class="host-answer">
                <div class="private-label">ANSWER · HOST ONLY</div>
                <div class="private-answer">${esc(item?.answer||'')}</div>
              </div>
            </div>
          `}
        </div>

        <div class="sub-controls">
          <button class="secondary" id="exitSpecial">← RETURN TO SHOWDOWN</button>
        </div>
      </section>

      <aside class="score-control rapid-control">
        <div class="score-title">RAPID FIRE</div>
        <div class="rapid-team-label">${state.teams[s.team].name}</div>

        <div class="rapid-timer-box">
          <div class="rapid-timer-label">TIME</div>
          <div class="timer-host">${rapidRemaining(s)}</div>
        </div>

        <div class="team-score-card">
          <span class="tname">NEXT GEN</span>
          <span class="tscore">${state.teams.nextgen.score}</span>
        </div>
        <div class="team-score-card old">
          <span class="tname">OLD SCHOOL</span>
          <span class="tscore">${state.teams.oldschool.score}</span>
        </div>

        ${s.stage==='intro'?`
          <button class="primary" id="rapidStart">START 60 SECONDS</button>
        `:s.stage==='game'?`
          <button class="green-btn rapid-big-action" id="rapidCorrect" ${s.advancing?'disabled':''}>+1 · NEXT LOGO</button>
          <button class="secondary rapid-big-action" id="rapidPass" ${s.advancing?'disabled':''}>PASS · NEXT LOGO</button>
          <div class="resolution done">${s.correct} POINT${s.correct===1?'':'S'} · ${s.passed.length} PASSED · ${Math.max(0,s.items.length-s.index)} LEFT</div>
        `:`
          <button class="teal-btn" id="rapidSwitch">RUN OTHER TEAM</button>
        `}
      </aside>
    </div>`;
  }

  function omegaHostHtml(s){
    const q=s.question;

    return `<div class="game-grid">
      <section class="question-panel">
        <div class="qtop">
          <div class="qcount">FINAL SPECIAL</div>
          <div class="qcat">Ω OMEGA</div>
          <div class="qpts">FINAL CHALLENGE</div>
        </div>

        <div class="qcard">
          ${s.stage==='intro'
            ? `<div class="qtext">BOTH TEAMS ANSWER PRIVATELY. NO SPEED ADVANTAGE.</div>`
            : `<div class="qtext">${esc(q.question)}</div>`}

          <div class="host-private">
            <div class="host-answer">
              <div class="private-label">ANSWER · HOST ONLY</div>
              <div class="private-answer">${esc(q.answer)}</div>
            </div>
            <div class="host-hints">
              <div class="host-hint ${s.hintsUsed?.includes(1)?'sent':''}">
                <div class="private-label">HINT 1 · ${s.hintsUsed?.includes(1)?'ON TV':'HOST ONLY'}</div>
                <div>${esc(q.hint1)}</div>
              </div>
              <div class="host-hint ${s.hintsUsed?.includes(2)?'sent':''}">
                <div class="private-label">HINT 2 · ${s.hintsUsed?.includes(2)?'ON TV':'HOST ONLY'}</div>
                <div>${esc(q.hint2)}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="primary-controls">
          <button class="secondary" id="omegaHint1" ${s.hintsUsed?.includes(1)?'disabled':''}>${s.hintsUsed?.includes(1)?'✓ HINT 1 ON TV':'💡 SHOW HINT 1 ON TV'}</button>
          <button class="secondary" id="omegaHint2" ${s.hintsUsed?.includes(2)?'disabled':''}>${s.hintsUsed?.includes(2)?'✓ HINT 2 ON TV':'💡 SHOW HINT 2 ON TV'}</button>
          ${s.stage==='intro'
            ? `<button class="primary" data-omega-stage="question">SHOW OMEGA QUESTION</button>`
            : s.stage==='question'
              ? `<button class="secondary" data-omega-stage="locked">LOCK ANSWERS</button>`
              : s.stage==='locked'
                ? `<button class="green-btn" data-omega-stage="reveal">SHOW ANSWER ON TV</button>`
                : `<button class="green-btn" disabled>✓ ANSWER IS ON TV</button>`}
        </div>

        <div class="sub-controls">
          <button class="secondary" id="exitSpecial">← RETURN TO SHOWDOWN</button>
        </div>
      </section>

      <aside class="score-control">
        <div class="score-title">TEAM SCORE</div>
        <div class="team-score-card"><span class="tname">NEXT GEN</span><span class="tscore">${state.teams.nextgen.score}</span></div>
        <div class="team-score-card old"><span class="tname">OLD SCHOOL</span><span class="tscore">${state.teams.oldschool.score}</span></div>

        ${s.stage==='reveal'
          ? `<button class="teal-btn" data-omega-award="nextgen">NEXT GEN +1</button>
             <button class="primary" data-omega-award="oldschool">OLD SCHOOL +1</button>`
          : s.stage==='winner'
            ? `<div class="resolution done">${state.teams[s.winner]?.name||''} +1</div>`
            : `<div class="gate">Both teams answer privately. Lock answers before revealing.</div>`}
      </aside>
    </div>`;
  }

  async function visualAwardIndividual(playerId){
    const s=state.special;
    if(state.mode==='showdown' || !s || s.resolved) return;
    snapshotForUndo();

    const p=state.players.find(x=>x.id===playerId);
    if(!p) return;

    p.score += 1;
    s.resolved=true;
    s.revealed=true;
    s.resolution=`${p.name.toUpperCase()} +1 POINT`;

    await revealThenResult(`${p.name.toUpperCase()} +1`,'POINT AWARDED','score');
  }

  async function visualPassIndividual(){
    const s=state.special;
    if(state.mode==='showdown' || !s || s.resolved) return;
    snapshotForUndo();

    s.resolved=true;
    s.revealed=true;
    s.resolution='NO POINTS';

    await revealThenResult('NO POINTS','NO POINTS AWARDED','neutral');
  }

  async function visualAwardTeam(team){
    const s=state.special;
    if(state.mode!=='showdown' || !s || s.type!=='visual' || s.resolved) return;
    snapshotForUndo();

    state.teams[team].score += 1;
    s.resolved=true;
    s.revealed=true;
    s.resolution=`${state.teams[team].name} +1 POINT`;

    await revealThenResult(`${state.teams[team].name} +1`,'POINT AWARDED','score');
  }

  async function visualWrongTeam(){
    const s=state.special;
    if(state.mode!=='showdown' || !s || s.type!=='visual' || s.resolved || s.revealed) return;
    addResultOverlay('✕','WRONG — OTHER TEAM CAN ANSWER','wrong');
    await sync();
  }

  async function visualPassTeam(){
    const s=state.special;
    if(state.mode!=='showdown' || !s || s.type!=='visual' || s.resolved) return;
    snapshotForUndo();

    s.resolved=true;
    s.revealed=true;
    s.resolution='NO POINTS';

    await revealThenResult('NO POINTS','NO POINTS AWARDED','neutral');
  }

  async function nextVisualSpecialQuestion(){
    const s=state.special;
    if(!s || s.type!=='visual' || !s.resolved || !s.revealed) return;

    snapshotForUndo();

    if(s.index >= s.questions.length-1){
      s.stage='complete';
      await sync();
      return;
    }

    s.index += 1;
    s.question = s.questions[s.index];
    s.title = s.question.title || s.title;
    s.icon = s.question.icon || s.icon;
    s.hintsUsed = [];
    s.revealed = false;
    s.resolved = false;
    s.resolution = '';
    state.resultOverlay = null;
    await sync();
  }

  async function visualWrongIndividual(){
    const s=state.special;
    if(state.mode==='showdown' || !s || s.resolved || s.revealed) return;
    addResultOverlay('✕','WRONG — SOMEONE ELSE CAN ANSWER','wrong');
    await sync();
  }

  function visualHostHtml(s){
    const q=s.question;
    if(!q) return `<div class="setup-wrap"><div class="modal"><h2>No special question loaded.</h2></div></div>`;

    if(s.stage==='complete'){
      return `<div class="setup-wrap"><section class="instructions-host">
        <h1>${esc(s.title)} COMPLETE</h1>
        <div style="text-align:center;color:var(--teal);font-size:28px;font-weight:1000">5 QUESTIONS COMPLETE</div>
        <div class="center-actions">
          <button class="secondary" id="restartSpecialRound">PLAY THIS SPECIAL AGAIN</button>
          <button class="primary" id="exitSpecial">RETURN TO MAIN GAME</button>
        </div>
      </section></div>`;
    }

    const wrongActive=state.resultOverlay?.kind==='wrong';
    const individualScoring = state.mode!=='showdown';
    const readyForNext = s.resolved && s.revealed;
    const specialNum=(s.index||0)+1;
    const specialTotal=s.questions?.length||1;

    return `<div class="game-grid">
      <section class="question-panel">
        <div class="qtop">
          <div class="qcount">SPECIAL <b>${specialNum}</b> OF ${specialTotal}</div>
          <div class="qcat">${esc(s.title||q.category||'SPECIAL ROUND')}</div>
          <div class="qpts">1 POINT</div>
        </div>

        <div class="qcard">
          <div class="special-visual-inline">${visualAssetHtml(q,'special')}</div>
          <div class="qtext">${esc(q.question)}</div>

          <div class="host-private">
            <div class="host-answer">
              <div class="private-label">ANSWER · HOST ONLY</div>
              <div class="private-answer">${esc(q.answer)}</div>
            </div>

            <div class="host-hints">
              <div class="host-hint ${s.hintsUsed?.includes(1)?'sent':''}">
                <div class="private-label">HINT 1 · ${s.hintsUsed?.includes(1)?'ON TV':'HOST ONLY'}</div>
                <div>${esc(q.hint1)}</div>
              </div>
              <div class="host-hint ${s.hintsUsed?.includes(2)?'sent':''}">
                <div class="private-label">HINT 2 · ${s.hintsUsed?.includes(2)?'ON TV':'HOST ONLY'}</div>
                <div>${esc(q.hint2)}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="primary-controls">
          <button class="secondary" id="visualHint1" ${s.hintsUsed?.includes(1)?'disabled':''}>${s.hintsUsed?.includes(1)?'✓ HINT 1 ON TV':'💡 SHOW HINT 1 ON TV'}</button>
          <button class="secondary" id="visualHint2" ${s.hintsUsed?.includes(2)?'disabled':''}>${s.hintsUsed?.includes(2)?'✓ HINT 2 ON TV':'💡 SHOW HINT 2 ON TV'}</button>
          <button class="green-btn" disabled>${s.revealed?'✓ ANSWER IS ON TV':'ANSWER REVEALS WITH SCORE / PASS'}</button>
        </div>

        <div class="sub-controls">
          <button class="secondary" id="undoBtn" ${history.length?'':'disabled'}>↶ UNDO</button>
          <button class="secondary" id="showScore">${state.tvOverride==='scoreboard'?'← RETURN TO QUESTION':'▤ SHOW SCORE'}</button>
          <button class="secondary" id="pauseTv">${state.tvOverride==='pause'?'▶ RESUME TV':'Ⅱ PAUSE TV'}</button>
          <button class="secondary" id="exitSpecial">← RETURN TO MAIN GAME</button>
          <button class="secondary" disabled>${esc(s.title)}</button>
        </div>
      </section>

      ${individualScoring ? `
        <aside class="score-control">
          <div class="score-title">ANSWER RESULT</div>
          <div class="small-muted" style="text-align:center">
            ${s.resolved
              ? 'Special question complete.'
              : 'Keep taking guesses until somebody gets it.'}
          </div>

          <button class="wrong-btn ${wrongActive?'active':''}" id="visualWrong" ${(!s.resolved&&!s.revealed&&!wrongActive)?'':'disabled'}>
            ${wrongActive?'✕ WRONG SENT TO TV':'✕ WRONG'}
          </button>

          <div class="small-muted" style="text-align:center">AWARD 1 POINT</div>

          <div class="player-score-list">
            ${sortedPlayers().map(p=>`<button class="pscore ${!s.resolved?'enabled':''}" data-special-player="${p.id}" ${s.resolved?'disabled':''}>
              <span>${esc(p.name)}</span><strong>${p.score}</strong>
            </button>`).join('')}
          </div>

          <button class="secondary" id="visualPass" ${s.resolved?'disabled':''}>PASS · NOBODY KNOWS</button>

          <div class="resolution ${s.resolved?'done':''}">${esc(s.resolution||'WAITING FOR AN ANSWER')}</div>

          <button class="primary next-button" id="nextVisualSpecial" ${readyForNext?'':'disabled'}>
            ${specialNum>=specialTotal?'FINISH SPECIAL ROUND →':'NEXT SPECIAL QUESTION →'}
          </button>

          <div class="gate">
            ${readyForNext
              ? (specialNum>=specialTotal?'Finish this special round.':'Continue to the next special question.')
              : 'Wrong guesses do not end the question.'}
          </div>
        </aside>
      ` : `
        <aside class="score-control">
          <div class="score-title">TEAM SCORE</div>
          <div class="team-score-card"><span class="tname">NEXT GEN</span><span class="tscore">${state.teams.nextgen.score}</span></div>
          <div class="team-score-card old"><span class="tname">OLD SCHOOL</span><span class="tscore">${state.teams.oldschool.score}</span></div>

          ${wrongActive?`<div class="host-wrong-confirm">✕ WRONG SENT TO TV</div>`:''}

          <button class="wrong-btn ${wrongActive?'active':''}" id="visualWrongTeam" ${(!s.resolved&&!s.revealed&&!wrongActive)?'':'disabled'}>
            ${wrongActive?'✕ WRONG SENT TO TV':'✕ WRONG · OTHER TEAM CAN ANSWER'}
          </button>

          <button class="teal-btn" data-visual-team="nextgen" ${s.resolved?'disabled':''}>NEXT GEN +1</button>
          <button class="primary" data-visual-team="oldschool" ${s.resolved?'disabled':''}>OLD SCHOOL +1</button>
          <button class="secondary" id="visualPassTeam" ${s.resolved?'disabled':''}>PASS · NO POINTS</button>

          <div class="resolution ${s.resolved?'done':''}">${esc(s.resolution||'WAITING FOR AN ANSWER')}</div>

          <button class="primary next-button" id="nextVisualSpecial" ${readyForNext?'':'disabled'}>${specialNum>=specialTotal?'FINISH SPECIAL ROUND →':'NEXT SPECIAL QUESTION →'}</button>
        </aside>
      `}
    </div>`;
  }

  function finalHostHtml(){
    const standings=Object.values(state.teams).sort((a,b)=>b.score-a.score);
    const top=standings[0];const tied=standings.length>1&&top?.score===standings[1]?.score;
    const winner=state.mode==='showdown'?(tied?'TIE GAME':(top?.name||'FAMILY')+' WINS!'):(sortedPlayers()[0]?.name||'WINNER');
    return `<div class="setup-wrap"><section class="instructions-host"><h1>GAME COMPLETE</h1>
      <div style="text-align:center;font-size:48px;color:var(--orange);font-weight:1000">${esc(winner)}</div>
      <div class="center-actions"><button class="primary" id="newGame">NEW GAME</button><button class="secondary" id="previewFinal">TV PREVIEW</button></div>
    </section></div>`;
  }
  // Host-only safety net for score corrections. Never change the current question,
  // answer timer, attempt list, or family assignments.
  function openScoreAdjustment(){
    if(state.phase!=='question' || !['trivia','showdown'].includes(state.mode))return;
    document.getElementById('scoreAdjustOverlay')?.remove();
    const isFamily=state.mode==='showdown';
    const candidates=isFamily
      ? Object.entries(state.teams).map(([id,t])=>({id,name:t.name,score:t.score}))
      : state.players.map(p=>({id:p.id,name:p.name,score:p.score}));
    if(!candidates.length)return;
    const dialog=document.createElement('div');
    dialog.id='scoreAdjustOverlay';dialog.className='overlay';
    dialog.innerHTML=`<div class="modal score-adjust-modal" role="dialog" aria-modal="true" aria-labelledby="scoreAdjustHeading">
      <h2 id="scoreAdjustHeading">ADJUST ${isFamily?'FAMILY':'PLAYER'} SCORES</h2>
      <p class="small-muted">Host backup. Select ${isFamily?'a family':'a player'}, then add, deduct, or set the exact score. Changes sync to the TV.</p>
      <label for="scoreAdjustTarget">${isFamily?'FAMILY':'PLAYER'}</label>
      <select id="scoreAdjustTarget" class="score-adjust-target">${candidates.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
      <div class="score-adjust-current">CURRENT SCORE: <strong id="scoreAdjustCurrent"></strong></div>
      <div class="score-adjust-controls"><button class="wrong-btn" type="button" data-score-delta="-1">− 1 POINT</button><button class="teal-btn" type="button" data-score-delta="1">+ 1 POINT</button></div>
      <div class="score-adjust-set"><label for="scoreAdjustValue">OR ENTER EXACT SCORE</label><input id="scoreAdjustValue" type="number" min="-9999" max="9999" step="1" inputmode="numeric"><button class="secondary" type="button" id="scoreAdjustSet">SET SCORE</button></div>
      <div class="small-muted" id="scoreAdjustError" role="status"></div>
      <div class="modal-actions" style="margin-top:15px"><button class="secondary" type="button" id="scoreAdjustClose">CLOSE</button></div>
    </div>`;
    document.body.appendChild(dialog);
    const target=dialog.querySelector('#scoreAdjustTarget');
    const current=dialog.querySelector('#scoreAdjustCurrent');
    const input=dialog.querySelector('#scoreAdjustValue');
    const error=dialog.querySelector('#scoreAdjustError');
    function getTarget(){
      return isFamily?state.teams[target.value]:state.players.find(p=>p.id===target.value);
    }
    function updateCurrent(){const t=getTarget();current.textContent=t?String(t.score):'—';input.value=t?String(t.score):'';}
    async function applyScore(value){
      const t=getTarget();
      if(!t){error.textContent='That player or family is no longer in this game.';return;}
      if(!Number.isSafeInteger(value)||value < -9999 || value > 9999){error.textContent='Enter a whole number between −9999 and 9999.';return;}
      const before=Number(t.score)||0;
      if(value===before)return;
      snapshotForUndo();
      t.score=value;
      state.scoreAdjustments ||= [];
      state.scoreAdjustments.push({atMs:Date.now(),mode:state.mode,targetId:target.value,targetName:t.name,from:before,to:value});
      if(state.scoreAdjustments.length>100)state.scoreAdjustments.shift();
      dialog.remove();
      await sync();
    }
    dialog.querySelectorAll('[data-score-delta]').forEach(b=>b.addEventListener('click',()=>{
      const t=getTarget();if(t)void applyScore(Number(t.score)+Number(b.dataset.scoreDelta));
    }));
    dialog.querySelector('#scoreAdjustSet').addEventListener('click',()=>{
      if(input.value.trim()===''){error.textContent='Enter an exact score first.';return;}
      const value=Number(input.value);
      void applyScore(value);
    });
    target.addEventListener('change',()=>{error.textContent='';updateCurrent();});
    dialog.querySelector('#scoreAdjustClose').addEventListener('click',()=>dialog.remove());
    dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.remove();});
    updateCurrent();
  }

  function bindHost(){
    document.getElementById('openLateJoinBtn')?.addEventListener('click',openLateJoin);
    document.getElementById('resumeLateJoin')?.addEventListener('click',resumeLateJoin);
    document.querySelectorAll('[data-join-assign]').forEach(b=>b.addEventListener('click',()=>{const id=b.dataset.joinAssign;const sel=document.querySelector(`[data-join-team="${CSS.escape(id)}"]`);if(!sel?.value){alert('Choose a family first.');return;}void assignLateJoinFamily(id,sel.value);}));
    document.getElementById('editFamiliesBtn')?.addEventListener('click',beginFamilyEdit);
    document.getElementById('cancelFamilyEdit')?.addEventListener('click',()=>{familyEditDraft=null;if(state.tvOverride!=='pause')resumeFamilyClock();sync();});
    document.getElementById('saveFamilyEdit')?.addEventListener('click',saveFamilyEdit);
    document.getElementById('editApplyFamilyCount')?.addEventListener('click',()=>{captureEditNames();changeEditCount(Number(document.getElementById('editFamilyCount').value));});
    document.querySelectorAll('[data-edit-assign]').forEach(el=>el.addEventListener('change',()=>{
      captureEditNames();if(!familyEditDraft)return;
      if(el.value)familyEditDraft.assignments[el.dataset.editAssign]=el.value;
      else delete familyEditDraft.assignments[el.dataset.editAssign];
      renderHost();
    }));
    document.querySelectorAll('[data-edit-family-name]').forEach(el=>el.addEventListener('change',()=>{captureEditNames();renderHost();}));
    document.getElementById('homeBtn')?.addEventListener('click',async()=>{
      if(familyEditDraft){alert('Save or cancel family edits before leaving.');return;}
      const active=['question','special','final'].includes(state.phase);
      if(active && Date.now()>homeConfirmUntil){
        homeConfirmUntil=Date.now()+4000;
        if(homeConfirmTimer)clearTimeout(homeConfirmTimer);
        const btn=document.getElementById('homeBtn');
        if(btn)btn.textContent='TAP AGAIN: END GAME';
        homeConfirmTimer=setTimeout(()=>{
          homeConfirmUntil=0;
          const current=document.getElementById('homeBtn');
          if(current)current.textContent='⌂ HOME';
          homeConfirmTimer=null;
        },4000);
        return;
      }
      homeConfirmUntil=0;
      if(homeConfirmTimer){clearTimeout(homeConfirmTimer);homeConfirmTimer=null;}
      await resetToHome();
    });
    document.getElementById('resumeSavedGame')?.addEventListener('click',()=>{
      if(!savedGameToResume)return;
      if(savedGameToResume.build!==BUILD){alert('This save is from an older build. Choose START NEW before playing Version 22.');return;}
      state=deepClone(savedGameToResume);
      state.code=GAME_CODE;
      history=[];
      startupDecision=false;
      savedGameToResume=null;
      startupError='';
      watchHostConnection();
      if(state.mode==='trivia'&&['question','countdown'].includes(state.phase))void syncLateJoinTrivia();
      if(state.phase==='countdown')scheduleOpeningQuestion();
      if(state.phase==='special' && state.special?.type==='rapid' && state.special?.running){
        restartRapidTimerAfterResume();
      }else{
        renderHost();
      }
    });
    document.getElementById('discardSavedGame')?.addEventListener('click',async()=>{
      if(!confirm('Start a new game and discard the saved game and scores?'))return;
      await resetToHome();
    });
    document.querySelectorAll('[data-roster-toggle]').forEach(b=>b.addEventListener('click',async()=>{
      const player=familyRoster.find(p=>p.id===b.dataset.rosterToggle);
      if(!player || !confirm((player.playing?'Sit out ':'Mark as playing ')+player.name+'?'))return;
      try{await cloud.changeRosterPlayer(player.id,'toggle');}
      catch(err){rosterError=err.message||String(err);renderHost();}
    }));
    document.querySelectorAll('[data-roster-remove]').forEach(b=>b.addEventListener('click',async()=>{
      const player=familyRoster.find(p=>p.id===b.dataset.rosterRemove);
      if(!player || !confirm('Remove '+player.name+' from the family roster?'))return;
      try{await cloud.changeRosterPlayer(player.id,'remove');}
      catch(err){rosterError=err.message||String(err);renderHost();}
    }));
    document.getElementById('retrySavedCheck')?.addEventListener('click',()=>{
      allowUncheckedStart=false;
      bootHost();
    });
    document.getElementById('ignoreSavedCheck')?.addEventListener('click',()=>{
      if(!confirm('Could not check for a saved staging game. Continue anyway? Starting a new game may overwrite any saved staging scores.'))return;
      allowUncheckedStart=true;
      startupError='';
      renderHost();
    });
    // Handled by one delegated click listener so Host redraws cannot drop TV PREVIEW.

    document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>setMode(b.dataset.mode)));

    document.getElementById('addPlayer')?.addEventListener('click',addPlayerFromInput);
    document.getElementById('playerInput')?.addEventListener('keydown',e=>{if(e.key==='Enter')addPlayerFromInput();});
    document.querySelectorAll('[data-remove-player]').forEach(b=>b.addEventListener('click',async()=>{state.players=state.players.filter(p=>p.id!==b.dataset.removePlayer);await sync();}));
    document.querySelectorAll('[data-add-team]').forEach(b=>b.addEventListener('click',()=>addTeamMember(b.dataset.addTeam)));
    document.querySelectorAll('[data-remove-team]').forEach(b=>b.addEventListener('click',async()=>{state.teams[b.dataset.removeTeam].members.splice(Number(b.dataset.index),1);await sync();}));
    document.getElementById('applyFamilyCount')?.addEventListener('click',()=>{commitFamilyNames();setFamilyCount(Number(document.getElementById('familyCount').value));});
    document.querySelectorAll('[data-family-assign]').forEach(el=>el.addEventListener('change',()=>{commitFamilyNames();setFamilyAssignment(el.dataset.familyAssign,el.value);}));
    document.querySelectorAll('[data-family-name]').forEach(el=>el.addEventListener('change',()=>{commitFamilyNames();applyRosterToSetup();}));
    document.getElementById('startFromSetup')?.addEventListener('click',()=>{if(state.mode==='showdown')commitFamilyNames();enterGameLobby();});
    document.getElementById('lobbyBack')?.addEventListener('click',async()=>{if(state.phase==='lobby'){state.phase='players';await sync();}});

    document.querySelectorAll('[data-timer-step]').forEach(b=>b.addEventListener('click',()=>setTimerSeconds(answerTimerSetting()+Number(b.dataset.timerStep))));
    document.querySelectorAll('[data-buzzer-read-step]').forEach(b=>{ b.addEventListener('click',()=>{ const n=Number(state.buzzerReadSeconds??5)+Number(b.dataset.buzzerReadStep); void setBuzzerReadSeconds(Math.max(1,Math.min(10,n))); }); });
    document.getElementById('hint1')?.addEventListener('click',()=>useHint(1));
    document.getElementById('hint2')?.addEventListener('click',()=>useHint(2));
    document.getElementById('reveal')?.addEventListener('click',revealAnswer);
    document.getElementById('changeQ')?.addEventListener('click',changeQuestion);
    document.getElementById('undoBtn')?.addEventListener('click',undo);
    document.getElementById('adjustScoresBtn')?.addEventListener('click',openScoreAdjustment);
    document.getElementById('cancelPhoneBuzzers')?.addEventListener('click',()=>window.IKT_HOST_BUZZER?.cancelRound());
    document.getElementById('showScore')?.addEventListener('click',()=>toggleTvOverride('scoreboard'));
    document.getElementById('pauseTv')?.addEventListener('click',()=>toggleTvOverride('pause'));
    document.getElementById('wrongGuess')?.addEventListener('click',wrongGuess);
    document.querySelectorAll('[data-award-player]').forEach(b=>b.addEventListener('click',()=>awardIndividual(b.dataset.awardPlayer)));
    document.querySelectorAll('[data-award-team]').forEach(b=>b.addEventListener('click',()=>awardTeam(b.dataset.awardTeam)));
    document.querySelectorAll('[data-claim-player]').forEach(b=>b.addEventListener('click',()=>claimTriviaPlayer(b.dataset.claimPlayer)));
    document.querySelectorAll('[data-claim-family]').forEach(b=>b.addEventListener('click',()=>claimFamily(b.dataset.claimFamily)));
    document.getElementById('wrongFamily')?.addEventListener('click',()=>wrongFamily(false));
    document.getElementById('passQ')?.addEventListener('click',passQuestion);
    document.getElementById('nextQ')?.addEventListener('click',nextQuestion);

    document.querySelectorAll('[data-bonus-value]').forEach(b=>b.addEventListener('click',()=>bonusSetValue(Number(b.dataset.bonusValue))));
    document.getElementById('bonusHint1')?.addEventListener('click',()=>bonusHint(1));
    document.getElementById('bonusHint2')?.addEventListener('click',()=>bonusHint(2));
    document.getElementById('bonusWrong')?.addEventListener('click',bonusWrong);
    document.querySelectorAll('[data-bonus-team]').forEach(b=>b.addEventListener('click',()=>bonusAward(b.dataset.bonusTeam)));
    document.getElementById('bonusPass')?.addEventListener('click',bonusPass);
    document.getElementById('bonusNext')?.addEventListener('click',bonusNext);
    document.getElementById('rapidStart')?.addEventListener('click',rapidStart);
    document.getElementById('rapidCorrect')?.addEventListener('click',rapidCorrect);
    document.getElementById('rapidPass')?.addEventListener('click',rapidPass);
    document.getElementById('rapidSwitch')?.addEventListener('click',rapidSwitchTeam);
    document.getElementById('omegaHint1')?.addEventListener('click',()=>omegaHint(1));
    document.getElementById('omegaHint2')?.addEventListener('click',()=>omegaHint(2));
    document.querySelectorAll('[data-omega-stage]').forEach(b=>b.addEventListener('click',()=>omegaStage(b.dataset.omegaStage)));
    document.querySelectorAll('[data-omega-award]').forEach(b=>b.addEventListener('click',()=>omegaAward(b.dataset.omegaAward)));
    document.getElementById('visualHint1')?.addEventListener('click',async()=>{snapshotForUndo();state.special.hintsUsed=[...(state.special.hintsUsed||[]),1].filter((x,i,a)=>a.indexOf(x)===i);await sync();});
    document.getElementById('visualHint2')?.addEventListener('click',async()=>{snapshotForUndo();state.special.hintsUsed=[...(state.special.hintsUsed||[]),2].filter((x,i,a)=>a.indexOf(x)===i);await sync();});
    document.getElementById('visualWrong')?.addEventListener('click',visualWrongIndividual);
    document.querySelectorAll('[data-special-player]').forEach(b=>b.addEventListener('click',()=>visualAwardIndividual(b.dataset.specialPlayer)));
    document.getElementById('visualPass')?.addEventListener('click',visualPassIndividual);

    document.getElementById('visualWrongTeam')?.addEventListener('click',visualWrongTeam);
    document.querySelectorAll('[data-visual-team]').forEach(b=>b.addEventListener('click',()=>visualAwardTeam(b.dataset.visualTeam)));
    document.getElementById('visualPassTeam')?.addEventListener('click',visualPassTeam);
    document.getElementById('nextVisualSpecial')?.addEventListener('click',nextVisualSpecialQuestion);
    document.getElementById('restartSpecialRound')?.addEventListener('click',()=>startSpecial(state.special.kind));
    document.getElementById('exitSpecial')?.addEventListener('click',exitSpecial);

    document.getElementById('newGame')?.addEventListener('click',resetToHome);
    document.getElementById('previewFinal')?.addEventListener('click',openTVPreview);
    document.getElementById('omegaFromFinal')?.addEventListener('click',()=>startSpecial('omega'));
  }

  async function addPlayerFromInput(){
    const input=document.getElementById('playerInput');
    const name=input?.value.trim();
    if(!name||state.players.length>=10)return;
    state.players.push({id:uid(),name,score:0});
    await sync();
  }
  async function addTeamMember(team){
    const input=document.getElementById(team+'Input');
    const name=input?.value.trim();if(!name)return;
    state.teams[team].members.push(name);await sync();
  }

  function watchHostConnection(){
    if(!cloud.enabled || !state.code) return;
    if(connectWatcher) connectWatcher();
    connectWatcher = cloud.subscribeConnection(state.code,(seen)=>{
      if(seen && seen!==state.displayLastSeenMs){
        state.displayLastSeenMs=seen;
        renderHost();
      }
    });
  }

  /* ---------------- TV PREVIEW ---------------- */
  function openTVPreview(){
    const existing=document.getElementById('tvPreviewOverlay');
    if(existing){tvPreviewOpen=true;renderTVPreview();return;}
    tvPreviewOpen=true;
    const o=document.createElement('div');o.id='tvPreviewOverlay';o.className='overlay';
    o.innerHTML=`<div class="tv-preview-shell"><div class="tv-preview-bar"><span>BUILT-IN TV PREVIEW · ${state.code||'NO SESSION'}</span><div><button class="secondary" id="clearTvOverride" ${state.tvOverride?'':'disabled'}>RETURN TO GAME</button> <button class="secondary" id="closeTvPreview">CLOSE</button></div></div><div class="tv-preview-body" id="tvPreviewBody"></div></div>`;
    document.body.appendChild(o);
    document.getElementById('closeTvPreview').onclick=()=>{tvPreviewOpen=false;o.remove();};
    document.getElementById('clearTvOverride').onclick=clearOverride;
    renderTVPreview();
  }
  function renderTVPreview(){
    const box=document.getElementById('tvPreviewBody');if(!box)return;
    try {
      box.innerHTML=tvHtml(state,true);
    } catch (err) {
      console.error('TV Preview rendering failed:', err);
      box.innerHTML='<div style="padding:32px;text-align:center;color:#f1deae"><h2>TV PREVIEW UNAVAILABLE</h2><p>Check the browser console for the error. The live game has not been changed.</p></div>';
    }
    const returnBtn=document.getElementById('clearTvOverride');
    if(returnBtn) returnBtn.disabled=!state.tvOverride;
  }

  /* ---------------- TV ROUTE ---------------- */
  let tvState=null;
  function renderTVRoute(){
    if(!cloud.enabled){
      app.innerHTML=`<div class="tv-error"><div class="tv-error-card"><img src="assets/compact_logo.png" class="logo" style="margin:0 auto"><h1>TV DISPLAY</h1><p>Firebase is not configured in this build yet.</p><p>Use the Host's <b>TV PREVIEW</b> button for immediate testing, or fill <code>firebase-config.js</code> to enable separate-device TV syncing.</p></div></div>`;
      return;
    }

    console.log(`[IKT] TV subscribing to iktGameStates/${REQUESTED_CODE}`);
    cloud.subscribeGame(REQUESTED_CODE,(gameState)=>{
      console.log(`[IKT] TV snapshot received. phase="${gameState.phase}" updatedAtMs=${gameState.updatedAtMs}`);
      tvState=gameState;
      tvState.tvReceivedAtMs=Date.now();
      observeWrongFlash(tvState);
      observeTurnNotice(tvState);
      app.innerHTML=tvHtml(tvState,false);
    });
    const beat=()=>cloud.displayHeartbeat(REQUESTED_CODE).catch(console.error);
    beat(); setInterval(beat,10000);
    app.innerHTML=`<div class="tv-takeover"><div class="takeover-card"><img src="assets/compact_logo.png" class="logo" style="margin:0 auto"><div class="takeover-title">JOINING GAME…</div><div class="takeover-note">${REQUESTED_CODE} · BUILD ${BUILD}</div></div></div>`;
  }

  function tvReactionOverlay(s,anchored=false){
    if(!s?.resultOverlay)return '';
    return `<div class="result-overlay${anchored?' answer-reaction-overlay':''}">
      <div class="result-card ${esc(s.resultOverlay.kind||'correct')}">
        <div class="big">${esc(s.resultOverlay.big)}</div>
        <div class="sub">${esc(s.resultOverlay.sub)}</div>
      </div>
    </div>`;
  }

  function tvHtml(s,embedded){
    if(!s || !s.phase) return '';

    let content='';
    if(s.tvOverride==='join') content=joinTVHtml(s);
    else if(s.tvOverride==='pause') content=pauseTVHtml();
    else if(s.tvOverride==='scoreboard') content=fullScoreTVHtml(s);
    else if(s.phase==='connect') content=connectedTVHtml(s);
    else if(s.phase==='instructions') content=instructionsTVHtml(s);
    else if(s.phase==='countdown') content=`<div class="tv-opening"><img src="assets/compact_logo.png" alt="I KNOW THAT!"><div>GAME STARTS IN</div><strong data-opening-countdown>${Math.max(0,Math.ceil((Number(s.gameStartAtMs||0)-Date.now())/1000))}</strong></div>`;
    else if(s.phase==='question') content=questionTVHtml(s);
    else if(s.phase==='special') content=specialTVHtml(s);
    else if(s.phase==='final') content=finalTVHtml(s);
    else content=connectedTVHtml(s);

    const regularScore=s.phase==='question'&&!s.tvOverride&&s.revealed&&['score','neutral'].includes(s.resultOverlay?.kind);
    return `<div class="tv-root">${content}${regularScore?'':tvReactionOverlay(s)}<div class="tv-build-badge">${PRACTICE?'PRACTICE — NO ARCHIVE · ':ENV==='staging'?'STAGING · ':'LIVE · '}BUILD ${BUILD} · ${esc(String(s.phase||'').toUpperCase())}</div></div>`;
  }

  
  function headerTV(){
    return `<header class="tv-header tv-game-header">
      <div class="tv-home-nav left static"><span class="icon">⌂</span><span>HOME</span></div>
      <div class="tv-header-center">
        <div class="stripes"><span class="s1"></span><span class="s2"></span><span class="s3"></span></div>
        <div class="logo-wrap"><img src="assets/compact_logo.png" class="logo" alt=""></div>
      </div>
      <div class="tv-header-spacer"></div>
    </header>`;
  }
  function connectedTVHtml(s){
    return `<div class="tv-opening tv-preparing"><img src="assets/compact_logo.png" alt="I KNOW THAT!"><div>GAME GETTING READY TO START</div><p>Players are joining. The Host will begin the game.</p></div>`;
  }
  function instructionsTVHtml(s){
    const rules = s.mode==='showdown' ? [
      ['FAMILIES FACE OFF.','Discuss with your team before your final answer.'],
      ['THE POINTS GO UP.','Each correct answer earns one point; wrong answers cost one.'],
      ['A MISS CAN BECOME A STEAL.','The other team may get one shot at the points.'],
      ['EXPECT A FEW SURPRISES.','Use hints and try your best. Special rounds are not active tonight.']
    ] : rulesForMode();
    return `<div class="instructions-tv">${headerTV()}<section class="instructions-body"><h1>${esc(MODES[s.mode].label)} · HOW TO PLAY</h1><div class="rule-grid">${rules.map((r,i)=>`<div class="rule"><div class="rule-num">${i+1}</div><div><b>${r[0]}</b><span>${r[1]}</span></div></div>`).join('')}</div><div class="readyline">${s.mode==='showdown'?'GENERATIONS COLLIDE. BRAGGING BEGINS.':'READY? EVERY PLAYER FOR THEMSELVES.'}</div></section></div>`;
  }

  
  function tvScorePanel(s){
    if(s.mode==='showdown'){
      const ranked=Object.values(s.teams||{}).sort((a,b)=>b.score-a.score);
      return `<aside class="tv-score-panel showdown"><div class="tv-score-title">FAMILY SCORE</div>
        ${ranked.map((t,i)=>`<div class="tv-team-card"><div class="tv-team-rank ${i%2?'orange':'teal'}">${i+1}</div><div class="tv-team-copy"><div class="name">${esc(t.name)}</div><div class="score">${t.score}</div></div></div>`).join('')}
      </aside>`;
    }
    const ranked=[...s.players].sort((a,b)=>b.score-a.score || a.name.localeCompare(b.name));
    return `<aside class="tv-score-panel">
      <div class="tv-score-title">CURRENT SCORE</div>
      ${ranked.map((p,i)=>{
        const tone = i%3===0 ? 'teal' : i%3===1 ? 'orange' : 'cream';
        return `<div class="tv-player-row">
          <span class="tv-rank-badge ${tone}">${i+1}</span>
          <span class="tv-player-name">${esc(p.name)}</span>
          <strong>${p.score}</strong>
        </div>`;
      }).join('')}
    </aside>`;
  }

  function tvBuzzOrderPanel(s){
    const ordered=s.buzzOrder||[];
    const active=s.mode==='showdown'?s.activeTeam:s.activePlayer;
    return `<aside class="tv-score-panel tv-buzz-panel"><div class="tv-score-title">BUZZ ORDER</div>
      <div class="tv-buzz-description">${ordered.length?'FIRST BUZZ WINS THE TURN':'WAITING FOR BUZZERS'}</div>
      <div class="tv-buzz-players">${ordered.map((v,i)=>{
        const familyId=s.teamAssignments?.[v.playerId];
        const id=s.mode==='showdown'?familyId:v.playerId;
        const attempted=s.mode==='showdown'?s.attemptedTeams?.includes(id):s.attemptedPlayers?.includes(id);
        const selected=!!active && active===id && (!s.buzzerWinnerId||s.buzzerWinnerId===v.playerId);
        // In Family Showdown, one person claims the turn for their family.
        const isActive=!!active && active===id && (s.mode==='trivia'||s.buzzerWinnerId===v.playerId);
        const name=v.playerName||(s.players||[]).find(p=>p.id===v.playerId)?.name||'PLAYER';
        const familyName=s.mode==='showdown' ? s.teams?.[familyId]?.name||'UNASSIGNED' : '';
        return `<div class="tv-buzz-person ${attempted?'buzz-wrong':isActive?'buzz-active':''}"><span class="tv-buzz-position">${i+1}</span><div class="tv-buzz-person-name"><strong>${esc(name)}</strong>${familyName?`<small>${esc(familyName)}</small>`:''}</div>${attempted?'<strong class="tv-buzz-minus">−1</strong>':''}<span class="tv-buzz-result">${attempted?'✕ WRONG':isActive?'ANSWERING': 'WAITING'}</span></div>`;
      }).join('')||'<div class="tv-buzz-placeholder">Players are reading the question. Buzzers open automatically.</div>'}</div>
    </aside>`;
  }

  function questionTVHtml(s){
    const q=s.currentQuestion;
    const stage=questionDisplayStage(s);
    const wrong=stage==='wrong'?visibleWrongFlash(s):null;
    const winnerName=s.buzzerWinnerId ? ((s.players||[]).find(p=>p.id===s.buzzerWinnerId)?.name||(s.buzzOrder||[]).find(p=>p.playerId===s.buzzerWinnerId)?.playerName) : '';
    const familyName=s.activeTeam?s.teams?.[s.activeTeam]?.name:'';
    const anyAnswering=!!(s.mode==='showdown'?s.activeTeam:s.activePlayer);
    // Family Showdown is a team competition: announce only the family on TV.
    // Individual buzzer identity remains available in Host buzz order.
    const who=s.mode==='showdown'
      ? esc(familyName||'FAMILY')
      : esc((s.players||[]).find(p=>p.id===s.activePlayer)?.name||winnerName||'PLAYER');
    const hasEarlierTurn = s.mode==='showdown'
      ? (s.attemptedTeams||[]).length>0
      : (s.attemptedPlayers||[]).length>0;
    const turn=stage==='timer'&&anyAnswering?`<div class="family-clock tv-family-clock tv-answer-clock"><span>${s.mode==='showdown'?'FAMILY DISCUSSION':'ANSWER TIME'}</span><strong ${s.mode==='showdown'?'data-family-countdown':'data-trivia-countdown'}>${s.mode==='showdown'?familySeconds(s):triviaSeconds(s)}s</strong></div>`:'';
    const questionOverlay=wrong
      ? `<div class="question-reaction-slot" style="position:absolute;inset:0;display:grid;place-items:center;z-index:8;pointer-events:none;"><div class="question-wrong-card" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);min-width:0;max-width:95%;white-space:normal;overflow-wrap:anywhere;" role="status"><span aria-hidden="true" class="wrong-flat-cross" style="display:block;width:clamp(92px,14vw,210px);aspect-ratio:1;background:#ff554e;clip-path:polygon(12% 0,50% 38%,88% 0,100% 12%,62% 50%,100% 88%,88% 100%,50% 62%,12% 100%,0 88%,38% 50%,0 12%);margin:8px 0 14px;text-shadow:none;box-shadow:none;filter:none;"></span><span>${esc(wrong.label)}</span></div></div>`
      : stage==='notice'&&anyAnswering?`<div class="question-reaction-slot" style="position:absolute;inset:0;display:grid;place-items:center;z-index:8;pointer-events:none;"><div class="question-next-card" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);min-width:0;max-width:95%;white-space:normal;overflow-wrap:anywhere;" role="status">${who} ${hasEarlierTurn?"— YOU'RE NEXT":'BUZZED FIRST'}</div></div>`:(s.revealed&&['score','neutral'].includes(s.resultOverlay?.kind)?`<div class="question-reaction-slot score-reaction-slot" style="position:absolute;inset:0;display:grid;place-items:center;z-index:9;pointer-events:none;"><div class="answer-award-card ${esc(s.resultOverlay.kind)}" style="position:absolute;left:50%;bottom:0;transform:translateX(-50%);min-width:0;max-width:95%;white-space:normal;overflow-wrap:anywhere;${s.resultOverlay.kind==='neutral'?'border-color:#e0ca8c;background:#251f14;':''}" role="status"><div class="big">${esc(s.resultOverlay.big)}</div><div class="sub" style="${s.resultOverlay.kind==='neutral'?'color:#dbcda8;':''}">${esc(s.resultOverlay.sub)}</div></div></div>`:'');
    return `<div class="tv-pad tv-question-layout" data-tv-question-stage="${stage}">${headerTV()}<main class="tv-main-grid"><section class="tv-card"><div class="tv-qtop"><div class="tv-qcat">${esc(q?.category||'')}</div><div class="tv-points">1 POINT</div></div><div class="tv-qbody">${turn}<div class="tv-question" style="position:relative;">${esc(q?.question||'')}${questionOverlay}</div>
      ${s.hintsUsed.includes(1)?`<div class="tv-hint"><div class="label">HINT 1</div><div class="copy">${esc(q.hint1)}</div></div>`:''}
      ${s.hintsUsed.includes(2)?`<div class="tv-hint"><div class="label">HINT 2</div><div class="copy">${esc(q.hint2||'')}</div></div>`:''}
      ${s.revealed?`<div class="tv-answer" style="position:relative;overflow:visible;"><div class="label">THE ANSWER IS</div><div class="copy">${esc(q.answer)}</div></div>`:''}
    </div></section>${s.revealed?tvScorePanel(s):tvBuzzOrderPanel(s)}</main></div>`;
  }

  function fullScoreTVHtml(s){
    if(s.mode==='showdown'){
      const teams=Object.values(s.teams||{}).sort((a,b)=>b.score-a.score);
      return `<div class="tv-takeover"><div class="stripes"><span class="s1"></span><span class="s2"></span><span class="s3"></span></div><div class="takeover-card"><div class="takeover-title">CURRENT SCORE</div><div class="final-scores">${teams.map(t=>`<div class="final-team"><b>${esc(t.name)}</b><strong>${t.score}</strong></div>`).join('')}</div></div></div>`;
    }
    const p=[...s.players].sort((a,b)=>b.score-a.score);
    return `<div class="scoreboard-full">${headerTV()}<div><div class="scoreboard-title">CURRENT STANDINGS</div><div class="standings">${p.map((x,i)=>`<div class="standing-row"><span class="standing-rank">${i+1}</span><span>${esc(x.name)}</span><span class="standing-score">${x.score}</span></div>`).join('')}</div></div></div>`;
  }

  function joinTVHtml(s){
    return `<div class="tv-late-join"><img class="tv-late-join-logo" src="assets/compact_logo.png" alt="I KNOW THAT!"><h1>NEW PLAYER JOINING!</h1>${!PRACTICE&&ENV==='staging'?'<img class="tv-late-join-qr" src="assets/scan-to-join-staging.png" alt="Scan to join the game"><h2>SCAN TO JOIN</h2>':'<h2>JOIN ON YOUR PHONE</h2><p>'+esc(routeUrl('player.html'))+'</p>'}<p>Game paused · Scores and progress are saved</p></div>`;
  }
  function pauseTVHtml(){
    return `<div class="tv-takeover"><div class="stripes"><span class="s1"></span><span class="s2"></span><span class="s3"></span></div><div class="takeover-card"><img src="assets/compact_logo.png" class="logo"><div class="takeover-title">GAME PAUSED</div><div class="takeover-sub">DON'T GO ANYWHERE.</div></div></div>`;
  }

  function rapidTVScorePanel(s,sp){
    return `<aside class="tv-score-panel rapid-tv-score">
      <div class="tv-score-title">TIME & SCORE</div>
      <div class="rapid-tv-timer">${rapidRemaining(sp)}</div>

      <div class="tv-team-card compact ${sp.team==='nextgen'?'active-team':''}">
        <div class="name">NEXT GEN</div>
        <div class="score">${s.teams.nextgen.score}</div>
      </div>

      <div class="tv-team-card old compact ${sp.team==='oldschool'?'active-team':''}">
        <div class="name">OLD SCHOOL</div>
        <div class="score">${s.teams.oldschool.score}</div>
      </div>
    </aside>`;
  }

  function specialTVHtml(s){
    const sp=s.special;if(!sp)return questionTVHtml(s);
    if(sp.type==='bonus'){
      const q=sp.question;
      return `<div class="tv-pad">
        ${headerTV()}
        <main class="tv-main-grid">
          <section class="tv-card">
            <div class="tv-qtop">
              <div class="tv-qcount">SPECIAL</div>
              <div class="tv-qcat">★+ BONUS VAULT</div>
              <div class="tv-points">+${sp.value} POINT${sp.value===1?'':'S'}</div>
            </div>
            <div class="tv-qbody">
              <div class="tv-question">${esc(q.question)}</div>
              ${sp.hintsUsed?.includes(1)?`<div class="tv-hint"><div class="label">HINT 1</div><div class="copy">${esc(q.hint1)}</div></div>`:''}
              ${sp.hintsUsed?.includes(2)?`<div class="tv-hint"><div class="label">HINT 2</div><div class="copy">${esc(q.hint2)}</div></div>`:''}
              ${sp.revealed?`<div class="tv-answer"><div class="label">THE ANSWER IS</div><div class="copy">${esc(q.answer)}</div></div>`:''}
            </div>
          </section>
          ${tvScorePanel(s)}
        </main>
        <footer class="tv-progress">
          <div class="progress-label">BONUS VAULT</div>
          <div class="bonus-footer-note">MAIN SHOWDOWN QUESTION COUNT DOES NOT ADVANCE</div>
        </footer>
      </div>`;
    }

    if(sp.type==='rapid'){
      if(sp.stage==='intro'){
        return `<div class="tv-pad">
          ${headerTV()}
          <main class="tv-main-grid">
            <section class="tv-card">
              <div class="tv-qtop">
                <div class="tv-qcount">SPECIAL</div>
                <div class="tv-qcat">⚡ RAPID FIRE</div>
                <div class="tv-points">1 POINT EACH</div>
              </div>
              <div class="tv-qbody">
                <div class="rapid-tv-intro">60 SECONDS</div>
                <div class="tv-question">${s.teams[sp.team].name} · GET READY!</div>
              </div>
            </section>
            ${rapidTVScorePanel(s,sp)}
          </main>
          <footer class="tv-progress">
            <div class="progress-label">RAPID FIRE</div>
            <div class="bonus-footer-note">NAME THE BRAND · KEEP GOING!</div>
          </footer>
        </div>`;
      }

      if(sp.stage==='finish'){
        return `<div class="tv-pad">
          ${headerTV()}
          <main class="tv-main-grid">
            <section class="tv-card">
              <div class="tv-qtop">
                <div class="tv-qcount">ROUND COMPLETE</div>
                <div class="tv-qcat">⚡ RAPID FIRE</div>
                <div class="tv-points">${sp.correct} POINT${sp.correct===1?'':'S'}</div>
              </div>
              <div class="tv-qbody">
                <div class="rapid-tv-intro">${s.teams[sp.team].name}</div>
                <div class="tv-question">${sp.correct} POINT${sp.correct===1?'':'S'} EARNED</div>
              </div>
            </section>
            ${rapidTVScorePanel(s,sp)}
          </main>
          <footer class="tv-progress">
            <div class="progress-label">RAPID FIRE</div>
            <div class="bonus-footer-note">ROUND COMPLETE</div>
          </footer>
        </div>`;
      }

      const item=sp.items[Math.min(sp.index,sp.items.length-1)];
      return `<div class="tv-pad">
        ${headerTV()}
        <main class="tv-main-grid">
          <section class="tv-card">
            <div class="tv-qtop">
              <div class="tv-qcount">LOGO ${Math.min(sp.index+1,sp.items.length)} OF ${sp.items.length}</div>
              <div class="tv-qcat">⚡ RAPID FIRE · ${s.teams[sp.team].name}</div>
              <div class="tv-points">1 POINT EACH</div>
            </div>
            <div class="tv-qbody">
              <div class="rapid-logo-card">${visualAssetHtml(item,'rapid-tv')}</div>
            </div>
          </section>
          ${rapidTVScorePanel(s,sp)}
        </main>
        <footer class="tv-progress">
          <div class="progress-label">RAPID FIRE</div>
          <div class="bonus-footer-note">${sp.correct} POINT${sp.correct===1?'':'S'} · ${sp.passed.length} PASSED · ${Math.max(0,sp.items.length-sp.index)} LEFT</div>
        </footer>
      </div>`;
    }

    if(sp.type==='omega'){
      const q=sp.question;
      return `<div class="tv-pad">
        ${headerTV()}
        <main class="tv-main-grid">
          <section class="tv-card">
            <div class="tv-qtop">
              <div class="tv-qcount">FINAL SPECIAL</div>
              <div class="tv-qcat">Ω OMEGA</div>
              <div class="tv-points">FINAL CHALLENGE</div>
            </div>
            <div class="tv-qbody">
              ${sp.stage==='intro'
                ? `<div class="tv-question">BOTH TEAMS ANSWER PRIVATELY.<br>NO SPEED ADVANTAGE.</div>`
                : `<div class="tv-question">${esc(q.question)}</div>`}

              ${sp.hintsUsed?.includes(1)?`<div class="tv-hint"><div class="label">HINT 1</div><div class="copy">${esc(q.hint1)}</div></div>`:''}
              ${sp.hintsUsed?.includes(2)?`<div class="tv-hint"><div class="label">HINT 2</div><div class="copy">${esc(q.hint2)}</div></div>`:''}
              ${sp.stage==='locked'?`<div class="turn-banner">ANSWERS LOCKED</div>`:''}
              ${sp.revealed||sp.stage==='winner'?`<div class="tv-answer"><div class="label">THE ANSWER IS</div><div class="copy">${esc(q.answer)}</div></div>`:''}
              ${sp.stage==='winner'?`<div class="turn-banner">${esc(s.teams[sp.winner].name)} +1</div>`:''}
            </div>
          </section>
          ${tvScorePanel(s)}
        </main>
        <footer class="tv-progress">
          <div class="progress-label">Ω OMEGA</div>
          <div class="bonus-footer-note">BOTH TEAMS · PRIVATE ANSWERS</div>
        </footer>
      </div>`;
    }

    const q=sp.question;
    if(sp.stage==='complete'){
      return `<div class="tv-takeover">
        <div class="stripes"><span class="s1"></span><span class="s2"></span><span class="s3"></span></div>
        <div class="takeover-card">
          <img src="assets/compact_logo.png" class="logo">
          <div class="takeover-sub">${esc(sp.title)}</div>
          <div class="takeover-title">ROUND COMPLETE</div>
          <div class="takeover-note">BACK TO THE MAIN GAME WHEN THE HOST IS READY.</div>
        </div>
      </div>`;
    }

    const specialNum=(sp.index||0)+1;
    const specialTotal=sp.questions?.length||1;

    return `<div class="tv-pad">
      ${headerTV()}

      <main class="tv-main-grid">
        <section class="tv-card">
          <div class="tv-qtop">
            <div class="tv-qcount">SPECIAL ${specialNum} OF ${specialTotal}</div>
            <div class="tv-qcat">${esc(sp.title||q.category||'SPECIAL ROUND')}</div>
            <div class="tv-points">1 POINT</div>
          </div>

          <div class="tv-qbody">
            <div class="tv-special-visual">${visualAssetHtml(q,'special-tv')}</div>
            <div class="tv-question">${esc(q.question)}</div>

            ${sp.hintsUsed?.includes(1)?`<div class="tv-hint"><div class="label">HINT 1</div><div class="copy">${esc(q.hint1)}</div></div>`:''}
            ${sp.hintsUsed?.includes(2)?`<div class="tv-hint"><div class="label">HINT 2</div><div class="copy">${esc(q.hint2)}</div></div>`:''}
            ${sp.revealed?`<div class="tv-answer"><div class="label">THE ANSWER IS</div><div class="copy">${esc(q.answer)}</div></div>`:''}
          </div>
        </section>

        ${tvScorePanel(s)}
      </main>

      <footer class="tv-progress">
        <div class="progress-label">${esc(sp.title||'SPECIAL')}</div>
        <div class="progress-dots">
          ${Array.from({length:specialTotal},(_,i)=>`<span class="pdot ${i<sp.index?'done':i===sp.index?'current':''}">${i+1}</span>`).join('')}
        </div>
      </footer>
    </div>`;
  }

  function finalTVHtml(s){
    if(s.mode==='showdown'){
      const teams=Object.values(s.teams||{}).sort((a,b)=>b.score-a.score);
      const tied=teams.length>1&&teams[0].score===teams[1].score;
      const winner=tied?'TIE GAME':`${teams[0]?.name||'FAMILY'} WINS!`;
      return `<div class="tv-takeover"><div class="stripes"><span class="s1"></span><span class="s2"></span><span class="s3"></span></div><div class="takeover-card"><img src="assets/compact_logo.png" class="logo"><div class="takeover-sub">FINAL SCORE</div><div class="final-scores">${teams.map(t=>`<div class="final-team"><b>${esc(t.name)}</b><strong>${t.score}</strong></div>`).join('')}</div><div class="takeover-title" style="margin-top:18px;font-size:55px">${esc(winner)}</div><div class="takeover-note">GREAT GAME, FAMILY!</div></div></div>`;
    }
    const p=[...s.players].sort((a,b)=>b.score-a.score);
    const w=p[0]||{name:'WINNER',score:0};
    return `<div class="tv-takeover"><div class="stripes"><span class="s1"></span><span class="s2"></span><span class="s3"></span></div><div class="takeover-card"><img src="assets/compact_logo.png" class="logo"><div class="takeover-sub">AND THE WINNER IS…</div><div class="takeover-title">${esc(w.name)}</div><div class="takeover-sub">${w.score} POINT${w.score===1?'':'S'}</div><div class="takeover-note">${p.slice(1,3).map((x,i)=>`${i+2}. ${esc(x.name)} · ${x.score}`).join(' &nbsp; | &nbsp; ')}</div></div></div>`;
  }

  /* PLAYER REGISTRATION: permanent URL, browser-remembered identity. */
  function playerStorageId(){
    try{
      let id=localStorage.getItem(('ikt-family-player-id-'+(ENV==='staging'&&!PRACTICE?'setup-test':storageSuffix)));
      if(!id){id=uid()+'_'+uid();localStorage.setItem(('ikt-family-player-id-'+(ENV==='staging'&&!PRACTICE?'setup-test':storageSuffix)),id);}
      return id;
    }catch(e){ return null; }
  }
  let currentPlayerId=VIEW==='player'?playerStorageId():null;
  let myRosterEntry=null;
  let playerMessage='';
  let playerDraftName='';
  let playerDraftTeam='nextgen';
  let playerDirty=false;
  let playerInitialized=false;
  let takeoverName='';
  let playerBusy=false;
  function loadPlayerDraft(){
    try {
      playerDraftName=localStorage.getItem(('ikt-family-player-name-'+(ENV==='staging'&&!PRACTICE?'setup-test':storageSuffix)))||'';
      playerDraftTeam=localStorage.getItem(('ikt-family-player-team-'+(ENV==='staging'&&!PRACTICE?'setup-test':storageSuffix)))||'nextgen';
    }catch(e){}
  }
  function renderPlayer(){
    if(VIEW!=='player')return;
    // Save any unsaved edits before a redraw, including when the field is focused.
    const existingName=document.getElementById('registerName');
    const existingTeam=document.getElementById('registerTeam');
    if(existingName)playerDraftName=existingName.value;
    if(existingTeam)playerDraftTeam=existingTeam.value;
    if(!playerDirty && myRosterEntry && !existingName){
      playerDraftName=myRosterEntry.name;
      playerDraftTeam=myRosterEntry.team;
    }
    const playing=myRosterEntry?.playing ?? false;
    app.innerHTML=`<div class="setup-wrap player-join-wrap"><section class="setup-card player-join-card">
      <div class="setup-head"><div><h1>I KNOW THAT!${PRACTICE?' · PRACTICE':''}</h1><p>${PRACTICE?'Practice roster; scores and questions do not affect live play.':'Join once; your name is saved on this phone.'}</p></div></div>
      <div class="setup-body">
        <div class="small-muted">YOUR NAME</div>
        <input id="registerName" maxlength="18" value="${esc(playerDraftName)}" placeholder="Enter your name" class="player-input">
        <div class="player-join-status" id="playerJoinStatus">${myRosterEntry?(playing?'✓ YOU ARE PLAYING':'YOU ARE SITTING OUT'):'NOT JOINED YET'}</div>
        ${playing?'<button type="button" id="returnToBuzzer" class="teal-btn" style="width:100%;margin-top:10px">OPEN MY BUZZER</button>':''}
        <div class="player-join-buttons"><button id="registerPlaying" class="primary">SAVE & PLAY</button><button id="registerSitting" class="secondary">SIT OUT</button></div>
        ${takeoverName?`<button id="takeoverMyName" class="teal-btn" style="margin-top:10px">THIS IS ME — TAKE OVER THIS NAME</button>`:''}
        <p class="small-muted">Sitting out saves your name for another game. A new phone can reclaim your name.</p>
        <p class="demo-note" id="playerMessage">${esc(playerMessage)}</p>
      </div></section></div>`;
    document.getElementById('registerName').addEventListener('input',e=>{
      playerDraftName=e.target.value;
      playerDirty=true;
      takeoverName='';
    });
    document.getElementById('returnToBuzzer')?.addEventListener('click',()=>window.IKT_PHONE_BUZZER?.showBuzzer());
    document.getElementById('registerPlaying').onclick=()=>submitPlayerRegistration(true,false);
    document.getElementById('registerSitting').onclick=()=>submitPlayerRegistration(false,false);
    document.getElementById('takeoverMyName')?.addEventListener('click',()=>{
      if(!confirm('Take over the name "'+takeoverName+'"? The old phone will be signed out of this name.'))return;
      submitPlayerRegistration(true,true);
    });
  }
  function setPlayerMessage(message){
    playerMessage=message;
    const el=document.getElementById('playerMessage');
    if(el)el.textContent=message;
  }
  async function submitPlayerRegistration(playing,takeover){
    if(playerBusy)return;
    const name=(document.getElementById('registerName')?.value||playerDraftName).trim().slice(0,18);
    const team=document.getElementById('registerTeam')?.value||playerDraftTeam;
    playerDraftName=name;playerDraftTeam=team;
    if(!name){setPlayerMessage('Enter your name first.');return;}
    if(!currentPlayerId){setPlayerMessage('Browser storage is required to remember your name.');return;}
    playerBusy=true;
    setPlayerMessage('Saving…');
    try{
      if(takeover){
        if(name.toLowerCase()!==takeoverName.toLowerCase())throw new Error('Name changed; press SAVE & PLAY again.');
        await cloud.takeOverPlayer(currentPlayerId,name,team,playing);
      }else{
        await cloud.registerPlayer(currentPlayerId,name,team,playing);
      }
      playerDirty=false;takeoverName='';
      try{
        localStorage.setItem(('ikt-family-player-name-'+(ENV==='staging'&&!PRACTICE?'setup-test':storageSuffix)),name);
        localStorage.setItem(('ikt-family-player-team-'+(ENV==='staging'&&!PRACTICE?'setup-test':storageSuffix)),team);
      }catch(e){}
      setPlayerMessage(playing?'You are in!':'Your name is saved. You are sitting out.');
      if(takeover)renderPlayer();
    }catch(err){
      setPlayerMessage(err.message||String(err));
      if(/already registered/i.test(err.message||'')){
        takeoverName=name;
        renderPlayer();
      }
    }finally{playerBusy=false;}
  }
  function startPlayerRoute(){
    loadPlayerDraft();
    renderPlayer();
    playerInitialized=true;
    if(!cloud.enabled){setPlayerMessage('Firebase unavailable.');return;}
    registrationUnsubscribe=cloud.subscribeRoster(members=>{
      const incoming=currentPlayerId?(members['p_'+currentPlayerId]||null):null;
      const before=JSON.stringify(myRosterEntry);
      myRosterEntry=incoming;
      window.IKT_PHONE_BUZZER?.setIdentity(currentPlayerId,incoming?.name||'',Boolean(incoming?.playing)).catch(console.warn);
      // Other people joining do not replace this player's focused name input.
      if(before===JSON.stringify(incoming))return;
      const nameEl=document.getElementById('registerName');
      const teamEl=document.getElementById('registerTeam');
      if(nameEl)playerDraftName=nameEl.value;
      if(teamEl)playerDraftTeam=teamEl.value;
      if(incoming && !playerDirty){
        playerDraftName=incoming.name;
        playerDraftTeam=incoming.team;
      }
      if(nameEl===document.activeElement || teamEl===document.activeElement || playerDirty){
        const status=document.getElementById('playerJoinStatus');
        if(status) status.textContent=incoming?(incoming.playing?'✓ YOU ARE PLAYING':'YOU ARE SITTING OUT'):'NOT JOINED YET';
      }else{
        renderPlayer();
      }
    });
  }

  // Permanent Host action routing. The #app element itself is never replaced,
  // so START GAME cannot lose its click handler during a Host re-render.
  if(VIEW==='host'){
    app.addEventListener('click',e=>{
      const action=e.target.closest?.('[data-action]')?.dataset?.action;
      if(action==='tv-preview'){
        e.preventDefault();
        e.stopPropagation();
        openTVPreview();
        return;
      }
      if(action==='start-game'){
        e.preventDefault();
        e.stopPropagation();
        lastSyncStatus='START BUTTON RECEIVED';
        lastSyncError='';
        startGame();
      }
    });
  }

  /* A5 buzzer bridge, staging only. Existing manual controls remain the fallback. */
  if(VIEW==='host' && window.IKT_HOST_BUZZER){
    window.IKT_HOST_BUZZER.attachHost({
      getState:()=>state,
      getRoster:()=>familyRoster,
      paint:()=>{if(VIEW==='host')renderHost();},
      onWinner:async (playerId,result)=>{
        if(state.phase!=='question'||state.resolved||state.tvOverride==='join')return;
        const raw=(result.order||[]).map(v=>({playerId:v.playerId,playerName:v.playerName||''}));
        state.buzzOrder=[...raw.filter(v=>v.playerId===playerId),...raw.filter(v=>v.playerId!==playerId)];
        state.buzzerWinnerId=playerId;
        if(state.mode==='trivia'){
          if(state.players.some(p=>p.id===playerId)&&!state.attemptedPlayers.includes(playerId))
            await claimTriviaPlayer(playerId);
        }else if(state.mode==='showdown'){
          const familyId=state.teamAssignments[playerId];
          if(familyId && !state.attemptedTeams.includes(familyId)){
            await claimFamily(familyId,result.winnerName||'');
            if(state.activeTeam===familyId){
              const p=familyRoster.find(p=>p.id===playerId);
              state.resolution=`${p?.name||'PLAYER'} BUZZED FOR ${state.teams[familyId].name}`;
              await sync();
            }
          }
        }
      }
    });
  }
  /* boot */
  if(VIEW==='tv') renderTVRoute();
  else if(VIEW==='player') startPlayerRoute();
  else { renderHost(); bootHost(); }

})();

/* Staging bridge: game player registration -> A5 timing -> Host answer selection.
   The A5.9 timing core is kept unmodified, aside from isolated staging code. */
(()=>{'use strict';
  const B=window.IKT_BUZZER, cfg=window.IKT_FIREBASE_CONFIG||{};
  if(!B||!cfg.databaseURL||!window.firebase)return;
  if(!firebase.apps.length)firebase.initializeApp(cfg);
  const db=firebase.database(), code=B.GAME_CODE;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const p={id:null,name:'',playing:false,calibrated:false,calibrating:false,round:null,active:false,submitted:false,openAt:null,openCancel:null,watchCancel:null,button:null,status:'JOIN THE GAME TO ENABLE',error:'',sessionRef:null};
  function phonePanel(){
    let e=document.getElementById('phoneBuzzerPanel');if(e)return e;
    e=document.createElement('section');e.id='phoneBuzzerPanel';e.className='phone-buzzer-panel';
    e.innerHTML='<div class="phone-buzzer-top"><div class="phone-buzzer-head">I KNOW THAT! · YOUR BUZZER</div><button type="button" id="phoneBuzzEdit" class="phone-buzzer-edit">EDIT PLAYER</button></div><div id="phoneBuzzStatus" class="phone-buzzer-status">JOIN THE GAME TO ENABLE</div><button id="phoneBuzzButton" class="phone-buzzer-button" disabled>WAITING</button><div class="phone-buzzer-help">Keep this page open on your phone. Wait until the buzzer turns green.</div>';
    document.body.appendChild(e);p.button=e.querySelector('#phoneBuzzButton');
    e.querySelector('#phoneBuzzEdit').addEventListener('click',()=>{document.body.classList.remove('ikt-phone-buzzer-visible');window.scrollTo(0,0);});
    B.bindBuzzer(p.button,()=>({enabled:p.active&&p.playing&&!p.submitted&&!document.hidden,playerId:p.id,playerName:p.name,roundId:p.round?.roundId,buzzerOpensAt:p.round?.buzzerOpensAt,buttonOpenedAtServerMs:p.openAt,reducedAccuracy:false}),()=>{p.submitted=true;p.active=false;p.status='BUZZ RECEIVED';paintPhone();});
    window.addEventListener('ikt-buzz-error',ev=>{p.error=ev.detail?.message||'Buzz failed';p.submitted=false;p.status='BUZZ FAILED — TRY AGAIN';paintPhone();});
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){p.active=false;p.calibrated=false;B.clearCalibration();p.status='PAUSED — KEEP THIS PAGE OPEN';publish({ready:false,paused:true}).catch(()=>{});paintPhone();}
      else if(p.playing){p.status='RECONNECTING…';calibratePhone();}
    });
    return e;
  }
  function paintPhone(){phonePanel();document.getElementById('phoneBuzzStatus').textContent=p.error||p.status;p.button.disabled=!p.active||!p.playing||p.submitted||document.hidden;p.button.textContent=p.submitted?'BUZZED!':p.active?'BUZZ!':'WAITING';p.button.classList.toggle('live',p.active);}
  function publish(extra={}){if(!p.id)return Promise.resolve();return db.ref(`players/${code}/${p.id}`).update({name:p.name,online:true,playing:p.playing,ready:!!(p.calibrated&&p.playing&&!document.hidden),lastSeenAt:firebase.database.ServerValue.TIMESTAMP,...extra});}
  async function calibratePhone(){
    if(p.calibrating||!p.playing||document.hidden)return;
    p.calibrating=true;p.error='';p.status='SYNCING BUZZER…';paintPhone();const id=p.id;
    try{const stats=await B.calibrate(id);if(id!==p.id||document.hidden||!p.playing)return;p.calibrated=true;p.status='READY — WAIT FOR QUESTION';await publish({ready:true,paused:false,calibratedAt:B.estimatedServerNow(),bestRttMs:stats.bestRttMs});}
    catch(err){p.calibrated=false;p.status='SYNC FAILED';p.error=String(err.message||err);await publish({ready:false}).catch(()=>{});}
    finally{p.calibrating=false;paintPhone();}
  }
  function clearRound(){p.openCancel?.();p.openCancel=null;p.watchCancel?.();p.watchCancel=null;p.round=null;p.active=false;p.submitted=false;p.openAt=null;p.status=p.playing?'READY — WAIT FOR QUESTION':'SITTING OUT';paintPhone();}
  function watchRound(id){
    if(p.round?.roundId===id)return;
    clearRound();p.status='GET READY — QUESTION ON TV';paintPhone();
    p.watchCancel=B.watchRound(id,r=>{
      if(p.round?.roundId===id)return;
      p.round=r;
      if(!r.eligiblePlayerIds?.[p.id]||!p.calibrated||!B.isCalibrated()){p.status='NOT READY FOR THIS ROUND';paintPhone();return;}
      if(B.estimatedServerNow()>=r.buzzerOpensAt){p.status='ROUND STARTED BEFORE PHONE WAS READY';paintPhone();return;}
      p.status='GET READY…';paintPhone();
      p.openCancel=B.enableAt(r.buzzerOpensAt,()=>{if(p.round?.roundId!==id||!p.playing||document.hidden)return;p.active=true;p.openAt=B.estimatedServerNow();p.status='GO! BUZZ NOW!';paintPhone();});
    });
  }
  function listenSession(){if(p.sessionRef)return;p.sessionRef=db.ref(`sessions/${code}`);p.sessionRef.on('value',s=>{const v=s.val();if(!v?.roundId||v.status==='settled'){if(p.round)clearRound();return;}if(v.roundId!==p.round?.roundId)watchRound(v.roundId);});}
  async function setIdentity(id,name,playing){
    phonePanel();if(p.id!==id){clearRound();p.calibrated=false;B.clearCalibration();}
    p.id=id;p.name=name||'';p.playing=!!playing&&!!name;
    document.body.classList.toggle('ikt-phone-buzzer-visible',p.playing);
    if(!p.playing){p.active=false;p.status=name?'SITTING OUT — BUZZER OFF':'SAVE & PLAY FIRST';if(id)await publish({ready:false,paused:false});paintPhone();return;}
    db.ref(`players/${code}/${id}`).onDisconnect().update({online:false,ready:false}).catch(()=>{});
    listenSession();if(!p.calibrated)await calibratePhone();else await publish({ready:true,paused:false});paintPhone();
  }
  // A long game should not leave phone clock calibration stale. Refresh only between rounds.
  setInterval(()=>{if(p.playing && !p.round && !p.calibrating && !document.hidden)calibratePhone();},90000);
  window.IKT_PHONE_BUZZER={setIdentity,showBuzzer:()=>{if(p.playing){phonePanel();document.body.classList.add('ikt-phone-buzzer-visible');paintPhone();}}};
  const h={getState:null,onWinner:null,paint:null,players:{},round:null,settle:null,cancelWatch:null,busy:false,error:'',status:'READY',order:[],seq:0};
  const eligible=()=>{
    const s=h.getState?.();if(!s||s.phase!=='question'||s.resolved)return [];
    return Object.entries(h.players).filter(([id,p])=>{
      if(!p.online||!p.playing||!p.ready||p.paused||!Number.isFinite(p.calibratedAt)||Date.now()-p.calibratedAt>180000)return false;
      if(s.mode==='trivia')return s.players.some(v=>v.id===id)&&!s.attemptedPlayers.includes(id);
      const team=s.teamAssignments[id];return !!team&&!!s.teams[team]?.members?.length&&!s.attemptedTeams.includes(team);
    }).map(([id])=>id);
  };
  function hostHtml(){const s=h.getState?.(),ready=eligible(),online=Object.values(h.players).filter(p=>p.online&&p.playing).length,locked=h.busy||!!h.round;
    const can=ready.length>0&&!locked&&s?.phase==='question'&&!s?.resolved&&!s?.activePlayer&&!s?.activeTeam;
    return `<div class="phone-buzz-host"><div class="phone-buzz-host-title">PHONE BUZZERS · TEST MODE</div><div class="small-muted">${ready.length} ready / ${online} connected</div><div class="phone-buzz-host-actions"><button class="teal-btn" id="startPhoneBuzzers" ${can?'':'disabled'}>${locked?'BUZZER ROUND RUNNING':'OPEN PHONE BUZZERS'}</button>${h.round?'<button class="secondary" id="cancelPhoneBuzzers">CANCEL ROUND</button>':''}</div><div class="small-muted">${esc(h.error||h.status)}</div>${h.order.length?`<div class="small-muted">BUZZ ORDER: ${h.order.map((v,i)=>`${i+1}. ${esc(v.playerName||v.playerId)}`).join(' · ')}</div>`:''}<div class="small-muted">Manual BUZZED buttons stay available as backup.</div></div>`;
  }
  async function startRound(){
    if(h.busy||h.round)return;
    const ids=eligible();if(!ids.length){h.error='No eligible phones. Keep phones open and wait for READY.';h.paint();return;}
    h.error='';h.status='OPENING BUZZERS…';h.order=[];h.busy=true;h.paint();const seq=++h.seq;
    try{
      await B.calibrate('host-v11');
      const made=await B.createRound('host-v11',ids);
      if(seq!==h.seq)return;
      h.cancelWatch=B.watchRound(made.roundId,round=>{
        if(h.round||seq!==h.seq)return;
        h.round=round;h.status='5 SECONDS TO READ THE QUESTION…';h.paint();
        h.settle=B.settleRound(round.roundId,round.buzzerOpensAt,{eligiblePlayerIds:ids,onFirstBuzz:()=>{h.status='BUZZ RECEIVED — CHECKING ORDER';h.paint();}});
        h.settle.promise.then(async result=>{
          if(seq!==h.seq||result.cancelled)return;
          h.order=result.order||[];h.status=result.winner?`${result.winnerName} BUZZED FIRST`:'NO BUZZ — TRY AGAIN';h.paint();
          try{await B.closeRound(round.roundId,result);}catch(e){h.error='CLOSE FAILED: '+(e.message||e);}
          h.cancelWatch?.();h.cancelWatch=null;h.settle=null;h.round=null;
          if(result.winner)await h.onWinner?.(result.winner,result);
          h.paint();
        }).catch(e=>{h.error=e.message||String(e);h.paint();});
      });
    }catch(e){h.error=e.message||String(e);}finally{h.busy=false;h.paint();}
  }
  function cancelRound(){h.seq++;h.settle?.cancel('host-cancelled');h.settle=null;h.cancelWatch?.();h.cancelWatch=null;h.round=null;h.status='ROUND CANCELLED';h.paint();db.ref(`sessions/${code}`).update({status:'settled'}).catch(()=>{});}
  function attachHost({getState,onWinner,paint}){h.getState=getState;h.onWinner=onWinner;h.paint=paint;db.ref(`players/${code}`).on('value',s=>{h.players=s.val()||{};paint();});}
  window.IKT_HOST_BUZZER={attachHost,hostHtml,startRound,cancelRound};
})();

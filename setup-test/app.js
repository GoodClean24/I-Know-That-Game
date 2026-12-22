
(() => {
  'use strict';

  const BUILD = '3.1.1-staging-family-tv-v22';
  const Q = window.IKT_QUESTIONS;
  const FIREBASE_CONFIG = window.IKT_FIREBASE_CONFIG || {};
  const params = new URLSearchParams(location.search);
  const VIEW = window.IKT_VIEW || (params.get('view') === 'tv' ? 'tv' : params.get('view') === 'player' ? 'player' : 'host');
  const GAME_CODE = 'FAMILY_MAIN_SETUP_TEST';
  const ROSTER_DOC = 'FAMILY_ROSTER_SETUP_TEST';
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

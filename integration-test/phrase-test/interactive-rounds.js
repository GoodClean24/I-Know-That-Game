/* Staging-only round controller. All phone submissions use one atomic lock per
   eligible contestant/team. No permanent question usage records are written. */
(()=>{'use strict';
const D=window.IKT_ROUND_DATA, names={all:'All Play',price:'Name Your Price',closest:'Closest Wins',wager:'Wager Challenge',odd:'Odd One Out',truth:'Two Truths and a Lie',believe:'Believe It or Not',leader:'Everyone vs. the Leader',phrase:'Phrase Reveal',beat:'Beat the Clock',popular:'Popular Answers',progressive:'Progressive Reveal',word:'Word Rush',ladder:'Climb the Ladder'};
const activeTypes=['all','price','closest','wager','odd','truth','believe','leader','phrase','beat','popular','progressive','word','ladder'];
let A,watch,liveDoc=null,phoneState=null,phoneDoc=null,busy=false,phoneBusy=false,phoneError='',lastPhoneKey='',menuOpen=false,allDraft=null;
const E=x=>A.esc(x),S=()=>A.getState(),R=()=>S().interactiveRound, entryRef=()=>A.cloud.gameDoc(A.gameCode+'_ENTRIES'),score=(s,g)=>s.mode==='showdown'?s.teams[g]?.score:s.players.find(x=>x.id===g)?.score;
const groupMap=s=>s.mode==='showdown'?Object.fromEntries(Object.entries(s.teamAssignments||{}).filter(([id,g])=>s.teams[g]?.members?.length&&(!A.playingIds||A.playingIds().includes(id)))):Object.fromEntries(s.players.map(p=>[p.id,p.id]));
const groups=s=>Object.fromEntries([...new Set(Object.values(groupMap(s)))].map(g=>[g,s.mode==='showdown'?s.teams[g].name:s.players.find(x=>x.id===g).name]));
const roundQuestion=(r)=>['odd','truth','believe','leader'].includes(r.type)?D.quick[r.index]:r.type==='ladder'?D.ladder[r.index]:D[r.type][r.index];
const choose=(type,s,level=1)=>{let pool=(['odd','truth','believe','leader'].includes(type)?D.quick:D[type]).map((q,i)=>({q,i})).filter(({q,i})=>(!['odd','truth','believe','leader'].includes(type)||q[0]===type)&&(type!=='ladder'||q[0]===level));const unused=pool.filter(({i})=>!(s.testSpecialSeen||[]).includes(type+':'+i));return (unused.length?unused:pool)[0]?.i;};
const mark=(s,r)=>{s.testSpecialSeen=[...new Set([...(s.testSpecialSeen||[]),r.type+':'+r.index])];};
const num=t=>['price','closest'].includes(t);
const multi=t=>['all','odd','truth','believe','leader','ladder'].includes(t);
const fmt=(r,v)=>v==='PASS'?'PASS':multi(r.type)&&Number.isInteger(v)?('ABCD'[v]+'. '+choices(r)[v]):r.type==='price'?'$'+(v/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):r.type==='closest'?String(v/100)+(roundQuestion(r)[3]==='year'?'':' '+roundQuestion(r)[3]):String(v);
function question(r,priv=false){const q=roundQuestion(r);if(!q)return '';
 switch(r.type){
 case 'all':return q[1];case 'price':return q[1]+' — '+q[2];case 'closest':return q[1];case 'wager':return q[1];
 case 'odd':case 'truth':case 'believe':case 'leader':return q[2];
 case 'phrase':return q[1];case 'popular':return q[1];case 'progressive':return q[1].slice(0,r.level+1).join(' · ');
 case 'beat':return r.stage==='answering'||r.stage==='revealed'?q[2]:'Buzz to play';case 'word':return q[0];case 'ladder':return ['preview','open','retry','announce','age'].includes(r.stage)?'Buzz to play':q[2];
 }}
function choices(r){const q=roundQuestion(r);return r.type==='all'?q[2]:r.type==='ladder'?q[3]:q[3];}
function answer(r){const q=roundQuestion(r);switch(r.type){case 'all':return q[2][q[3]];case 'price':case 'closest':return fmt(r,q[4]);case 'wager':case 'phrase':return q[2];case 'odd':case 'truth':case 'believe':case 'leader':return q[3][q[4]];case 'popular':return q[2].map(x=>x[0]).join(' · ');case 'progressive':return q[2];case 'beat':return q[3];case 'word':return q[1];case 'ladder':return q[3][q[4]];}}
const correctIndex=r=>r.type==='all'?roundQuestion(r)[3]:roundQuestion(r)[4];
const label=(r,g)=>r.groups[g]||g;
function apply(s,r,g,delta){if(!delta)return;const v=s.mode==='showdown'?s.teams[g]:s.players.find(p=>p.id===g);if(v){v.score=(Number(v.score)||0)+delta;r.awards[g]=(r.awards[g]||0)+delta;}}
function awardEntries(s,r,entries){
 if(num(r.type)){const actual=roundQuestion(r)[4], valid=Object.entries(entries).filter(([,e])=>typeof e.value==='number');const min=Math.min(...valid.map(([,e])=>Math.abs(e.value-actual)));for(const [g,e] of valid)if(Math.abs(e.value-actual)===min)apply(s,r,g,r.points+(e.value===actual?1:0));}
 else for(const [g,e] of Object.entries(entries)){if(e.value===correctIndex(r))apply(s,r,g,r.points);else if(r.type==='leader'&&g===r.leader&&e.value!=='PASS')apply(s,r,g,-5);}
}
const unifiedNames={trivia:'Regular Trivia',phrase:'Phrase Reveal',all:'All Play'};
function hasMore(type,s){return ['all','phrase'].includes(type)&&D[type].some((q,i)=>!(s.testSpecialSeen||[]).includes(type+':'+i));}
function menuHtml(s){
 const types=A.availableTypes?.()||['trivia','all'], current=s.phase==='interactive'?s.interactiveRound?.type:'trivia';
 const hold=s.phase==='interactive'&&Date.now()<(s.interactiveRound?.awardEnd||0);
 const gate=hold?`data-ikt-enable-at="${s.interactiveRound.awardEnd}" disabled`:'';
 return `<div class="ikt-unified-nav"><button class="secondary" id="iktMore" ${!types.includes(current)?'disabled':gate}>MORE LIKE THIS</button><button class="secondary" id="iktSpecialToggle" aria-expanded="${menuOpen}" ${gate}>CHOOSE QUESTION TYPE ${menuOpen?'−':'+'}</button>${menuOpen?`<div class="ikt-round-menu"><label for="iktRoundType">SELECT QUESTION TYPE</label><select id="iktRoundType">${types.map(t=>`<option value="${t}">${E(unifiedNames[t])}</option>`).join('')}</select><button class="primary" id="iktRoundStart" ${types.length?'':'disabled'} ${gate}>CHOOSE</button></div>`:''}<button class="secondary" id="iktEndGame" ${gate}>END GAME</button></div>`;
}
function watchEntries(){if(watch||!A.cloud.enabled)return;watch=entryRef().onSnapshot(x=>{liveDoc=x.exists?x.data():null;if(A.view==='host'&&S().phase==='interactive'){A.renderHost();const r=R();if(!busy&&allReady(r,liveDoc))void command('close');else if(!busy&&liveDoc?.roundId===r.id&&liveDoc.gate===r.gate&&liveDoc.open&&ordered(liveDoc.entries||{}).length){if(['buzz','volunteer'].includes(liveDoc.kind)&&r.stage==='open')void command('close');else if(liveDoc.kind==='letter'&&r.stage==='letter')void command('letter');else if(liveDoc.kind==='ladder-answer'&&r.stage==='answering')void command('ladder-answer');else if(liveDoc.kind==='decision'&&r.stage==='decision')void command('ladder-decision');}}},err=>console.warn('Test entry sync:',err));}
async function setEntryGate(r,open,kind='normal',eligible=null){if(!A.cloud.enabled)throw Error('Connect Firebase to use phones.');await entryRef().set({roundId:r.id,gate:r.gate,open,kind,eligible:eligible||r.eligible,groups:r.groups,bounds:r.bounds||{},optionCount:multi(r.type)?choices(r).length:0,letters:r.letters||[],hidden:r.hidden||[],type:r.type,entries:{},seq:0,allowed:r.allowed||null});}
async function openGate(r,kind='normal',eligible=null){r.gate=(r.gate||0)+1;await setEntryGate(r,true,kind,eligible);r.stage='open';r.entries={};}
async function closeGate(r){return A.cloud.db.runTransaction(async tx=>{const snap=await tx.get(entryRef());const d=snap.data();if(!d||d.roundId!==r.id||d.gate!==r.gate)throw Error('Entry gate changed. Reopen round.');tx.update(entryRef(),{open:false});return d.entries||{};});}
const ordered=e=>Object.entries(e).filter(([,v])=>v.value!=='PASS').sort((a,b)=>a[1].order-b[1].order).map(([g])=>g);
async function start(type,options={}){
 const s=S();if(!((s.phase==='question'&&s.resolved&&s.revealed)||(s.phase==='interactive'&&s.interactiveRound?.stage==='revealed'))||!activeTypes.includes(type))throw Error('Finish the current question first.');
 if(!A.cloud.enabled)throw Error('Connect Firebase first.');
 const gs=groups(s),eligible=groupMap(s);if(!Object.keys(gs).length)throw Error('No contestants.');
 const r={type,id:A.uid()+'_'+Date.now(),index:choose(type,s),gate:0,stage:'preview',groups:gs,eligible,bounds:{},entries:{},awards:{},points:3,level:0,deadline:0,queue:[],locked:[],letters:[],hits:[],strikes:{},active:null,history:[],count:0};
 if(type==='all'){if(!hasMore('all',s))throw Error('No unused All Play demo questions left.');r.points=options.autoStart&&s.interactiveRound?.type==='all'?s.interactiveRound.points:3;r.showRules=!s.instructionsSeen?.all;allDraft={points:r.points};}
 menuOpen=false;
 if(type==='word'&&s.mode!=='showdown')throw Error('Word Rush is Family Showdown only.');
 if(type==='leader'){const top=Object.keys(gs).sort((a,b)=>score(s,b)-score(s,a));if(top.length<2||score(s,top[0])===score(s,top[1]))throw Error('Requires a sole leader.');r.leader=top[0];r.points=5;}
 if(type==='wager')r.bounds=Object.fromEntries(Object.keys(gs).map(g=>[g,Math.max(1,score(s,g)||0)]));
 if(type==='ladder'){r.level=1;r.bank=0;r.helpers=[];}
 if(type==='word'){r.family=Object.keys(gs)[0];r.seconds=60;}
 if(type==='phrase')r.stage='preview';
 if(r.index==null||(type==='phrase'&&!hasMore(type,s)))throw Error('No unused demo questions available.');
 mark(s,r);A.cancelBuzz();s.phase='interactive';s.tvOverride='';s.resultOverlay=null;s.interactiveRound=r;
 await setEntryGate(r,false);watchEntries();await A.sync();
 if(type==='all'&&options.autoStart&&!r.showRules)await command('open',{points:r.points});
}
function finish(r){r.stage='revealed';r.deadline=0;}
function setActive(r,g){r.active=g;r.stage='announce';r.deadline=Date.now()+3000;}
function wagerAdvance(r){const next=r.queue.shift();if(next)setActive(r,next);else{r.active=null;r.stage='resolved';r.deadline=0;}}
function nextWord(s,r){const data=D[r.type];r.index=(r.index+1)%data.length;mark(s,r);}
function agePick(s,r,level=null){const src=D[r.type];let candidates=src.map((q,i)=>({q,i})).filter(({q})=>r.type==='ladder'?q[0]===level:true);const ageIndex=r.type==='ladder'?1:0;const matching=candidates.filter(({q})=>q[ageIndex]===r.age||q[ageIndex]==='all ages');if(matching.length)candidates=matching;return (candidates.find(({i})=>!(s.testSpecialSeen||[]).includes(r.type+':'+i))||candidates[0]).i;}
function advanceBeat(s,r){if(r.type==='beat'){r.index=agePick(s,r);mark(s,r);}else nextWord(s,r);}
async function ladderGate(r,kind){r.gate++;await setEntryGate(r,true,kind,Object.fromEntries(Object.entries(r.eligible).filter(([pid,g])=>g===r.active&&(!r.activePhone||pid===r.activePhone))));}
async function ladderCorrect(s,r){r.bank=[1,3,5,8,12][r.level-1];r.deadline=0;if(r.level===5){apply(s,r,r.active,r.bank);finish(r);}else{r.stage='decision';await ladderGate(r,'decision');}}
async function ladderContinue(s,r){r.level++;r.index=agePick(s,r,r.level);mark(s,r);r.hidden=[];r.hint='';r.votes=null;r.stage='answering';r.deadline=Date.now()+A.timerSeconds()*1000;await ladderGate(r,'ladder-answer');}
function puzzle(r){return [...roundQuestion(r)[2]].map(c=>/[A-Z]/.test(c)&&!r.letters.includes(c)?'＿':c).join(' ');}
function announced(r){return r.active?label(r,r.active):'';}
function allReady(r,d){return r.type==='all'&&r.stage==='open'&&d?.open&&d.roundId===r.id&&d.gate===r.gate&&Object.keys(r.groups).every(g=>Object.prototype.hasOwnProperty.call(d.entries||{},g));}
function finishAll(s,r){
 if(!r.scored){for(const [g,e] of Object.entries(r.entries||{})){if(Object.prototype.hasOwnProperty.call(r.groups,g)&&Number.isInteger(e.value)&&e.value===correctIndex(r))apply(s,r,g,r.points);}r.scored=true;}
 r.awardStart=Date.now()+2000;r.awardEnd=r.awardStart+2500;finish(r);
}
function inputEntries(r){return liveDoc?.roundId===r.id&&liveDoc.gate===r.gate?liveDoc.entries||{}:r.entries;}
async function command(action,info){
 if(busy)return;busy=true;
 try{
  const s=S(),r=R();if(!r||s.phase!=='interactive')return;
  if(action==='return'&&r.stage==='revealed'){s.phase='question';s.interactiveRound=null;await A.sync();return;}
  if(action==='cancel'&&['preview','countdown'].includes(r.stage)){s.phase='question';s.interactiveRound=null;await A.sync();return;}
  if(action==='instructions'&&r.type==='all'&&r.stage==='preview'){r.showRules=true;await A.sync();return;}
  if(action==='choices'&&r.type==='all'&&['readQuestion','countdown'].includes(r.stage)){
   r.stage='readChoices';r.deadline=Date.now()+3000;
  }else if(action==='begin'&&r.type==='all'&&r.stage==='readChoices'){
   await openGate(r);r.deadline=0;
  }else if(action==='open'&&['preview','retry'].includes(r.stage)){
   if(r.type==='all'){r.points=Math.round(Math.max(1,Math.min(20,Number(info?.points??r.points)||3)));s.instructionsSeen={...(s.instructionsSeen||{}),all:true};r.showRules=false;r.stage='readQuestion';r.deadline=Date.now()+5000;await A.sync();return;}
   if(['phrase','beat','popular','progressive','ladder'].includes(r.type)){
    const elig=Object.fromEntries(Object.entries(r.eligible).filter(([,g])=>!r.locked.includes(g)));
    await openGate(r,'buzz',elig);
   }else if(r.type==='word'){
    r.family=info||r.family;const eligible=Object.fromEntries(Object.entries(r.eligible).filter(([,g])=>g===r.family));if(Object.keys(eligible).length<2)throw Error('Word Rush requires two or more phones in this family.');
    await openGate(r,'volunteer',eligible);
   }else await openGate(r);
  }else if(action==='close'&&r.stage==='open'){
   r.entries=await closeGate(r);
   if(r.type==='all'){finishAll(s,r);}
   else if(r.type==='wager'){r.queue=ordered(r.entries);wagerAdvance(r);}
   else if(['phrase','beat','popular','progressive','ladder','word'].includes(r.type)){
    const g=ordered(r.entries)[0];if(!g){r.stage='retry';}
    else if(r.type==='word'){r.active=g;r.clueGiver=r.entries[g].pid;r.stage='ready';}
    else if(r.type==='phrase'){r.active=g;r.stage='letter';r.deadline=Date.now()+30000;r.gate++;await setEntryGate(r,true,'letter',Object.fromEntries(Object.entries(r.eligible).filter(([pid])=>pid===r.entries[g].pid)));}
    else{r.active=g;r.activePhone=r.entries[g].pid;if(['beat','ladder'].includes(r.type)){r.stage='age';r.deadline=0;}else setActive(r,g);}
   }else r.stage='closed';
  }else if(action==='guesses'&&r.stage==='closed')r.stage='guesses';
  else if(action==='reveal'&&['closed','guesses','resolved'].includes(r.stage)){
   if(num(r.type)&&r.stage!=='guesses')throw Error('Show guesses first.');
   if(r.type==='all'){finishAll(s,r);
   }else if(num(r.type)||['odd','truth','believe','leader'].includes(r.type))awardEntries(s,r,r.entries);
   finish(r);
  }else if(action==='letter'&&r.stage==='letter'){
   const entries=await closeGate(r);const chosen=Object.values(entries)[0]?.value;
   if(!chosen||chosen==='PASS'){r.stage='retry';r.active=null;r.deadline=0;}
   else{r.letters.push(chosen);if(roundQuestion(r)[2].includes(chosen)){r.stage='answering';r.deadline=Date.now()+A.timerSeconds()*1000;}else{r.stage='retry';r.active=null;r.deadline=0;}}
  }else if(action==='age'&&r.stage==='age'){r.age=info||'all ages';r.index=agePick(s,r,r.type==='ladder'?1:null);mark(s,r);setActive(r,r.active);}
  else if(action==='nextclue'&&r.type==='progressive'&&['preview','retry'].includes(r.stage)&&r.level<2){r.level++;}
  else if(action==='startclock'&&r.type==='word'&&r.stage==='ready'){r.stage='answering';r.deadline=Date.now()+r.seconds*1000;}
  else if(action==='seconds'&&r.type==='word'&&r.stage==='preview'){r.seconds=Math.max(10,Math.min(120,Number(info)||60));}
  else if(action==='hit'&&r.type==='popular'&&r.stage==='answering'){
    const i=Number(info);if(r.hits.includes(i))throw Error('Already revealed.');r.hits.push(i);apply(s,r,r.active,roundQuestion(r)[2][i][1]);r.deadline=0;r.stage=r.hits.length===roundQuestion(r)[2].length?'revealed':'retry';r.active=null;
  }else if(action==='ladder-answer'&&r.type==='ladder'&&r.stage==='answering'){const votes=await closeGate(r);const val=votes[r.active]?.value;if(typeof val==='string'&&val.startsWith('HELP_')){const h=val.slice(5);if(!r.helpers.includes(h)){r.helpers.push(h);if(h==='half'){r.hidden=[0,1,2,3].filter(i=>i!==correctIndex(r)).slice(0,2);}if(h==='hint')r.hint=roundQuestion(r)[5];if(h==='ask'){r.remaining=Math.max(0,r.deadline-Date.now());r.deadline=0;r.gate++;await setEntryGate(r,true,'vote',Object.fromEntries(Object.entries(r.eligible).filter(([,g])=>g!==r.active)));r.stage='vote';}else await ladderGate(r,'ladder-answer');}else await ladderGate(r,'ladder-answer');}else if(val===correctIndex(r))await ladderCorrect(s,r);else finish(r);}
  else if(action==='ladder-decision'&&r.type==='ladder'&&r.stage==='decision'){const votes=await closeGate(r);if(votes[r.active]?.value==='CONTINUE')await ladderContinue(s,r);else{apply(s,r,r.active,r.bank);finish(r);}}
  else if(action==='correct'&&r.stage==='answering'){
    if(r.type==='wager'){apply(s,r,r.active,r.entries[r.active].value);r.active=null;r.queue=[];r.stage='resolved';r.deadline=0;}
    else if(r.type==='phrase'){apply(s,r,r.active,3);finish(r);}
    else if(r.type==='progressive'){apply(s,r,r.active,[5,3,1][r.level]);finish(r);}
    else if(r.type==='beat'||r.type==='word'){apply(s,r,r.active,1);r.count++;advanceBeat(s,r);}
    else if(r.type==='ladder'){await closeGate(r);await ladderCorrect(s,r);}
  }else if((action==='wrong'||action==='timeout')&&r.stage==='answering'){
    if(r.type==='wager'){if(score(s,r.active)>0)apply(s,r,r.active,-r.entries[r.active].value);wagerAdvance(r);}
    else if(r.type==='phrase'){r.stage='retry';r.active=null;r.deadline=0;r.flash=Date.now()+2000;}
    else if(r.type==='progressive'){r.locked.push(r.active);r.active=null;r.deadline=0;r.stage=r.locked.length===Object.keys(r.groups).length?'resolved':'retry';}
    else if(r.type==='popular'){r.strikes[r.active]=(r.strikes[r.active]||0)+1;if(s.mode==='showdown'&&r.strikes[r.active]>=3)r.locked.push(r.active);r.flash=Date.now()+2000;r.flashCount=s.mode==='showdown'?Math.min(3,r.strikes[r.active]):1;r.active=null;r.deadline=0;r.stage='retry';}
    else if(r.type==='beat'||r.type==='word'){if(action==='timeout')finish(r);else advanceBeat(s,r);}
    else if(r.type==='ladder'){await closeGate(r);finish(r);}
  }else if(action==='bank'&&r.type==='ladder'&&r.stage==='decision'){await closeGate(r);apply(s,r,r.active,r.bank);finish(r);}
  else if(action==='continue'&&r.type==='ladder'&&r.stage==='decision'){await closeGate(r);await ladderContinue(s,r);}
  else if(action==='helper'&&r.type==='ladder'&&r.stage==='answering'&&!r.helpers.includes(info)){
    r.helpers.push(info);
    if(info==='hint')r.hint=roundQuestion(r)[5];
    if(info==='half'){const c=correctIndex(r);r.hidden=[0,1,2,3].filter(i=>i!==c).slice(0,2);await A.cloud.db.runTransaction(async tx=>{const snap=await tx.get(entryRef());const d=snap.data();if(d.roundId!==r.id||d.gate!==r.gate||!d.open)throw Error('Answer already locked.');tx.update(entryRef(),{hidden:r.hidden});});}
    if(info==='ask'){await closeGate(r);r.remaining=Math.max(0,r.deadline-Date.now());r.deadline=0;r.gate++;await setEntryGate(r,true,'vote',Object.fromEntries(Object.entries(r.eligible).filter(([,g])=>g!==r.active)));r.stage='vote';}
  }else if(action==='closevote'&&r.stage==='vote'){r.votes=await closeGate(r);r.stage='answering';r.deadline=Date.now()+r.remaining;await ladderGate(r,'ladder-answer');}
  else if(action==='endturn'&&['answering','retry','preview','ready','decision'].includes(r.stage)){if(r.type==='popular'||r.type==='progressive'||r.type==='phrase'||r.type==='beat'||r.type==='word')finish(r);}
  else return;
  await A.sync();
 }catch(err){alert(err.message||String(err));}finally{busy=false;}
}
function tick(){if(A?.view!=='host'||busy||S().phase!=='interactive')return;const r=R();if(!r?.deadline||Date.now()<r.deadline)return;
 if(r.stage==='announce'){busy=true;r.stage='answering';r.deadline=Date.now()+(r.type==='beat'?60:A.timerSeconds())*1000;Promise.resolve(r.type==='ladder'?ladderGate(r,'ladder-answer'):null).then(()=>A.sync()).catch(e=>alert(e.message)).finally(()=>busy=false);}
 else if(r.type==='all'&&['readQuestion','countdown'].includes(r.stage))void command('choices');
 else if(r.type==='all'&&r.stage==='readChoices')void command('begin');
 else if(r.stage==='answering')void command('timeout');
 else if(r.stage==='letter')void command('letter');
}
const btn=(a,t,more='')=>`<button class="secondary" data-ikt-command="${a}" ${more}>${E(t)}</button>`;
function controls(s,r){
 const st=r.stage,t=r.type;
 if(st==='preview'||st==='retry')return (t==='word'?`<label>Family <select id="iktFamily">${Object.keys(r.groups).map(g=>`<option value="${E(g)}">${E(label(r,g))}</option>`).join('')}</select></label><label>Seconds <input id="iktWordSecs" type="number" value="${r.seconds}" min="10" max="120"></label>`:'')+btn('open',t==='word'?'CHOOSE CLUE GIVER':(['phrase','beat','popular','progressive','ladder'].includes(t)?'OPEN BUZZERS':'OPEN PHONE ENTRIES'))+(t==='progressive'&&r.level<2?btn('nextclue','REVEAL NEXT CLUE'):'')+(['phrase','popular','progressive'].includes(t)&&st==='retry'?btn('endturn','END ROUND'):'')+(st==='preview'?btn('cancel','CANCEL'):'');
 if(st==='open')return btn('close',['phrase','beat','popular','progressive','ladder','word'].includes(t)?'LOCK FIRST ENTRY':'CLOSE PHONE ENTRIES');
 if(st==='age')return '<label>Age group <select id="iktAge"><option>all ages</option><option>18–25</option><option>26–39</option><option>40–54</option><option>55+</option></select></label>'+btn('age','SELECT QUESTIONS');
 if(st==='closed')return num(t)?btn('guesses','SHOW GUESSES ON TV'):btn('reveal','REVEAL & AWARD');
 if(st==='guesses'||st==='resolved')return btn('reveal','REVEAL & AWARD');
 if(st==='announce')return '<p>Announcement · timer begins in 3 seconds.</p>';
 if(st==='letter')return btn('letter','LOCK LETTER');
 if(st==='ready')return btn('startclock','START TIMER');
 if(st==='decision')return btn('bank','BANK '+r.bank+' POINTS')+btn('continue','CONTINUE');
 if(st==='vote')return btn('closevote','CLOSE ROOM VOTE');
 if(st==='answering'){
  if(t==='popular')return roundQuestion(r)[2].map((x,i)=>btn('hit',x[0]+' +'+x[1],`data-info="${i}" ${r.hits.includes(i)?'disabled':''}`)).join('')+btn('wrong','WRONG ✕');
  if(t==='ladder')return btn('correct','CORRECT')+btn('wrong','WRONG')+['half','hint','ask'].map(x=>btn('helper',({half:'50/50',hint:'HINT',ask:'ASK ROOM'})[x],`data-info="${x}" ${r.helpers.includes(x)?'disabled':''}`)).join('');
  return btn('correct','CORRECT'+(['beat','word'].includes(t)?' +1':''))+btn('wrong',['beat','word'].includes(t)?'PASS':'WRONG ✕')+(['beat','word'].includes(t)?btn('endturn','END TURN'):'');
 }
 return st==='revealed'?(t==='phrase'?menuHtml(s):btn('return','RETURN TO REGULAR GAME')):'';
}
function showQuestion(r,host=false){
 let result=`<h2>${E(question(r))}</h2>`;
 if(r.type==='word')result='<div class="ikt-category-label">CATEGORY</div>'+result;
 if(r.type==='price')result=`<div class="ikt-item-icon">${E(roundQuestion(r)[3])}</div>`+result;
 if(r.type==='phrase')result+=`<div class="ikt-puzzle">${E(puzzle(r))}</div><p>Letters used: ${E(r.letters.join(' · '))}</p>`;
 if(multi(r.type)&&(r.type!=='ladder'||!['preview','open','retry','age','announce'].includes(r.stage)))result+=`<div class="ikt-options">${choices(r).map((x,i)=>`<div>${r.hidden?.includes(i)?'—':E('ABCD'[i]+'. '+x)}</div>`).join('')}</div>`;
 if(r.hint)result+=`<p>HINT: ${E(r.hint)}</p>`;
 if(r.type==='popular')result+=roundQuestion(r)[2].map((x,i)=>`<div class="ikt-board-row">${i+1}. ${r.hits.includes(i)||r.stage==='revealed'?E(x[0]+' · '+x[1]):'────────'}</div>`).join('');
 if(r.votes){const vals=Object.values(r.votes).filter(x=>x.value!=='PASS');result+=`<div class="ikt-options">${choices(r).map((x,i)=>`<div>${E('ABCD'[i])}: ${vals.length?Math.round(100*vals.filter(e=>e.value===i).length/vals.length):0}%</div>`).join('')}</div>`;}
 if(r.stage==='revealed'||host)result+=`<div class="ikt-answer">${host?'HOST ANSWER':'CORRECT ANSWER'}: ${E(answer(r))}</div>`;
 return result;
}
function allRules(r,s){return [
 s.mode==='showdown'?'Discuss with your family. Only one answer per family counts.':'Everyone answers. Speed does not matter.',
 'Choose your answer or select PASS.',
 'Every correct '+(s.mode==='showdown'?'family':'player')+' earns '+r.points+' point'+(r.points===1?'':'s')+'. Incorrect answers and passes earn 0.'
];}
function allHost(s,r){
 const entries=r.stage==='open'?inputEntries(r):r.entries||{},locked=Object.keys(entries).length,total=Object.keys(r.groups).length,st=r.stage;
 const summary=st==='preview'?'WAITING TO START':['countdown','readQuestion','readChoices'].includes(st)?'GET READY':st==='open'?'ENTRIES OPEN':st==='closed'?'ENTRIES CLOSED':'QUESTION COMPLETE';
 const standings=s.mode==='showdown'?Object.entries(s.teams).sort((a,b)=>b[1].score-a[1].score).map(([id,t])=>`<div class="team-score-card"><span class="tname">${E(t.name)}</span><span class="tscore">${t.score}</span></div>`).join(''):[...s.players].sort((a,b)=>b.score-a.score).map(p=>`<div class="pscore"><span>${E(p.name)}</span><strong>${p.score}</strong></div>`).join('');
 const hold=Date.now()<(r.awardEnd||0);
 const gate=hold?`data-ikt-enable-at="${r.awardEnd}" disabled`:'';
 const controls=st==='preview'?`<button class="secondary" data-ikt-command="instructions">SHOW INSTRUCTIONS ON TV</button><label class="ikt-point-label">POINTS PER CORRECT ANSWER<select id="iktAllPoints">${Array.from({length:20},(_,i)=>i+1).map(n=>`<option value="${n}" ${n===(allDraft?.points??r.points)?'selected':''}>${n}</option>`).join('')}</select></label><button class="primary" data-ikt-command="open">START QUESTION</button>`:['countdown','readQuestion','readChoices'].includes(st)?`<div class="resolution">GET READY · PHONE ENTRIES OPEN AUTOMATICALLY</div>`:st==='open'?`<div class="resolution">${locked} / ${total} LOCKED IN</div><button class="primary" data-ikt-command="close">CLOSE ENTRIES &amp; REVEAL</button><div class="small-muted">No time limit. Reveal automatically when all entrants lock in or pass.</div>`:st==='closed'?`<button class="green-btn" data-ikt-command="reveal">SHOW ANSWER &amp; AWARD POINTS</button>`:`<div class="resolution done">Question complete.</div><button class="primary next-button" id="nextQ" ${gate}>NEXT QUESTION →</button>${menuHtml(s)}`;
 return `<div class="game-grid with-buzzer-sidebar ikt-unified-all"><aside class="host-buzzer-sidebar ikt-unified-entries"><h3>ENTRIES</h3><div class="small-muted">${locked} / ${total} LOCKED</div>${Object.keys(r.groups).map(g=>`<div class="ikt-mini-entry ${st==='revealed'&&r.awards[g]>0?'ikt-entry-won':''}"><b>${E(r.groups[g])}</b><span>${entries[g]?E(fmt(r,entries[g].value)):['open','preview','countdown','readQuestion','readChoices'].includes(st)?'Waiting':'No entry'}</span></div>`).join('')}</aside><section class="question-panel"><div class="qtop"><div class="qcat">ALL PLAY · ${E(roundQuestion(r)[0])}</div><div class="qpts">${r.points} POINTS</div></div><div class="qcard"><div class="turn-banner">${summary}</div><div class="qtext">${E(question(r))}</div><div class="ikt-options">${choices(r).map((c,i)=>`<div class="${st==='revealed'&&i===correctIndex(r)?'ikt-choice-correct':''}">${E('ABCD'[i]+'. '+c)}</div>`).join('')}</div><div class="host-private"><div class="host-answer"><div class="private-label">ANSWER · HOST ONLY</div><div class="private-answer">${E(answer(r))}</div></div></div></div><div class="small-muted ikt-all-untimed">NO TIME LIMIT · ALL PLAY</div></section><aside class="score-control score-control-pinned"><div class="pinned-standing"><div class="score-title">${s.mode==='showdown'?'FAMILY SCORE':'INDIVIDUAL SCORE'}</div><div class="${s.mode==='showdown'?'team-standing-list':'player-score-list'}">${standings}</div></div><div class="score-action-area">${controls}</div></aside></div>`;
}
function allTV(s,r){
 const st=r.stage,count=Object.keys(r.groups).length,awards=Object.entries(r.awards||{}),isFamily=s.mode==='showdown',rules=allRules(r,s);
 const revealed=st==='revealed',showChoices=['readChoices','open','closed','revealed'].includes(st);
 const winnerLines=awards.map(([g,n])=>`<div>${E(label(r,g).toUpperCase())} +${n}</div>`).join('');
 const overlay=revealed?`<div class="result-overlay" data-ikt-show-from="${r.awardStart||0}" data-ikt-show-until="${r.awardEnd||0}" style="display:${Date.now()>=(r.awardStart||0)&&Date.now()<(r.awardEnd||0)?'grid':'none'}"><div class="result-card ${awards.length?'score':'neutral'} ${awards.length>1?'ikt-multi-awards':''}"><div class="big">${awards.length?winnerLines:'NO POINTS'}</div><div class="sub">${awards.length?(r.points===1?'POINT AWARDED':'POINTS AWARDED'):'NO POINTS AWARDED'}</div></div></div>`:'';
 const body=st==='preview'&&r.showRules?`<div class="ikt-all-tv-rules"><h2>HOW TO PLAY</h2><ol>${rules.map(x=>`<li>${E(x)}</li>`).join('')}</ol><div class="turn-banner">WAIT FOR THE HOST TO START</div></div>`:`<div class="tv-question">${E(question(r))}</div>${showChoices?`<div class="ikt-all-tv-options">${choices(r).map((c,i)=>`<div class="${revealed&&i===correctIndex(r)?'ikt-choice-correct':''}">${revealed&&i===correctIndex(r)?'✓ ':''}${E('ABCD'[i]+'. '+c)}</div>`).join('')}</div>`:''}${revealed?`<div class="tv-answer"><div class="label">THE ANSWER IS</div><div class="copy">${E(answer(r))}</div></div>`:''}`;
 return `<div class="tv-pad tv-question-layout ikt-all-layout ${count>10?'ikt-twenty':''}">${A.headerTV()}<main class="tv-main-grid"><section class="tv-card"><div class="tv-qtop"><div class="tv-qcat">ALL PLAY · ${isFamily?'FAMILY SHOWDOWN':'TRIVIA'}</div><div class="tv-points">${r.points} POINTS</div></div><div class="tv-qbody">${body}</div>${overlay}</section>${A.tvScorePanel(s)}</main></div>`;
}
function hostHtml(s){const r=s.interactiveRound;if(!r)return 'Round data missing.';if(r.type==='all')return allHost(s,r);const entries=inputEntries(r);
 return `<div class="ikt-host-round"><section><h1>${E(names[r.type])} · TEST MODE</h1>${showQuestion(r,true)}<p>${E(r.stage.toUpperCase())} ${r.active?' · '+E(announced(r)):''}</p>${r.deadline?`<strong data-ikt-clock="${r.deadline}"></strong>`:''}<div class="ikt-controls">${controls(s,r)}</div></section><aside><h3>ENTRIES</h3>${Object.keys(r.groups).map(g=>`<div class="ikt-entry"><b>${E(r.groups[g])}</b><span>${entries[g]?E(fmt(r,entries[g].value)):'Waiting'}</span><strong>${score(s,g)} pts</strong></div>`).join('')}</aside></div>`;
}
function phraseTV(s,r){
 const q=roundQuestion(r),revealed=r.stage==='revealed',who=r.active?String(label(r,r.active)).toUpperCase():'';
 const words=String(q[2]).split(/\s+/).map(word=>'<span class="phrase-word">'+[...word].map(c=>{
  if(!/[A-Z]/.test(c))return '<span class="phrase-punctuation">'+E(c)+'</span>';
  const visible=revealed||r.letters.includes(c);
  return '<span class="phrase-tile '+(visible?'shown':'hidden-letter')+'">'+(visible?E(c):'')+'</span>';
 }).join('')+'</span>').join('');
 const status=({preview:'GET READY',open:'BUZZ IN ON YOUR PHONE',letter:who+' — SELECT A LETTER',answering:who+' — SOLVE THE PHRASE',retry:'WAIT FOR THE HOST TO REOPEN BUZZERS',revealed:'PHRASE REVEALED'})[r.stage]||'';
 const timer=r.deadline&&!revealed?'<div class="phrase-clock"><span data-ikt-clock="'+r.deadline+'"></span></div>':'';
 const awards=revealed?Object.entries(r.awards||{}).map(([g,p])=>E(String(label(r,g)).toUpperCase())+' +'+p+' POINTS').join(' · '):'';
 const result=revealed?'<div class="tv-answer"><div class="label">THE ANSWER IS</div><div class="copy">'+E(q[2])+'</div></div>'+(awards?'<div class="phrase-award">'+awards+'</div>':'<div class="phrase-award">NO POINTS AWARDED</div>'):'';
 const flash=r.stage==='retry'&&r.flash>Date.now()?'<div class="phrase-wrong" data-ikt-flash="'+r.flash+'"><div class="phrase-wrong-card">✕<small>WRONG</small></div></div>':'';
 return '<div class="tv-pad tv-question-layout phrase-tv-layout">'+A.headerTV()+'<main class="tv-main-grid"><section class="tv-card"><div class="tv-qtop"><div class="tv-qcat">PHRASE REVEAL · '+E(String(q[0]).toUpperCase())+'</div><div class="tv-points">'+r.points+' POINTS</div></div><div class="tv-qbody phrase-tv-body"><div class="phrase-status">'+E(status)+timer+'</div><div class="tv-question">'+E(String(q[1]).toUpperCase())+'</div><div class="phrase-board" aria-label="Hidden phrase">'+words+'</div><div class="phrase-used">LETTERS USED: '+(r.letters.length?E(r.letters.join(' · ')):'—')+'</div>'+result+'</div>'+flash+'</section>'+A.tvScorePanel(s)+'</main></div>';
}
function tvHtml(s){const r=s.interactiveRound;if(!r)return '<div>Waiting</div>';if(r.type==='all')return allTV(s,r);if(r.type==='phrase')return phraseTV(s,r);let text=r.stage==='open'?'ENTER ON YOUR PHONE':r.stage==='announce'?announced(r)+' — YOUR TURN':r.stage==='answering'?announced(r):r.type==='word'&&r.stage==='ready'?label(r,r.family)+' · CLUE GIVER READY':r.stage==='revealed'?'RESULTS':r.stage==='vote'?'ROOM VOTE':'';
 return `<div class="ikt-tv-round"><div class="ikt-tv-heading">${E(names[r.type].toUpperCase())} · ${s.mode==='showdown'?'FAMILY SHOWDOWN':'TRIVIA'} · TEST MODE</div><div class="ikt-round-status">${E(text)}</div>${r.deadline?`<div class="ikt-round-clock" data-ikt-clock="${r.deadline}"></div>`:''}${showQuestion(r)}${r.stage==='revealed'&&Object.keys(r.awards).length?`<div class="ikt-award">${Object.entries(r.awards).map(([g,p])=>`<div>${E(label(r,g))} · ${p>0?'+':''}${p} POINTS</div>`).join('')}</div>`:''}${num(r.type)&&['guesses','revealed'].includes(r.stage)?`<div class="ikt-guess-grid">${Object.entries(r.entries).map(([g,e])=>`<div class="${r.awards[g]>0?'won':''}"><b>${E(label(r,g))}</b><strong>${E(fmt(r,e.value))}</strong>${r.stage==='revealed'&&r.awards[g]>0&&e.value!=='PASS'?`<small>${E(fmt(r,Math.abs(e.value-roundQuestion(r)[4])))} away</small>`:''}</div>`).join('')}</div>`:''}${r.flash>Date.now()?`<div class="ikt-strikes" data-ikt-flash="${r.flash}">${'✕'.repeat(r.flashCount||1)}</div>`:''}</div>`;
}
async function submit(value){if(phoneBusy)return;const r=phoneState?.interactiveRound,d=phoneDoc,pid=A.playerId();if(!r||!d||!A.playerPlaying())return;phoneBusy=true;phoneError='';
 try{await A.cloud.db.runTransaction(async tx=>{const snap=await tx.get(entryRef()),v=snap.data();if(!v?.open||v.roundId!==r.id||v.gate!==d.gate)throw Error('Entries are closed.');const g=v.eligible[pid];if(!g)throw Error('Not eligible for this turn.');if(v.entries[g])throw Error('Already locked in.');
  if(value!=='PASS'){
   if(v.kind==='ladder-answer'&&['HELP_half','HELP_hint','HELP_ask'].includes(value)){}
   else if(v.kind==='decision'){if(!['BANK','CONTINUE'].includes(value))throw Error('Invalid decision.');}
   else if(['buzz','volunteer'].includes(v.kind)){if(value!=='BUZZ')throw Error('Invalid buzz.');}
   else if(v.kind==='letter'){if(!/^[A-Z]$/.test(value)||v.letters.includes(value))throw Error('Invalid letter.');}
   else if(v.kind==='vote'||multi(v.type)){if(!Number.isInteger(value)||value<0||value>=v.optionCount||v.hidden?.includes(value))throw Error('Invalid choice.');}
   else if(v.type==='wager'){if(!Number.isInteger(value)||value<1||value>v.bounds[g])throw Error('Wager exceeds balance.');}
   else if(num(v.type)){if(!Number.isSafeInteger(value)||Math.abs(value)>1e12||v.type==='price'&&value<0)throw Error('Enter a valid number.');}
  }
  const seq=(v.seq||0)+1;tx.update(entryRef(),{entries:{...v.entries,[g]:{value,pid,order:seq}},seq});
 });}catch(e){phoneError=e.message||String(e);}finally{phoneBusy=false;paintPhone(true);}
}
function paintPhone(force=false){
 if(A.view!=='player')return;let panel=document.getElementById('iktInteractivePhone');if(!panel){panel=document.createElement('section');panel.id='iktInteractivePhone';document.body.appendChild(panel);}
 const s=phoneState,r=s?.interactiveRound,active=s?.phase==='interactive'&&A.playerPlaying()&&r&&r.eligible[A.playerId()];document.body.classList.toggle('ikt-interactive-phone',Boolean(active));if(!active){panel.hidden=true;lastPhoneKey='';return;}
 panel.hidden=false;const pid=A.playerId(),d=phoneDoc,own=r.eligible[pid],match=d?.roundId===r.id&&d.gate===r.gate,group=match?d.eligible[pid]:null,entry=match&&group?d.entries[group]:null;
 const key=JSON.stringify([r.id,r.gate,r.stage,r.index,r.active,r.clueGiver,r.hidden,r.hint,d?.open,entry,phoneBusy,phoneError,own,score(s,own)]);
 if(!force&&lastPhoneKey===key)return;lastPhoneKey=key;
 let inner='<p>Wait for the Host.</p>';
 if(r.type==='all'&&r.stage==='revealed')inner=`<h2>${r.awards?.[own]>0?'CORRECT! · +'+r.awards[own]+' POINTS':'ROUND COMPLETE · 0 POINTS'}</h2><p>Correct answer: ${E(answer(r))}</p>`;
 else if(r.type==='all'&&['preview','countdown','readQuestion','readChoices'].includes(r.stage))inner='<h2>GET READY</h2><p>When the Host starts, choose your answer on this phone.</p>';
 else if(r.type==='word'&&r.clueGiver===pid&&r.stage==='answering')inner=`<h1>${E(answer(r))}</h1><p>Give clues without saying the word.</p>`;
 else if(entry)inner=`<h2>${entry.value==='PASS'?'PASSED':'LOCKED IN'}</h2><p>Waiting for Host</p>`;
 else if(match&&d.open&&group){
  if(['buzz','volunteer'].includes(d.kind))inner='<button data-ikt-phone="BUZZ">BUZZ!</button>';
  else if(d.kind==='letter')inner=`<div class="ikt-letters">${[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c=>`<button data-ikt-phone="${c}" ${r.letters.includes(c)?'disabled':''}>${c}</button>`).join('')}</div>`;
  else if(d.kind==='decision')inner='<button data-ikt-phone="BANK">BANK POINTS</button><button data-ikt-phone="CONTINUE">CONTINUE</button>';
  else if(d.kind==='vote'||multi(r.type))inner=`<div class="ikt-phone-options">${choices(r).map((x,i)=>`<button data-ikt-choice="${i}">${E('ABCD'[i]+'. '+x)}</button>`).join('')}</div>`;
  else inner=`<label>${r.type==='wager'?'Your wager (max '+d.bounds[group]+')':r.type==='price'?'Your price ($)':'Your guess'}<input id="iktPhoneNumber" type="number" step="${r.type==='wager'?1:0.01}" inputmode="decimal"></label><button id="iktSubmitNumber">LOCK IN</button>`;
  if(d.kind==='ladder-answer'){inner+=['half','hint','ask'].filter(h=>!r.helpers.includes(h)).map(h=>'<button data-ikt-phone="HELP_'+h+'">'+({half:'50/50',hint:'HINT',ask:'ASK ROOM'})[h]+'</button>').join('');if(r.hint)inner+='<p>'+E(r.hint)+'</p>';}
  if(d.kind!=='decision')inner+='<button data-ikt-phone="PASS" class="secondary">PASS</button>';
 }
 panel.innerHTML=`<h2>${E(names[r.type])}</h2><div class="ikt-phone-score">${E(label(r,own))} · ${score(s,own)??0} points</div>${inner}<p>${E(phoneError)}</p>`;
 panel.querySelectorAll('[data-ikt-phone]').forEach(b=>b.onclick=()=>submit(b.dataset.iktPhone));
 panel.querySelectorAll('[data-ikt-choice]').forEach(b=>{const i=Number(b.dataset.iktChoice);if(r.hidden?.includes(i)){b.disabled=true;b.textContent='—';}else b.onclick=()=>submit(i);});
 panel.querySelector('#iktSubmitNumber')?.addEventListener('click',()=>{const x=panel.querySelector('#iktPhoneNumber').value;if(x.trim()===''||!Number.isFinite(Number(x))){phoneError='Enter a number.';paintPhone(true);return;}submit(r.type==='wager'?Number(x):Math.round(Number(x)*100));});
}
function playerStart(){if(!A.cloud.enabled)return;A.cloud.subscribeGame(A.gameCode,s=>{phoneState=s;paintPhone();});entryRef().onSnapshot(x=>{phoneDoc=x.exists?x.data():null;paintPhone();});setInterval(paintPhone,500);}
function bindHost(){
 document.getElementById('iktMore')?.addEventListener('click',()=>{menuOpen=false;A.advance?.('more');});
 document.getElementById('iktSpecialToggle')?.addEventListener('click',()=>{menuOpen=!menuOpen;A.renderHost();});
 
 document.getElementById('iktAllPoints')?.addEventListener('change',e=>{allDraft={...allDraft,points:Number(e.target.value)};if(R()?.type==='all'){R().points=allDraft.points;A.sync();}});
 document.getElementById('iktRoundStart')?.addEventListener('click',()=>{const t=document.getElementById('iktRoundType').value;menuOpen=false;A.advance?.(t);});document.getElementById('iktEndGame')?.addEventListener('click',()=>{if(confirm('End the practice game and show winners?'))A.finishGame();});document.querySelectorAll('[data-ikt-command]').forEach(b=>b.onclick=()=>{const a=b.dataset.iktCommand,r=R();if(r?.type==='word'&&a==='open') {r.seconds=Math.max(10,Math.min(120,Number(document.getElementById('iktWordSecs')?.value)||60));}command(a,r?.type==='all'&&a==='open'?{points:document.getElementById('iktAllPoints')?.value}:b.dataset.info||(a==='age'?document.getElementById('iktAge')?.value:document.getElementById('iktFamily')?.value));});}
function install(api){A=api;setInterval(()=>{if(A.view==='host'&&!busy&&S().phase==='interactive'){const r=R();if(allReady(r,liveDoc))void command('close');else if(liveDoc?.roundId===r.id&&liveDoc.gate===r.gate&&liveDoc.open&&ordered(liveDoc.entries||{}).length){const k=liveDoc.kind;if(['buzz','volunteer'].includes(k)&&r.stage==='open')void command('close');else if(k==='letter'&&r.stage==='letter')void command('letter');else if(k==='ladder-answer'&&r.stage==='answering')void command('ladder-answer');else if(k==='decision'&&r.stage==='decision')void command('ladder-decision');}}tick();document.querySelectorAll('[data-ikt-show-from]').forEach(e=>{e.style.display=Date.now()>=Number(e.dataset.iktShowFrom)&&Date.now()<Number(e.dataset.iktShowUntil)?'grid':'none';});document.querySelectorAll('[data-ikt-enable-at]').forEach(e=>{if(Date.now()>=Number(e.dataset.iktEnableAt))e.disabled=false;});document.querySelectorAll('[data-ikt-clock]').forEach(e=>e.textContent=Math.max(0,Math.ceil((Number(e.dataset.iktClock)-Date.now())/1000))+'s');document.querySelectorAll('[data-ikt-flash]').forEach(e=>{if(Date.now()>=Number(e.dataset.iktFlash))e.remove();});},200);}
window.IKT_ROUNDS={install,menuHtml,hostHtml,tvHtml,bindHost,playerStart,resume:watchEntries,hasMore,startNext:start};
})();

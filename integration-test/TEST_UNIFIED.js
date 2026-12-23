/* JavaScriptCore test of actual app and round controller with local Firebase substitute. */
var window={IKT_VIEW:'host'},URLSearchParams=class{get(){return null}},location={search:'',origin:'https://example.test',pathname:'/integration-test/index.html'};
var node={innerHTML:'',addEventListener:()=>{}},el={addEventListener:()=>{},classList:{toggle:()=>{}},value:'',style:{}},document={getElementById:id=>id==='app'?node:null,querySelectorAll:()=>[],querySelector:()=>null,addEventListener:()=>{},body:{classList:{toggle:()=>{}}}};
var pref={},localStorage={getItem:k=>pref[k]||null,setItem:(k,v)=>pref[k]=v},console={warn:print,error:print};
var setTimeout=()=>0,setInterval=()=>0,clearTimeout=()=>{},alerts=[],alert=x=>{alerts.push(String(x));print('ALERT '+x)},confirm=()=>true;
eval(readFile('questions.js'));eval(readFile('interactive-data.js'));
eval(readFile('interactive-rounds.js').replace('window.IKT_ROUNDS={install,','window.IKT_ROUND_TEST={command,correctIndex,allReady};window.IKT_ROUNDS={install,'));
eval(readFile('app.js').replace('  /* boot */',`  window.IKT_CORE_TEST={mixChoice,nextQuestion,availableQuestionTypes,prepareGame,startGame,claimTriviaPlayer,wrongTrivia,claimFamily,wrongFamily,finishGame,initialState,setBuzzerReadSeconds,setTimerSeconds,cloud,getState:()=>state,init:(mode)=>{state=initialState();state.mode=mode;state.phase='question';state.code=GAME_CODE;state.players=[{id:'p1',name:'ONE',score:0},{id:'p2',name:'TWO',score:0}];familyRoster=[{id:'p1',name:'ONE',playing:true},{id:'p2',name:'TWO',playing:true}];state.teams={f1:{name:'FAMILY ONE',score:0,members:['p1']},f2:{name:'FAMILY TWO',score:0,members:['p2']}};state.teamAssignments={p1:'f1',p2:'f2'};hostBootPending=false;startupDecision=false;prepareGame();},resolve:()=>{state.resolved=true;state.revealed=true;},hostPhaseHtml,tvHtml};return;\n  /* boot */`));
var C=window.IKT_CORE_TEST,R=window.IKT_ROUND_TEST,doc=null;
const copy=x=>JSON.parse(JSON.stringify(x));
const check=(x,m)=>{if(!x)throw Error(m)};
C.cloud.enabled=true;C.cloud.save=async()=>{};
const ref={set:async d=>{doc=copy(d)},onSnapshot:()=>()=>{}};
C.cloud.gameDoc=()=>ref;C.cloud.db={runTransaction:async fn=>fn({get:async()=>({data:()=>copy(doc)}),update:(_,d)=>{doc={...doc,...copy(d)}}})};
async function complete(){
 const s=C.getState();
 if(s.phase==='question'){C.resolve();return;}
 const r=s.interactiveRound;
 check(r.type==='all','correct type');
 if(r.stage==='preview')await R.command('open',{points:3});
 check(r.stage==='readQuestion'&&!doc.open&&r.deadline-Date.now()>4500,'5 second reading period');
 await R.command('choices');check(r.stage==='readChoices'&&!doc.open&&r.deadline-Date.now()>2500,'3 seconds before phones');
 await R.command('begin');check(doc.open&&r.deadline===0&&r.stage==='open','untimed gate, no opening countdown');
 const ids=Object.keys(r.groups);ids.forEach((g,i)=>doc.entries[g]={value:R.correctIndex(r),pid:i?'p2':'p1',order:i+1});
 await R.command('close');check(r.stage==='revealed','all play reveal');r.awardEnd=0;
}
(async()=>{
 C.init('trivia');let s=C.getState();check(s.mixHistory.join(',')==='trivia','starts with trivia');const first=s.currentQuestion.id;C.resolve();
 for(let i=1;i<10;i++){await C.nextQuestion();await complete();}
 s=C.getState();check(s.mixHistory.filter(x=>x==='all').length===4,'40 percent All Play');check(s.mixHistory.filter(x=>x==='trivia').length===6,'60 percent trivia');check(s.players.every(p=>p.score===12),'scores carried between types');check(new Set(s.testSeen).size===s.testSeen.length,'no repeats');print('PASS automatic 60/40 mix and shared scores');
 await C.nextQuestion('all');await complete();const a=s.interactiveRound.index;check(!s.interactiveRound.showRules,'repeat instructions brief');await C.nextQuestion('more');check(s.interactiveRound.index!==a,'more like this new question');check(s.interactiveRound.stage==='readQuestion'&&!s.interactiveRound.showRules&&!C.tvHtml(s,false).includes('HOW TO PLAY'),'more starts directly');await complete();await C.nextQuestion('trivia');check(s.phase==='question'&&s.currentQuestion.id!==first,'choose trivia');C.resolve();print('PASS manual choose, more like this, reminder toggle');
 for(let i=0;i<32;i++){await C.nextQuestion('trivia');C.resolve();}
 check(s.questionIndex>=30&&s.phase==='question','no automatic 20/30 cutoff');await C.finishGame();check(s.phase==='final','Host end');print('PASS no question-count ending, Host end');
 C.init('showdown');s=C.getState();C.resolve();await C.nextQuestion('all');check(C.hostPhaseHtml().includes('game-grid with-buzzer-sidebar'),'shared three-column host');check(!C.hostPhaseHtml().includes('HOW TO PLAY'),'Host has no instructions');check(C.tvHtml(s,false).includes('HOW TO PLAY'),'instructions visible on TV');check(C.tvHtml(s,false).includes('Choose your answer or select PASS.')&&!C.tvHtml(s,false).includes('The answer appears when'),'short instructions');check(C.tvHtml(s,false).includes('tv-question-layout'),'shared TV layout');await complete();check(s.teams.f1.score===3&&s.teams.f2.score===3,'Family shared points');print('PASS Family shared layout and scores');
 await C.setTimerSeconds(45);await C.setBuzzerReadSeconds(7);C.init('showdown');check(C.getState().familyTimerSeconds===45&&C.getState().buzzerReadSeconds===7,'saved timers');print('PASS saved timer preferences');
 C.init('trivia');s=C.getState();s.phase='lobby';await C.startGame();check(s.phase==='question'&&s.gameStartAtMs===null,'no start-game countdown');
 s.buzzOrder=[{playerId:'p1',playerName:'ONE'},{playerId:'p2',playerName:'TWO'}];await C.claimTriviaPlayer('p1');check(!C.hostPhaseHtml().includes('nulls'),'no null timer');await C.wrongTrivia();check(s.activePlayer==='p2'&&s.answerStartsAtMs-s.wrongFlashUntilMs===3000,'wrong then 3 second next announcement');check(C.tvHtml(s,false).includes("TWO — YOU'RE NEXT")&&C.tvHtml(s,false).includes('data-wrong-flash-until'),'wrong X and next player');print('PASS game starts immediately; wrong X and next player timing');
 check(!alerts.length,'No unexpected errors');print('UNIFIED FOUNDATION TESTS PASSED');
})().catch(e=>print('FAIL '+e.stack+' '+e.message));

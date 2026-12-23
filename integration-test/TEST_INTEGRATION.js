/* Run in JavaScriptCore, without a network or real Firebase. */
var window={}, document={querySelectorAll:()=>[]}, alerts=[];
var alert=x=>{alerts.push(String(x));print("ALERT "+x)},setInterval=()=>0;
eval(readFile("interactive-data.js"));
eval(readFile("interactive-rounds.js").replace("window.IKT_ROUNDS={install,","window.IKT_TEST={start,command,tick,awardEntries,roundQuestion,correctIndex};window.IKT_ROUNDS={install,"));
var doc=null, changes=0, s;
var clone=o=>JSON.parse(JSON.stringify(o));
const ref={set:async d=>{doc=clone(d)},onSnapshot:()=>()=>{},};
const cloud={enabled:true,gameDoc:()=>ref,db:{runTransaction:async fn=>fn({get:async()=>({data:()=>clone(doc)}),update:(_,d)=>{doc={...doc,...clone(d)}}})}};
const check=(b,m)=>{if(!b)throw Error(m)};
const reset=(mode='trivia')=>{s={phase:'question',resolved:true,revealed:true,mode,players:[{id:'p1',name:'ONE',score:20},{id:'p2',name:'TWO',score:10}],teams:{f1:{name:'FAMILY ONE',score:20,members:['ONE','THREE']},f2:{name:'FAMILY TWO',score:10,members:['TWO']}},teamAssignments:{p1:'f1',p3:'f1',p2:'f2'}};};
window.IKT_ROUNDS.install({cloud,gameCode:'TEST',view:'host',getState:()=>s,sync:async()=>{changes++},renderHost:()=>{},esc:x=>String(x),uid:()=>String(changes),cancelBuzz:()=>{},timerSeconds:()=>15});
const {start,command,roundQuestion,correctIndex}=window.IKT_TEST;
const put=(g,v,pid='p1',order=1)=>{doc.entries[g]={value:v,pid,order}};
const run=async()=>{
for(const t of ['all','odd','truth','believe','leader','price','closest']){
 reset();await start(t);await command('open');const r=s.interactiveRound;const val=t==='price'||t==='closest'?roundQuestion(r)[4]:correctIndex(r);put('p1',val);put('p2',val,'p2',2);await command('close');if(t==='price'||t==='closest')await command('guesses');await command('reveal');check(r.stage==='revealed',t+' reveal');check(s.players[0].score>20&&s.players[1].score>10,t+' score');check(window.IKT_ROUNDS.tvHtml(s).length>100,t+' TV');await command('return');check(s.phase==='question',t+' return');print('PASS '+t);
}
reset();await start('wager');await command('open');put('p1',5);put('p2',2,'p2',2);await command('close');let r=s.interactiveRound;r.stage='answering';await command('wrong');check(s.players[0].score===15&&r.active==='p2','wager wrong');r.stage='answering';await command('correct');await command('reveal');check(s.players[1].score===12&&r.stage==='revealed','wager correct');print('PASS wager');
reset();await start('phrase');await command('open');put('p1','BUZZ');await command('close');r=s.interactiveRound;put('p1','Z');await command('letter');check(r.stage==='retry','missing letter must end turn');await command('open');put('p1','BUZZ');await command('close');put('p1','G');await command('letter');check(r.stage==='answering','matching letter must permit solve');await command('correct');check(r.stage==='revealed','phrase complete');print('PASS phrase');
reset();await start('progressive');await command('open');put('p1','BUZZ');await command('close');r=s.interactiveRound;r.stage='answering';await command('wrong');check(r.locked.includes('p1'),'progressive lock');await command('nextclue');await command('open');put('p2','BUZZ','p2');await command('close');r.stage='answering';await command('correct');check(s.players[1].score===13,'progressive scoring');print('PASS progressive');
reset('showdown');await start('popular');await command('open');put('f1','BUZZ');await command('close');r=s.interactiveRound;r.stage='answering';await command('hit',0);check(s.teams.f1.score===25,'popular score');for(let i=0;i<3;i++){await command('open');put('f1','BUZZ');await command('close');r.stage='answering';await command('wrong');}check(r.locked.includes('f1'),'three strikes lock');print('PASS popular');
reset();await start('beat');await command('open');put('p1','BUZZ');await command('close');r=s.interactiveRound;check(r.stage==='age','age selection');await command('age','18–25');r.stage='answering';await command('correct');await command('endturn');check(s.players[0].score===21&&r.stage==='revealed','beat score');print('PASS beat');
reset('showdown');await start('word');await command('open','f1');put('f1','BUZZ','p3');await command('close');r=s.interactiveRound;check(r.clueGiver==='p3','clue giver');await command('startclock');await command('correct');await command('wrong');await command('endturn');check(s.teams.f1.score===21&&r.stage==='revealed','word scoring');print('PASS word');
reset();await start('ladder');await command('open');put('p1','BUZZ');await command('close');r=s.interactiveRound;await command('age','all ages');r.stage='answering';r.gate++;doc.roundId=r.id;doc.gate=r.gate;doc.open=true;await command('correct');check(r.stage==='decision','ladder decision');await command('continue');check(r.level===2,'ladder level');await command('correct');await command('bank');check(s.players[0].score===23&&r.stage==='revealed','ladder bank');print('PASS ladder');
check(!alerts.length,'Unexpected alerts: '+alerts.join(';'));print('ALL 14 ROUND TRANSITION TESTS PASSED');
};
run().catch(e=>{print('FAIL '+e.stack);});

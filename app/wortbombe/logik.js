// Spielregeln der Wortbombe, ohne Anzeige und ohne Datenbank.
// Jede Aktion bekommt den alten Spielstand und liefert den neuen, oder null, wenn sie nicht (mehr) gilt.
// Online läuft jede Aktion in einer Firestore-Transaktion. So kann die Bombe nur einmal platzen.
(function(root){
const DEF={kissen:3,tempo:'normal',stufe:'mix',arten:'beginnt enthaelt endet ohne lang genau rahmen beide thema mix'};
// von/bis: zufällige Brenndauer in Sekunden, min: so viel Zeit hat jeder mindestens, sobald er die Bombe bekommt
const TEMPO={ruhig:{von:25,bis:75,min:9},normal:{von:15,bis:55,min:6},flott:{von:8,bis:35,min:4}};
const PAUSE=5000,START=4000,KULANZ=1200;
const fold=s=>String(s||'').normalize('NFC').toLowerCase().trim();
const schluessel=s=>fold(s).replace(/ß/g,'ss').replace(/[^a-z0-9äöüéèáàâêçñóíë]/g,'');
const wuerfel=(a,rnd)=>a[Math.floor(rnd()*a.length)];

// ---- Aufgaben: {a:Art, t:Wert}
// Jede Lobby mischt alle Aufgaben einmal durch (g.saat) und zieht sie der Reihe nach, je Art und Stufe ein Stapel (g.stapel).
// So kommt keine Aufgabe zweimal, bis der Stapel leer ist, auch nicht in einem neuen Spiel.
function zufall(saat){let a=saat>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const gemischt={};
function karte(A,saat,a,s,n){
  const l=A[a][s],runde=Math.floor(n/l.length),k=[saat,a,s,runde].join();
  if(!gemischt[k]){let h=saat+runde*7919+s*104729;for(const c of a)h=Math.imul(h,31)+c.charCodeAt(0)|0;const z=zufall(h),o=l.slice();for(let i=o.length-1;i>0;i--){const j=Math.floor(z()*(i+1));[o[i],o[j]]=[o[j],o[i]]}gemischt[k]=o}
  return gemischt[k][n%l.length];
}
// Kennzeichen, an denen man ähnliche Aufgaben erkennt: dasselbe Thema oder dieselben Buchstaben
function spur(f){
  if(f.a==='mix'){const[t,b]=f.t.split('|');return[t,b.toLowerCase()]}
  if(WB_TH(f))return[f.t];
  return f.a==='beide'||f.a==='rahmen'?[f.t[0],f.t[1]]:f.a==='ohne'||f.a==='genau'?[f.t[0]]:[f.t];
}
const aehnlich=(x,y)=>spur(x).some(p=>spur(y).some(q=>p===q||(!WB_TH(x)&&!WB_TH(y)&&(p.startsWith(q)||q.startsWith(p)||(Math.min(p.length,q.length)>1&&(p.includes(q)||q.includes(p)))))));
const WB_TH=f=>f.a==='thema'||f.a==='eigen';
function neueAufgabe(g,A,rnd){
  // Etwa jede dritte Aufgabe ist eine eigene, solange welche übrig sind. Keine kommt zweimal, und nie zwei direkt nacheinander
  const eig=(g.eigene||[]).filter(t=>!(g.eigWeg||[]).includes(t)),vor=(g.alt||[]).slice(-1)[0];
  if(eig.length&&!(vor&&vor.a==='eigen')&&rnd()<.45){const t=wuerfel(eig,rnd);g.eigWeg=[...(g.eigWeg||[]),t];return{a:'eigen',t}}
  const arten=g.set.arten.split(' ').filter(a=>A[a]),alt=g.alt||[],st=g.stapel=g.stapel||{};
  const fest={leicht:0,normal:1,schwer:2}[g.set.stufe],stufen=fest===undefined?[0,1,2]:[fest];
  let faecher=[];for(const a of arten)for(const s of stufen)if(A[a][s].length)faecher.push([a,s]);
  if(!faecher.length)for(const a of arten)for(const s of[0,1,2])if(A[a][s].length)faecher.push([a,s]);
  // Leere Stapel ruhen, bis alle leer sind
  const runde=([a,s])=>Math.floor((st[a+s]||0)/A[a][s].length),min=Math.min(...faecher.map(runde));
  faecher=faecher.filter(f=>runde(f)===min);
  const letzte=alt.slice(-Math.min(2,new Set(faecher.map(f=>f[0])).size-1||0)).map(f=>f.a);
  const nimm=(a,s)=>{const f={a,t:karte(A,g.saat||1,a,s,st[a+s]||0)};return f};
  let wahl=null;
  for(let v=0;v<80&&!wahl;v++){
    const s=wuerfel(fest===undefined?[0,0,0,0,0,1,1,1,1,2]:stufen,rnd),frei=faecher.filter(f=>f[1]===s&&(v>40||!letzte.includes(f[0])));
    if(!frei.length)continue;const[a]=wuerfel(frei,rnd),f=nimm(a,s);
    if(v<70&&alt.slice(-5).some(x=>aehnlich(x,f)))continue;
    wahl=[a,s];
  }
  const[a,s]=wahl||wuerfel(faecher,rnd),f=nimm(a,s);st[a+s]=(st[a+s]||0)+1;
  return f;
}
function text(f){
  const G=s=>s.toUpperCase().replace(/ß/gi,'ß');
  switch(f.a){
    case'beginnt':return{vor:'Ein Wort, das beginnt mit',gross:G(f.t)+'\u00a0…'};
    case'enthaelt':return{vor:'Ein Wort, in dem das vorkommt',gross:'…\u00a0'+G(f.t)+'\u00a0…'};
    case'endet':return{vor:'Ein Wort, das endet auf',gross:'…\u00a0'+G(f.t)};
    case'ohne':return{vor:'Ein Wort mit '+G(f.t[0])+' am Anfang, aber',gross:'ohne\u00a0'+G(f.t[1])};
    case'lang':return{vor:'Mindestens 8 Buchstaben, beginnt mit',gross:G(f.t)+'\u00a0…'};
    case'genau':return{vor:'Ein Wort mit genau '+f.t[1]+' Buchstaben, beginnt mit',gross:G(f.t[0])+'\u00a0…'};
    case'rahmen':return{vor:'Ein Wort mit diesem Anfang und Ende',gross:G(f.t[0])+'\u00a0…\u00a0'+G(f.t[1])};
    case'beide':return{vor:'Ein Wort, in dem beides vorkommt',gross:G(f.t[0])+'\u00a0und\u00a0'+G(f.t[1])};
    case'mix':{const[t,b]=f.t.split('|');return{vor:t+' mit',gross:b}}
    default:return{vor:f.a==='eigen'?'Eure eigene Aufgabe':'Nenne etwas Passendes',gross:f.t,thema:true};
  }
}
// Bei Themen kann das Programm nicht nachschlagen, da entscheiden die Mitspieler.
const frei=f=>f.a==='thema'||f.a==='mix'||f.a==='eigen';
// Liefert null, wenn das Wort zur Aufgabe passt, sonst den Grund.
function passt(f,wort){
  const w=fold(wort),n=schluessel(wort);
  const hat=(x,wo)=>[w,n].some(s=>{const y=s===n?x.replace(/ß/g,'ss'):x;return wo==='a'?s.startsWith(y):wo==='e'?s.endsWith(y):s.includes(y)});
  if(n.length<2)return'Das ist zu kurz.';
  if(!frei(f)&&/[\s\d]/.test(w))return'Bitte nur ein einzelnes Wort.';
  const T=String(f.t).toUpperCase();
  switch(f.a){
    case'beginnt':return hat(f.t,'a')?null:'Das Wort muss mit '+T+' anfangen.';
    case'enthaelt':return hat(f.t)?null:T+' kommt darin nicht vor.';
    case'endet':return hat(f.t,'e')?null:'Das Wort muss auf '+T+' enden.';
    case'ohne':return!hat(f.t[0],'a')?'Das Wort muss mit '+T[0]+' anfangen.':w.includes(f.t[1])?'Darin steckt ein '+T[1]+'.':null;
    case'lang':return!hat(f.t,'a')?'Das Wort muss mit '+T+' anfangen.':[...w].length<8?'Es braucht mindestens 8 Buchstaben.':null;
    case'genau':return!hat(f.t[0],'a')?'Das Wort muss mit '+T[0]+' anfangen.':[...w].length!==+f.t[1]?'Das sind '+[...w].length+' Buchstaben, nicht '+f.t[1]+'.':null;
    case'rahmen':return!hat(f.t[0],'a')?'Das Wort muss mit '+T[0]+' anfangen.':!hat(f.t[1],'e')?'Das Wort muss auf '+T[1]+' enden.':null;
    case'beide':return hat(f.t[0])&&hat(f.t[1])?null:'Es müssen '+T[0]+' und '+T[1]+' vorkommen.';
    case'mix':{const b=f.t.split('|')[1].toLowerCase();return w[0]===b||({a:'ä',o:'ö',u:'ü'})[b]===w[0]?null:'Es muss mit '+b.toUpperCase()+' anfangen.'}
    default:return null;
  }
}

// ---- Extras: höchstens eins besitzen, höchstens eins pro Runde einsetzen (Runde = neue Bombe bis Knall), nur wenn man dran ist.
// Man bekommt eins nach drei geschafften Wörtern in Folge oder als Trost nach einem verlorenen Leben.
const EXTRAS={
  retour:{n:'Zurückwerfen',t:'Die Bombe fliegt sofort zum Spieler vor dir zurück.'},
  sprung:{n:'Weiterspringen',t:'Du suchst aus, wer die Bombe nach deinem Wort bekommt.'},
  schnell:{n:'Schnellzünder',t:'Nach deinem Wort brennt die Bombe schneller. Wie viel, weiß niemand.'},
  neu:{n:'Neue Aufgabe',t:'Du tauschst deine Aufgabe sofort gegen eine andere.'},
  doppel:{n:'Doppelwort',t:'Der Nächste muss zwei Wörter nennen.'}};
// ---- Spielstand
const neu=(host,now,set)=>({spiel:'wortbombe',created:now,host,gameNo:1,set:Object.assign({},DEF,set),status:'lobby',saat:1+Math.floor(Math.random()*2e9),stapel:{},reihe:[],k:{},zug:0,siege:{}});
const lebt=(g,p)=>(g.k[p]||0)>0;
const lebende=g=>g.reihe.filter(p=>lebt(g,p));
function naechster(g,von,da){
  const n=g.reihe.length,i=g.reihe.indexOf(von);
  for(const ok of[p=>lebt(g,p)&&da(p),p=>lebt(g,p)])for(let s=1;s<=n;s++){const p=g.reihe[(i+s+n)%n];if(p!==von&&ok(p))return p}
  return von;
}
// da(p): ist der Spieler gerade verbunden? rnd: Zufall 0..1, x: Angaben zur Aktion, A: Aufgaben
function zug(alt,art,x,{now,A,da=()=>true,rnd=Math.random}){
  const g=JSON.parse(JSON.stringify(alt)),T=TEMPO[g.set.tempo]||TEMPO.normal;
  const aufgabe=()=>{g.auf=neueAufgabe(g,A,rnd);g.alt=[...(g.alt||[]),g.auf].slice(-6)};
  const zuende=()=>{const[l]=lebende(g);g.status='end';g.sieger=l||'';if(l)g.siege[l]=(g.siege[l]||0)+1;return g};
  const zuendschnur=ab=>{g.ab=ab;g.scharf=null;g.rest=1;g.erst='';g.genutzt={};g.platzt=Math.round(ab+(T.von+rnd()*(T.bis-T.von))*1000);g.frist=Math.max(g.platzt,ab+T.min*1000);aufgabe()};
  const weiter=(p,zwei)=>{g.zug++;g.hat=p;g.scharf=null;g.rest=zwei?2:1;g.erst='';g.ab=now+300;g.frist=Math.max(g.platzt,g.ab+T.min*(zwei?1.6:1)*1000);aufgabe()};
  const schenke=p=>{g.folge[p]=0;if(g.ex[p])return;const l=Object.keys(EXTRAS).filter(k=>k!=='sprung'||lebende(g).length>2);g.ex[p]=wuerfel(l,rnd)};
  const laeuft=g.status==='play'&&!g.pause;
  switch(art){
    case'start':{
      if(g.status==='play'||x.spieler.length<2)return null;
      if(g.status==='end')g.gameNo++;
      g.status='play';g.reihe=x.spieler.slice();g.k={};g.reihe.forEach(p=>g.k[p]=g.set.kissen);
      g.benutzt=[];g.best={};g.anzahl={};g.ex={};g.folge={};g.raus=[];g.zug++;g.hat=wuerfel(g.reihe,rnd);g.von='';g.sieger='';g.pause=0;g.letzt={art:'start'};
      zuendschnur(now+START);return g}
    case'wort':{
      if(!laeuft||g.zug!==x.zug||g.hat!==x.von||now<g.ab-500||now>g.frist+KULANZ)return null;
      const s=schluessel(x.wort);
      if(s){
        if(g.benutzt.includes(s))return null;
        g.benutzt.push(s);
        if(!frei(g.auf)&&!x.ehre&&[...x.wort].length>[...((g.best||{}).w||'')].length)g.best={w:x.wort,p:x.von};
      }else return null;
      if(g.rest>1){g.rest--;g.erst=x.wort;return g} // Doppelwort: das zweite fehlt noch
      g.anzahl[x.von]=(g.anzahl[x.von]||0)+1;g.folge[x.von]=(g.folge[x.von]||0)+1;if(g.folge[x.von]>=3)schenke(x.von);
      const e=g.scharf||{};if(e.a==='schnell')g.platzt=Math.round(now+Math.max(0,g.platzt-now)*(.15+rnd()*.55));
      g.letzt={art:'wort',p:x.von,w:(g.erst?g.erst+' und ':'')+x.wort,mit:e.a||'',ehre:!!x.ehre,auf:g.auf,zug:g.zug};
      g.von=x.von;weiter(e.a==='sprung'&&lebt(g,e.ziel)&&e.ziel!==x.von?e.ziel:naechster(g,x.von,da),e.a==='doppel');return g}
    case'extra':{
      const e=g.ex&&g.ex[x.von];if(!laeuft||g.zug!==x.zug||g.hat!==x.von||!e||e!==x.a||g.genutzt[x.von]||now<g.ab-500||now>g.frist+KULANZ)return null;
      if(e==='sprung'&&(!lebt(g,x.ziel)||x.ziel===x.von))return null;
      delete g.ex[x.von];g.genutzt[x.von]=1;
      if(e==='neu'){g.rest=Math.max(1,g.rest);aufgabe();g.letzt={art:'extra',a:e,p:x.von};g.tausch=(g.tausch||0)+1}
      else if(e==='retour'){
        let z=g.von;if(!z||!lebt(g,z)||z===x.von){const r=g.reihe,i=r.indexOf(x.von);for(let s=1;s<r.length;s++){const p=r[(i-s+r.length)%r.length];if(lebt(g,p)){z=p;break}}}
        g.letzt={art:'extra',a:e,p:x.von,ziel:z};g.von=x.von;weiter(z)}
      else g.scharf={a:e,ziel:x.ziel||''};
      return g}
    case'quatsch':{ // Die anderen lassen das letzte Wort nicht gelten: Bombe zurück
      const l=g.letzt;if(!laeuft||g.zug!==x.zug||!l||l.art!=='wort'||!lebt(g,l.p))return null;
      g.anzahl[l.p]=Math.max(0,(g.anzahl[l.p]||1)-1);g.folge[l.p]=0;if(g.best&&g.best.p===l.p&&g.best.w===l.w)g.best={};
      g.letzt={art:'quatsch',p:l.p,w:l.w};weiter(l.p);return g}
    case'bumm':{
      if(!laeuft||g.zug!==x.zug||now<=g.frist+KULANZ-200)return null;
      const p=g.hat;g.k[p]--;g.folge[p]=0;g.letzt={art:'bumm',p,auf:g.auf,zug:g.zug};g.von='';g.zug++;
      if(g.k[p]<=0)g.raus.push(p);
      if(lebende(g).length<2)return zuende();
      if(lebt(g,p))schenke(p);
      g.hat=naechster(g,p,da);zuendschnur(now+PAUSE);return g}
    case'raus':{
      const i=g.reihe.indexOf(x.p);if(i<0||g.status!=='play')return null;
      const n=g.hat===x.p?naechster(g,x.p,da):null;g.k[x.p]=0;
      if(lebende(g).length<2)return zuende();
      if(n){g.letzt={art:'raus',p:x.p};g.von='';weiter(n)}
      return g}
    case'tausch':{ // Gleicher Spieler, neues Gerät
      const m=p=>p===x.alt?x.neu:p;
      g.reihe=g.reihe.map(m);g.raus=(g.raus||[]).map(m);
      for(const o of[g.k,g.siege,g.anzahl||{},g.ex||{},g.folge||{},g.genutzt||{}])if(x.alt in o){o[x.neu]=o[x.alt];delete o[x.alt]}
      for(const f of['hat','von','host','sieger'])if(g[f])g[f]=m(g[f]);
      if(g.letzt&&g.letzt.p)g.letzt.p=m(g.letzt.p);if(g.best&&g.best.p)g.best.p=m(g.best.p);if(g.scharf&&g.scharf.ziel)g.scharf.ziel=m(g.scharf.ziel);return g}
    case'pause':if(!laeuft)return null;g.pause=now;return g;
    case'weiter':{
      if(!g.pause)return null;
      const d=Math.max(0,now-g.pause)+2500;g.ab=Math.max(g.ab+d,now+2500);g.platzt+=d;g.frist+=d;g.pause=0;return g}
    case'set':if(g.status==='play')return null;Object.assign(g.set,x);return g;
    case'eigen':{ // eigene Aufgaben dazu oder weg, jeder in der Lobby darf welche beisteuern
      if(g.status==='play')return null;let l=g.eigene||[];
      for(const t of x.dazu||[]){const n=String(t).replace(/\s+/g,' ').trim().slice(0,60);if(n.length>2&&l.length<100&&!l.some(y=>fold(y)===fold(n)))l=[...l,n]}
      if(x.weg)l=l.filter(t=>t!==x.weg);g.eigene=l;return g}
    case'host':if(g.host!==x.alt)return null;g.host=x.p;return g;
    case'lobby':if(g.status==='lobby')return null;g.gameNo++;g.status='lobby';g.pause=0;return g;
  }
  return null;
}

// ---- Wörterbuch: alphabetisch in Blöcken zu 32, gemeinsame Wortanfänge gekürzt (A=0, B=1, ... gleiche Buchstaben)
function woerterbuch(roh){
  const B=roh.split('\n');
  const kopf=b=>{const m=b.search(/[A-Z]/);return m<0?b:b.slice(0,m)};
  const hat=w=>{
    let a=0,z=B.length-1;
    while(a<z){const m=(a+z+1)>>1;if(kopf(B[m])<=w)a=m;else z=m-1}
    const t=B[a].split(/([A-Z])/);let p=t[0];if(p===w)return true;
    for(let i=1;i<t.length;i+=2){p=p.slice(0,t[i].charCodeAt(0)-65)+t[i+1];if(p===w)return true}
    return false;
  };
  const formen=w=>{const s=new Set([w]);
    if(w.includes('ss'))s.add(w.replace(/ss/g,'ß')).add(w.replace('ss','ß'));
    if(/[aou]e/.test(w))s.add(w.replace(/ae/g,'ä').replace(/oe/g,'ö').replace(/ue/g,'ü'));
    return[...s]};
  const kennt=w=>formen(w).some(hat);
  // Auch zusammengesetzte Wörter gelten, wenn beide Teile bekannt sind: Apfel+Kuchen, Geburtstag+s+Torte
  const gilt=wort=>{
    const w=fold(wort).replace(/[-'’]/g,'');if(!w)return false;if(kennt(w))return true;
    for(let i=4;i<=w.length-4;i++){const h=w.slice(i);if(!kennt(h))continue;const v=w.slice(0,i);
      if(kennt(v)||(v.length>4&&v.endsWith('s')&&kennt(v.slice(0,-1))))return true}
    return false;
  };
  return{gilt};
}
root.WB={EXTRAS,aehnlich,DEF,TEMPO,KULANZ,neu,zug,naechster,text,passt,frei,schluessel,fold,woerterbuch,lebt,lebende};
if(typeof module!=='undefined')module.exports=root.WB;
})(typeof window!=='undefined'?window:globalThis);


(function(){
const RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const G = window.gsap && !RM ? window.gsap : null;
const PHONE = document.documentElement.classList.contains('phone');
if (G && window.ScrollTrigger) G.registerPlugin(ScrollTrigger);
const $ = (s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const inr = n => '₹' + Number(n).toLocaleString('en-IN');
const NS='http://www.w3.org/2000/svg';
const el=(tag,attrs={},parent)=>{const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);if(parent)parent.appendChild(e);return e;};

/* ---------- photos ---------- */
const P = {
  'sg-1':['Exhibitors and visitors in the Service Provider Gallery',''],
  'sg-2':['Exhibitors and visitors in the Service Provider Gallery',''],
  'sg-3':['Exhibitors and visitors in the Service Provider Gallery',''],
  'sg-4':['Exhibitors and visitors in the Service Provider Gallery',''],
  'sg-5':['Exhibitors and visitors in the Service Provider Gallery',''],
  'sg-6':['Exhibitors and visitors in the Service Provider Gallery',''],
  'sg-7':['Exhibitors and visitors in the Service Provider Gallery',''],
  'sg-8':['Exhibitors and visitors in the Service Provider Gallery',''],
  'ball-1':['A full ballroom during a session',''],
  'ball-2':['The opening address from the main stage',''],
  'ball-3':['Delegates at their table in the ballroom',''],
  'spg-1':['Retailers at the Atmosphere booth',''],
  'spg-2':['Delegates walking the Service Provider Gallery',''],
  'spg-3':['A live demonstration at the onebeat booth',''],
  'carpet-1':['Delegates on the red carpet',''],
  'carpet-2':['Delegates at the partner wall',''],
  'carpet-3':['A group on the red carpet',''],
  'reg-1':['Delegates at the registration desk',''],
  'reg-2':['Delegates collecting their badges at registration',''],
  'fan-iig':['Two exhibitors smiling at their booth',''],
  'venue-hotel':['Grand Hyatt Mumbai, the venue (photo: Hyatt)',''],
  'day-passes':['An exhibitor pass going into its holder at the registration desk',''],
  'day-crowd':['Delegates filling every seat at the Forum tables',''],
  'stage-panel-wide':['A panel discussion on the main stage',''],
  'seat-1':['Delegates at their tables in the ballroom',''],
  'seat-2':['Delegates at their tables in the ballroom',''],
  'seat-3':['Delegates at their tables in the ballroom',''],
  'seat-4':['Delegates at their tables in the ballroom',''],
  'seat-5':['Delegates at their tables in the ballroom',''],
  'seat-6':['Delegates at their tables in the ballroom',''],
  'seat-7':['Delegates at their tables in the ballroom',''],
  'seat-8':['Delegates at their tables in the ballroom',''],
  'fan-gia':['An exhibitor smiling with a visitor at a booth',''],
  'fan-smile':['A visitor laughing with exhibitors at a booth',''],
  'cat-01':['RJIF 2026 catalogue, page 1 of 25',''],
  'cat-02':['RJIF 2026 catalogue, page 2 of 25',''],
  'cat-03':['RJIF 2026 catalogue, page 3 of 25',''],
  'cat-04':['RJIF 2026 catalogue, page 4 of 25',''],
  'cat-05':['RJIF 2026 catalogue, page 5 of 25',''],
  'cat-06':['RJIF 2026 catalogue, page 6 of 25',''],
  'cat-07':['RJIF 2026 catalogue, page 7 of 25',''],
  'cat-08':['RJIF 2026 catalogue, page 8 of 25',''],
  'cat-09':['RJIF 2026 catalogue, page 9 of 25',''],
  'cat-10':['RJIF 2026 catalogue, page 10 of 25',''],
  'cat-11':['RJIF 2026 catalogue, page 11 of 25',''],
  'cat-12':['RJIF 2026 catalogue, page 12 of 25',''],
  'cat-13':['RJIF 2026 catalogue, page 13 of 25',''],
  'cat-14':['RJIF 2026 catalogue, page 14 of 25',''],
  'cat-15':['RJIF 2026 catalogue, page 15 of 25',''],
  'cat-16':['RJIF 2026 catalogue, page 16 of 25',''],
  'cat-17':['RJIF 2026 catalogue, page 17 of 25',''],
  'cat-18':['RJIF 2026 catalogue, page 18 of 25',''],
  'cat-19':['RJIF 2026 catalogue, page 19 of 25',''],
  'cat-20':['RJIF 2026 catalogue, page 20 of 25',''],
  'cat-21':['RJIF 2026 catalogue, page 21 of 25',''],
  'cat-22':['RJIF 2026 catalogue, page 22 of 25',''],
  'cat-23':['RJIF 2026 catalogue, page 23 of 25',''],
  'cat-24':['RJIF 2026 catalogue, page 24 of 25',''],
  'cat-25':['RJIF 2026 catalogue, page 25 of 25',''],
  'hero-crowd':['A full ballroom at RJIF 2026',''],
  'why-handshake':['Two delegates shaking hands',''],
  'why-friends':['A group of delegates smiling together',''],
  'why-group':['A large group at the Forum wall',''],
  'booth-a':['An exhibitor team at their booth',''],
  'booth-b':['Visitors talking at an exhibitor booth',''],
  'booth-c':['Two exhibitors at their booth',''],
  'setup-booth':['Exhibitors ready at their booth',''],
  'day-registration':['Delegates collecting badges at registration',''],
  'day-session':['Delegates in the ballroom during a session',''],
  'day-break':['Delegates chatting over tea',''],
  'venue-arrival':['Delegates arriving at the venue',''],
  'venue-ballroom':['The Grand Ballroom during the Forum',''],
  'venue-tables':['Round tables in the ballroom',''],
  'z-stage':['A speaker on the main stage',''],
  'z-seating':['Delegates seated in the ballroom',''],
  'z-registration':['The registration desk in the ballroom lobby',''],
  'z-carpet-1':['Two delegates at the partner wall',''],
  'z-carpet-2':['Delegates laughing at the partner wall',''],
  'z-photo-1':['Four delegates at the photo op',''],
  'z-photo-2':['A group at the photo op',''],
  'z-tea':['Delegates talking over coffee',''],
  'z-bar-1':['Delegates laughing together',''],
  'z-bar-2':['Two delegates in conversation',''],
  'z-pfa-1':['Visitors at a booth in the pre-function area',''],
  'z-pfa-2':['Visitors gathered at a booth',''],
  'pb-ball-1':['Conversations around a ballroom booth',''],
  'pb-ball-2':['Three exhibitors on the floor',''],
  'pb-pf-1':['An exhibitor team at a pre-function booth',''],
  'pb-pf-2':['Two exhibitors smiling at their booth',''],
  'g-1':['Delegates at the Forum wall',''],
  'g-2':['Four delegates at the Forum wall',''],
  'g-3':['Two delegates on the red carpet',''],
  'g-4':['Delegates at the Forum wall',''],
  'g-5':['Three delegates at the Forum wall','']
};
const src=k=>`m_${k}.jpg`, full=k=>`m_${k}.jpg`, thumb=k=>`t_${k}.jpg`;

/* ---------- lightbox ---------- */
let lbList=[], lbI=0, lbTitle='';
function openLB(title,list,i=0){lbList=list;lbI=i;lbTitle=title;$('#lbTitle').textContent=title;
  const s=$('#lbStrip');s.innerHTML='';
  list.forEach((k,j)=>{const b=document.createElement('button');b.type='button';b.innerHTML=`<img src="${thumb(k)}" alt="" loading="lazy" decoding="async">`;b.setAttribute('aria-label',P[k][0]);b.onclick=()=>showLB(j);s.appendChild(b);});
  openOverlay('#lbWrap');showLB(i,true);}
function showLB(i,first){lbI=(i+lbList.length)%lbList.length;const k=lbList[lbI];const img=$('#lbImg');
  const set=()=>{img.src=full(k);img.alt=P[k][0];};
  if(G&&!first){G.to(img,{opacity:0,duration:.15,onComplete:()=>{set();G.fromTo(img,{opacity:0,scale:1.03},{opacity:1,scale:1,duration:.35});}});}else{set();if(G)G.fromTo(img,{opacity:0,scale:1.04},{opacity:1,scale:1,duration:.5});}
  $$('#lbStrip button').forEach((b,j)=>b.setAttribute('aria-current',j===lbI));}
$('#lbPrev').onclick=()=>showLB(lbI-1);$('#lbNext').onclick=()=>showLB(lbI+1);

/* overlays */
let lastFocus=null;
function openOverlay(sel){lastFocus=document.activeElement;const o=$(sel);o.hidden=false;document.body.style.overflow='hidden';
  if(G)G.fromTo(o.firstElementChild,{y:24,scale:.98},{y:0,scale:1,duration:.4,ease:'power3.out'});
  const f=o.querySelector('[data-close]');f&&f.focus();}
function closeOverlay(o){o.hidden=true;document.body.style.overflow='';if(o.id==='coWrap')stopHold();lastFocus&&lastFocus.focus&&lastFocus.focus();}
$$('.overlay').forEach(o=>{o.addEventListener('click',e=>{if(e.target===o||e.target.closest('[data-close]'))closeOverlay(o);});});
document.addEventListener('keydown',e=>{const o=$$('.overlay').find(x=>!x.hidden);if(!o)return;if(e.key==='Escape')closeOverlay(o);
  if(o.id==='lbWrap'){if(e.key==='ArrowRight')showLB(lbI+1);if(e.key==='ArrowLeft')showLB(lbI-1);}});

/* ---------- gate preview ---------- */
$('#gateForm').addEventListener('submit',e=>{e.preventDefault();const v=$('#gateEmail').value.trim();
  $('#gateMsg').innerHTML=`If <b>${v.replace(/</g,'&lt;')}</b> is on our invite list, you'll receive a sign-in link shortly. On the live site, anyone not on the list will be asked to contact us.`;});

/* ---------- booth data ---------- */
const TIERS={
  blue:{name:'6 ft booth',size:'6 ft × 6 ft',area:36,price:75000,color:'var(--blue)'},
  green:{name:'8 ft booth',size:'8 ft × 6 ft',area:48,price:150000,color:'var(--green)'},
  orange:{name:'Sponsor booth',size:'8 ft wide',area:null,price:null,color:'var(--orange)',sponsor:true,flag:'Main and Associate Sponsors only'},
  purple:{name:'Associate Sponsor booth',size:'6 ft × 6 ft',area:36,price:null,color:'var(--purple)',sponsor:true,flag:'Associate Sponsors only'}
};
function boothTier(b){const t=boothTier(b);return {...t,name:b.typeName||t.name,size:b.sizeText||t.size,area:b.sizeText?null:t.area,price:b.pricePaise==null?t.price:Number(b.pricePaise)/100};}
const INCL=['Standard setup and branded backdrop','One table and two chairs','Two exhibitor passes'];
const X=x=>(x-60)*.62, Y=y=>(y-20)*.62;
const B=[];
const add=(id,t,x1,y1,x2,y2)=>B.push({id,t,x1,y1,x2,y2});
// Ballroom, column by the console
[['BR-8',70,120],['BR-7',120,160],['BR-6',160,200],['BR-5',200,245]].forEach(([id,a,b])=>add(id,'blue',810,a,838,b));
[['BR-4',245,288],['BR-3',288,330],['BR-2',330,372],['BR-1',372,414]].forEach(([id,a,b])=>add(id,'green',810,a,838,b));
// east wall
[['BR-9',70,108],['BR-10',108,148],['BR-11',148,188],['BR-12',188,230]].forEach(([id,a,b])=>add(id,'blue',1005,a,1035,b));
[['BR-13',230,272],['BR-14',272,314],['BR-15',314,356],['BR-16',356,398]].forEach(([id,a,b])=>add(id,'green',1005,a,1035,b));
// island
for(let i=0;i<7;i++){const y=120+i*38;add('BR-'+(i===0?23:24+i),'blue',892,y,918,y+38);add('BR-'+(i===0?24:23-i),'blue',918,y,944,y+38);}
// pre-function
add('PF-6','purple',380,494,427,530);add('PF-5','purple',480,494,528,530);add('PF-4','purple',528,494,576,530);
add('PF-3','orange',745,494,808,530);add('PF-2','purple',872,494,914,530);add('PF-1','purple',914,494,956,530);
add('PF-10','orange',493,605,552,645);add('PF-9','orange',650,605,708,645);add('PF-8','orange',723,605,782,645);add('PF-7','orange',797,605,856,645);

// seeded randomness so the demo looks the same on every load
let seed=27;const rnd=()=>{seed=(seed*16807)%2147483647;return (seed-1)/2147483646;};
const TOP=new Set();
// allocations from RJIF 2027 layout V1 (a | marks a line break on the map)
const NAMES={'BR-1':'Inverness','BR-2':'IRYS','BR-5':'Tanika|Tech','BR-6':'Jewel|Casa','BR-9':'Aczet','BR-11':'IIG','BR-12':'Ashlyn','BR-14':'Alpha|ERP','BR-16':'Studex',
  'BR-23':'Atmosphere','BR-24':'Atmosphere','BR-17':'V-Designs','BR-30':'V-Designs','BR-28':'Swakrit|Design','BR-29':'Swakrit|Design','BR-18':'Casadevall','BR-19':'Casadevall',
  'PF-7':'De Beers','PF-8':'World Gold|Council','PF-9':'GIA','PF-3':'IAGES'};
B.forEach(b=>{b.label=NAMES[b.id]||null;b.name=b.label?b.label.replace('|',' '):null;b.status=TIERS[b.t].sponsor?'sponsor':b.name?'booked':'available';b.views=Math.round(4+rnd()*30+(TOP.has(b.id)?22:0));b.watching=0;b.top=TOP.has(b.id);});
const byId=id=>B.find(b=>b.id===id);

function reasons(b){
  const n=+b.id.split('-')[1], r=[];
  if(b.id.startsWith('BR')){
    if(n>=1&&n<=4) r.push('Next to the main ballroom entrance. Delegates pass it every time they go in or out.','The first booths people see when they come in from the pre-function area.');
    if(n>=5&&n<=8) r.push('Along the aisle next to the AV console, which is the main walkway through the ballroom.','Visible from the seating during sessions.');
    if(n>=9&&n<=12) r.push('On the east wall, facing the stage and visible from most tables.','Room for longer demos and detailed conversations.');
    if(n>=13&&n<=16) r.push('On the east wall close to the entrance, with a steady flow of delegates through the day.','A wider 8 ft booth with more room for display.');
    if(n>=17&&n<=30){
      r.push('Island booth, open to the aisle on both sides.');
      if(n===17||n===30) r.push('At the end of the island nearest the entrance.');
      else if(n===23||n===24) r.push('At the far end of the island, with room for longer conversations.');
      else r.push('In the middle of the seating area, close to the tables.');
    }
    if(n===1||n===16) r.push('Corner booth with two open sides.');
  } else {
    if(n===1||n===2) r.push('The first booths delegates see after registration.');
    if(n===3) r.push('Opposite one of the ballroom doors, halfway along the corridor.','On the way from registration to the ballroom.');
    if(n===4||n===5) r.push("On the way to the ballroom's west doors.",'Close to the tea and coffee counter.');
    if(n===6) r.push('Next to the tea and coffee counter, where delegates gather through the day.');
    if(n===7) r.push('Next to the bar, where delegates gather for evening networking.');
    if(n===8||n===9) r.push('In the middle of the corridor, facing the ballroom doors.');
    if(n===10) r.push('Close to the tea and coffee counter and the lifts.');
    r.push('Every delegate passes through the pre-function area on the way in and out of the ballroom.');
  }
  return r.slice(0,4);
}
const zonePhotos=b=>[];

/* ---------- zones ---------- */
const ZONES={
  stage:{t:'Main stage',p:['stage-panel-wide']},
  seating:{t:'Ballroom seating',p:['z-seating','seat-1','seat-2','seat-3','seat-4','seat-5','seat-6','seat-7','seat-8']},
  registration:{t:'Registration',p:['reg-1','reg-2','z-registration']},
  carpet:{t:'Red carpet and partner wall',p:['carpet-1','carpet-2','carpet-3','z-carpet-1','z-carpet-2']},
  photo:{t:'Photo op',p:[]},
  tea:{t:'Tea and coffee',p:['z-tea']},
  bar:{t:'Bar and evening networking',p:['z-bar-1','z-bar-2']},
  gallery:{t:'The Service Provider Gallery',p:['sg-1','sg-2','sg-3','sg-4','sg-5','sg-6','sg-7','sg-8']},
  pfa:{t:'The Service Provider Gallery',p:['sg-1','sg-2','sg-3','sg-4','sg-5','sg-6','sg-7','sg-8']}
};

/* ---------- draw plan ---------- */
const svg=$('#plan');
const R=(x1,y1,x2,y2,a={},p=svg)=>el('rect',Object.assign({x:X(x1),y:Y(y1),width:X(x2)-X(x1),height:Y(y2)-Y(y1)},a),p);
const T=(x,y,txt,a={},p=svg)=>{const t=el('text',Object.assign({x:X(x),y:Y(y)},a),p);t.textContent=txt;return t;};
// rooms
R(75,60,262,650,{fill:'url(#water)',stroke:'var(--plan-wall)','stroke-width':.6,opacity:.7});
T(168,340,'BALLROOM GARDEN',{class:'room-label','text-anchor':'middle',transform:`rotate(-90 ${X(168)} ${Y(340)})`});
R(1205,30,1330,360,{fill:'url(#water)',stroke:'var(--plan-wall)','stroke-width':.6});
T(1268,195,'WATER FEATURE',{class:'room-label','text-anchor':'middle'});
R(262,490,1050,648,{fill:'var(--surface)',stroke:'var(--plan-wall)','stroke-width':.8});
R(1050,470,1505,648,{fill:'var(--surface)',stroke:'var(--plan-wall)','stroke-width':.8});
T(655,591,'GRAND BALLROOM PRE-FUNCTION',{class:'room-label','text-anchor':'middle'});
T(1340,580,'BALLROOM LOBBY',{class:'room-label','text-anchor':'middle'});
R(272,55,1037,490,{fill:'var(--plan-room)',stroke:'var(--plan-wall)','stroke-width':1.2});
T(560,78,'GRAND BALLROOM · BR1',{class:'room-label','text-anchor':'middle'});
// table rounds
const tables=el('g',{opacity:.55},svg);
[430,505,580,655,725].forEach(x=>[130,195,260,325,390,445].forEach(y=>el('circle',{cx:X(x),cy:Y(y),r:9,fill:'none',stroke:'var(--plan-wall)','stroke-width':.8},tables)));
// zones
function zone(key,x1,y1,x2,y2,fill,label,rot){
  const has=ZONES[key].p.length>0;
  const g=has?el('g',{class:'zone',tabindex:0,role:'button','aria-label':ZONES[key].t+': view photos'},svg):el('g',{'aria-label':ZONES[key].t},svg);
  R(x1,y1,x2,y2,{class:'zr',fill,stroke:'transparent',rx:2},g);
  if(label){const cx=(x1+x2)/2,cy=(y1+y2)/2;T(cx,cy,label,{class:'zlabel',fill:'#fff',style:'fill:#fff',transform:rot?`rotate(-90 ${X(cx)} ${Y(cy)})`:''},g);}
  if(!has)return g;
  g.addEventListener('click',()=>openLB(ZONES[key].t,ZONES[key].p));
  g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openLB(ZONES[key].t,ZONES[key].p);}});
  return g;}
zone('seating',405,95,760,470,'transparent');
zone('gallery',800,62,1040,422,'transparent');
zone('stage',300,92,390,465,'#5B1416','STAGE',true);
R(746,182,782,356,{fill:'#3B2F30',rx:2});T(764,269,'CONSOLE',{class:'zlabel',style:'fill:#fff',transform:`rotate(90 ${X(764)} ${Y(269)})`});
zone('registration',1206,480,1334,514,'#7C6A6B','REGISTRATION');
zone('carpet',1050,605,1175,635,'var(--red)','RED CARPET');
zone('gallery',1046,150,1196,186,'var(--red)','GALLERY PHOTOS');
zone('tea',334,546,382,622,'#4A3A3B','TEA',true);
zone('bar',880,604,958,646,'#4A3A3B','BAR');
zone('photo',72,668,114,738,'var(--red)','PHOTO',true);

R(598,668,642,735,{fill:'none',stroke:'var(--plan-wall)','stroke-dasharray':'3 2'});T(620,700,'LIFTS',{class:'zlabel'});
// doors on ballroom wall
[[320,345],[445,470],[588,612],[690,712],[848,872],[985,1010]].forEach(([a,b])=>el('line',{x1:X(a),y1:Y(490),x2:X(b),y2:Y(490),class:'door'},svg));
[[330,55],[600,55],[975,55]].forEach(([a,y])=>el('line',{x1:X(a),y1:Y(y),x2:X(a+22),y2:Y(y),class:'door',opacity:.5},svg));
// entry markers under every ballroom door
const arrowHead=(x,y,dir,color,p)=>el('path',{d:dir==='up'?`M${x-3.2},${y+3.6} L${x},${y} L${x+3.2},${y+3.6}`:dir==='left'?`M${x+3.6},${y-3.2} L${x},${y} L${x+3.6},${y+3.2}`:dir==='right'?`M${x-3.6},${y-3.2} L${x},${y} L${x-3.6},${y+3.2}`:`M${x-3.2},${y-3.6} L${x},${y} L${x+3.2},${y-3.6}`,fill:'none',stroke:color,'stroke-width':1.6,'stroke-linecap':'round','stroke-linejoin':'round'},p||svg);
// the two doors either side of IAGES are the main way in from the pre-function corridor
[[320,345],[445,470],[588,612],[690,712],[848,872],[985,1010]].forEach(([a,b])=>{const m=X((a+b)/2),main=a===690||a===848;
  el('line',{x1:m,y1:Y(main?540:512),x2:m,y2:Y(496),stroke:'var(--ok)','stroke-width':main?2.4:1.4,'stroke-linecap':'round'},svg);arrowHead(m,Y(495),'up','var(--ok)');
  const t=el('text',{x:m,y:Y(main?550:522),class:'entry-txt',style:main?'font-size:7px':''},svg);t.textContent=main?'MAIN ENTRY':'ENTRY';});
// entry and exit arrows in the aisle right below booth 1
el('line',{x1:X(852),y1:Y(434),x2:X(800),y2:Y(434),stroke:'var(--ok)','stroke-width':2,'stroke-linecap':'round'},svg);arrowHead(X(797),Y(434),'left','var(--ok)');
el('line',{x1:X(797),y1:Y(456),x2:X(849),y2:Y(456),stroke:'var(--red)','stroke-width':2,'stroke-linecap':'round'},svg);arrowHead(X(852),Y(456),'right','var(--red)');
T(791,434,'ENTRY',{class:'entry-txt',style:'fill:var(--ok);font-size:7px;text-anchor:end'});
T(858,456,'EXIT',{class:'entry-txt',style:'fill:var(--red);font-size:7px;text-anchor:start'});
// route
// delegates come up into the lobby, walk west along the corridor and enter through the doors beside IAGES
const route=el('path',{id:'route',d:`M${X(1270)},${Y(646)} L${X(1270)},${Y(570)} L${X(701)},${Y(570)} L${X(701)},${Y(560)} M${X(860)},${Y(570)} L${X(860)},${Y(560)}`},svg);
const walk=el('path',{d:`M${X(1270)},${Y(646)} L${X(1270)},${Y(570)} L${X(701)},${Y(570)} L${X(701)},${Y(500)}`,fill:'none',stroke:'none'},svg);
const walker=el('circle',{id:'walker',r:4},svg);
el('line',{x1:X(1270),y1:Y(712),x2:X(1270),y2:Y(654),stroke:'var(--ok)','stroke-width':2.4,'stroke-linecap':'round'},svg);arrowHead(X(1270),Y(651),'up','var(--ok)');
T(1284,694,'MAIN ENTRANCE',{class:'zlabel',style:'fill:var(--ok);text-anchor:start'});
// booths
const boothG=el('g',{},svg);
B.forEach(b=>{
  const g=el('g',{class:'booth',tabindex:0,role:'button','data-id':b.id},boothG);
  const x=X(b.x1)+.4,y=Y(b.y1)+.4,w=X(b.x2)-X(b.x1)-.8,h=Y(b.y2)-Y(b.y1)-.8;
  b.cx=x+w/2;b.cy=y+h/2;
  el('rect',{class:'ring',x,y,width:w,height:h,rx:2},g);
  b.rect=el('rect',{class:'b',x,y,width:w,height:h,rx:2},g);
  b.heat=el('rect',{class:'heat',x,y,width:w,height:h,rx:2},g);
  const t=el('text',{x:b.cx,y:b.cy},g);t.textContent=b.id.split('-')[1];
  b.num=t;b.bx=x;b.by=y;b.bw=w;b.bh=h;
  if(w<h&&b.id.startsWith('BR')&&+b.id.split('-')[1]<17)t.setAttribute('transform',`rotate(-90 ${b.cx} ${b.cy})`);
  if(b.top){el('path',{class:'star',d:'M5 .6l1.3 2.7 3 .4-2.2 2 .6 3L5 7.3 2.3 8.7l.6-3L.7 3.7l3-.4z',transform:`translate(${x+w-6},${y-4}) scale(.95)`},g);}
  b.g=g;
  g.addEventListener('click',()=>select(b.id));
  g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select(b.id);}});
  g.addEventListener('mouseenter',()=>{b.views++;});
});

// company names written on the booths, merged across neighbouring booths of the same company
let LBL=[];const lblG=el('g',{},svg);
function drawLabels(){
  lblG.innerHTML='';LBL=[];const groups={};
  B.forEach(b=>{if(b.label){(groups[b.id]=groups[b.id]||[]).push(b);b.num.setAttribute('display','none');}});
  Object.values(groups).forEach(bs=>{const label=bs[0].label;
    const x1=Math.min(...bs.map(b=>b.bx)),y1=Math.min(...bs.map(b=>b.by)),x2=Math.max(...bs.map(b=>b.bx+b.bw)),y2=Math.max(...bs.map(b=>b.by+b.bh));
    const cx=(x1+x2)/2,cy=(y1+y2)/2,w=x2-x1,h=y2-y1,rot=h>w*1.15,long=(rot?h:w)-3,short=(rot?w:h)-2;
    const g=el('g',{class:'blabel'+(TIERS[bs[0].t].sponsor?' sp':''),transform:rot?`rotate(-90 ${cx} ${cy})`:''},lblG);
    const rows=[...label.split('|').map(s=>({s,small:false})),{s:bs.map(b=>b.id.split('-')[1]).join(' · '),small:true}];
    let fs=7;const ts=rows.map(r=>{const t=el('text',{x:cx,y:cy,'font-size':r.small?fs*.8:fs,'font-weight':r.small?600:800},g);t.textContent=r.s;return t;});
    const need=Math.max(...ts.map((t,i)=>{const m=t.getComputedTextLength()/(rows[i].small?.8:1);return m>0?m:rows[i].s.length*fs*.64;}));
    if(need>0)fs=Math.min(fs,fs*long/need);fs=Math.min(fs,short/(rows.length*1.12));
    const lh=fs*1.12,top=cy-(rows.length-1)*lh/2;
    ts.forEach((t,i)=>{t.setAttribute('font-size',(rows[i].small?fs*.8:fs).toFixed(2));t.setAttribute('y',(top+i*lh).toFixed(2));});
    LBL.push({g,bs});
  });
}
drawLabels();if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{drawLabels();paint();});
if(window.ResizeObserver){let lastW=0;new ResizeObserver(en=>{const w=en[0].contentRect.width;if(w>0&&lastW===0){drawLabels();paint();}lastW=w;}).observe(svg);}
let filt='all',onlyOpen=false,selected=null;
function renderPick(){const box=$('#boothPick');if(!box)return;
  const groups=[['blue','6 ft booths · ₹75,000'],['green','8 ft booths · ₹1,50,000']];
  box.innerHTML='<b>Tap a booth to see its details</b>'+groups.map(([t,l])=>{const ids=B.filter(b=>b.t===t&&b.status==='available').map(b=>b.id);
    return ids.length?`<div class="grp"><span><i class="dot" style="background:var(--${t})"></i>${l}</span><div class="chips">${ids.map(id=>`<button type="button" data-id="${id}" aria-pressed="${selected===id}">${id}</button>`).join('')}</div></div>`:'';}).join('');
  $$('button',box).forEach(x=>x.onclick=()=>select(x.dataset.id));}
function paint(){
  const maxV=Math.max(...B.map(b=>b.views));
  B.forEach(b=>{
    const tier=boothTier(b);
    b.rect.setAttribute('fill',tier.color);b.rect.setAttribute('fill-opacity',b.status==='booked'?'.38':'1');
    b.rect.setAttribute('stroke-dasharray',b.status==='held'?'3 2':'');
    if(b.status==='held'){b.rect.setAttribute('stroke','var(--amber)');b.rect.setAttribute('stroke-width','2');}
    else {b.rect.removeAttribute('stroke');b.rect.removeAttribute('stroke-width');}
    b.g.classList.toggle('is-booked',b.status==='booked');
    b.g.classList.toggle('watching',b.watching>0&&b.status!=='booked');
    b.g.classList.toggle('is-sel',selected===b.id);
    const hide=(filt!=='all'&&b.t!==filt)||(onlyOpen&&b.status!=='available');
    b.g.classList.toggle('dim',hide);
    b.g.style.setProperty('--h',(b.views/maxV*.75).toFixed(2));
    b.g.setAttribute('aria-label',`Booth ${b.id}${b.name?', '+b.name:''}, ${tier.name}, ${b.status==='booked'?'booked':b.status==='held'?'on hold':b.status==='sponsor'?'sponsor booth':'available'}${b.top?', recommended':''}`);
  });
  LBL.forEach(l=>{l.g.style.opacity=l.bs[0].g.classList.contains('dim')?.18:1;});
  const open=B.filter(b=>b.status==='available').length, booked=B.filter(b=>b.status==='booked').length;
  renderTop();
}
function renderTop(){if(!$('#toplist'))return;
  const list=[...B].filter(b=>b.status==='available'||b.status==='held').sort((a,b)=>b.views-a.views).slice(0,6);const max=list[0].views;
  $('#toplist').innerHTML=list.map(b=>`<button type="button" class="topcard" data-id="${b.id}"><span class="dot" style="background:${TIERS[b.t].color};width:12px;height:36px;border-radius:4px"></span><span><span class="tid">${b.id}</span><small>${TIERS[b.t].name}${b.watching?` · ${b.watching} viewing now`:''}${b.top?' · Recommended':''}</small></span><span class="bar"><i style="width:${Math.round(b.views/max*100)}%"></i></span></button>`).join('');
  $$('#toplist .topcard').forEach(c=>c.onclick=()=>{select(c.dataset.id);$('#plan').scrollIntoView({behavior:RM?'auto':'smooth',block:'center'});});
}

const interestHTML=b=>'';
function select(id){
  const b=byId(id);selected=id;b.views++;paint();
  const tier=boothTier(b);
  const st={available:['Available','st-available'],held:['On hold','st-held'],booked:['Booked','st-booked'],sponsor:[b.name?'Sponsor':(b.t==='purple'?'Associate Sponsors only':'Sponsors only'),'st-held']}[b.status];
  const price=b.status==='booked'?'':tier.price?`${inr(tier.price)} <small>+ GST</small>`:tier.sponsor?(b.name?'':'Sponsor package'):'Price on request';
  const cta=b.status==='available'?`<button class="btn btn-red" type="button" id="goReserve" style="justify-content:center">Book this booth <span aria-hidden="true">→</span></button>`:
    b.status==='sponsor'?`<p style="font-size:14px;color:var(--muted);border-top:1px solid var(--line);padding-top:12px">${b.t==='purple'?'This booth is reserved for Associate Sponsors':'Booths in the pre-function area are part of the Main Sponsor and Associate Sponsor packages'}, so ${b.t==='purple'?'it':'they'} can't be booked here. If you'd like to discuss sponsorship, please speak to your Retail Jeweller India contact.</p>`:
    b.status==='held'?`<button class="btn btn-ghost" type="button" disabled style="justify-content:center">This booth is reserved. Contact the organiser for availability.</button>`:
    `<button class="btn btn-ghost" type="button" id="nearby" style="justify-content:center">Show available booths of this size</button>`;
  $('#panelEmpty').hidden=true;const body=$('#panelBody');body.hidden=false;
  body.innerHTML=`
    <div class="id"><div><span class="eyebrow">${b.id.startsWith('BR')?'Grand Ballroom':'Pre-function area'}</span><h3>${esc(b.boothName||`Booth ${b.id}`)}</h3>${b.name?`<div style="font-weight:800;font-size:17px;margin-top:6px">${esc(b.name)}</div>`:''}</div><span class="status ${st[1]}">${st[0]}</span></div>
    <div><div class="price tnum">${price}</div>${tier.flag?`<span class="flag">${tier.flag}</span>`:''}</div>
    <dl class="kv"><dt>Type</dt><dd><i class="dot" style="background:${tier.color}"></i> ${esc(tier.name)}</dd><dt>Size</dt><dd>${esc(tier.size)}${tier.area?` · ${tier.area} sq ft`:''}</dd><dt>Includes</dt><dd>${esc(b.includesText||(tier.sponsor?'As per sponsorship package':INCL.join(' · ')))}</dd></dl>

    ${b.details?`<p style="white-space:pre-wrap">${esc(b.details)}</p>`:''}
    ${cta}`;
  const go=$('#goReserve',body);if(go)go.onclick=()=>openCheckout(b);
  const nb=$('#nearby',body);if(nb)nb.onclick=()=>{filt=b.t;$$('#tierFilter button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.tier===b.t));onlyOpen=true;$('#tOpen').setAttribute('aria-pressed','true');paint();};
  if(G)G.from(body.children,{y:10,duration:.35,stagger:.03,ease:'power2.out'});
  if(G)G.fromTo(b.rect,{scale:1.25,transformOrigin:'50% 50%'},{scale:1,duration:.4,ease:'back.out(3)'});
  if(PHONE){renderPick();$('#panel').scrollIntoView({behavior:RM?'auto':'smooth',block:'start'});}
}

// filters
$$('#tierFilter button').forEach(btn=>btn.onclick=()=>{filt=btn.dataset.tier;$$('#tierFilter button').forEach(x=>x.setAttribute('aria-pressed',x===btn));paint();});
const tog=(id,fn)=>{const b=$(id);b.onclick=()=>{const v=b.getAttribute('aria-pressed')!=='true';b.setAttribute('aria-pressed',v);fn(v);};};
tog('#tFlow',v=>$('#planBox').classList.toggle('flow-on',v));
tog('#tOpen',v=>{onlyOpen=v;paint();});
$('#tGallery').onclick=()=>openLB(ZONES.gallery.t,ZONES.gallery.p);

// walker along route
const L=walk.getTotalLength();let wt=0;
function step(){wt=(wt+0.0025)%1;const p=walk.getPointAtLength(wt*L);walker.setAttribute('cx',p.x);walker.setAttribute('cy',p.y);if(!RM)requestAnimationFrame(step);}
step();if(RM){const p=walk.getPointAtLength(L*.55);walker.setAttribute('cx',p.x);walker.setAttribute('cy',p.y);}

/* ---------- simulated live activity ---------- */
const cities=['Mumbai','Surat','Jaipur','Delhi','Bengaluru','Hyderabad','Chennai','Kolkata','Pune','Ahmedabad','Kochi','Lucknow'];
const kinds=['A software company','A packaging supplier','A display-fixture maker','A lab-grown diamond brand','A payments provider','A CRM platform','A lighting company','A retail-analytics firm'];
function pushFeed(){}
function tick(){}
pushFeed('<b>BR-14</b> was booked 12 minutes ago');
pushFeed('A CRM platform from Pune booked <b>BR-20</b>');
for(let i=0;i<3;i++)tick();
setInterval(tick,3400);

/* ---------- checkout ---------- */
const ADDONS=[
  {id:'dive',img:'ad-dive',logo:'dive-logo',name:'Retail DIVE (2 ads)',sub:'1 week before and 1 week after the Forum',price:30000,
   stats:['15,000 subscribers','Weekly email newsletter'],
   why:['DIVE is our weekly email newsletter, sent to 15,000 retailers.',"The ad in the week before the Forum tells retailers you'll be exhibiting, so they can look out for your booth.",'The ad in the week after reaches the people you met while the conversation is still recent, and makes it easy for them to get in touch.'],
   tl:['Wk −1','Forum','Wk +1'],hl:[0,2]},
  {id:'mag',img:'ad-magazine',name:'Retail Jeweller magazine, full page',sub:'In the first issue after the Forum',price:60000,
   stats:['15,600 reach per issue','Full page'],
   why:['There is no issue before the Forum, so your ad will appear in the issue that follows it.','Retailers you met at the Forum will see your brand again, which helps when you follow up with them.','A full page gives you room for your offer, a QR code and contact details.'],
   tl:['Forum','Next issue'],hl:[1]},
  {id:'web',img:'ad-website',name:'Website banner (1 month)',sub:'On retailjewellerindia.com',price:50000,
   stats:['1,00,000+ monthly users'],
   why:['The website gets over 1,00,000 users a month.','The banner runs for a month around the Forum, so retailers see your brand both before and after the event.'],
   tl:['Wk −2','Forum','Wk +2'],hl:[0,1,2]},
  {id:'social',img:'ad-social',name:'Social media post',sub:'A post about your participation',price:15000,
   stats:['80,000 followers combined'],
   why:["We'll post about your participation, with your booth number, on Retail Jeweller India's social media before the Forum."],
   tl:['Wk −1','Forum'],hl:[0]},
  {id:'tab',img:null,name:'Tabloid ad',sub:'Details to be confirmed',price:null,
   stats:['Reach to be confirmed'],
   why:["We'll add details and rates for the tabloid soon."],tl:[],hl:[]}
];
const PAYC={name:'Keshav Bhatta',phone:'+91 77150 79063',tel:'+917715079063',wa:'https://wa.me/917715079063'};
const payCard=()=>`<div class="paycard"><span class="eyebrow">For payment, contact</span><b>${PAYC.name}</b><a class="pc-num tnum" href="tel:${PAYC.tel}">${PAYC.phone}</a><span class="pc-links"><a href="tel:${PAYC.tel}">Call</a><a href="${PAYC.wa}" target="_blank" rel="noopener">WhatsApp</a></span><p>For bank transfer instructions or payment assistance, contact the organiser. Bank-transfer bookings remain awaiting payment until receipt is confirmed.</p></div>`;
const esc=v=>String(v||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PAYC_EMAIL='keshav.bhatta@theretailjeweller.com';
let bookingReady=false;
async function serviceRequest(endpoint,options={}){
  const response=await fetch('/api/public/service-provider'+endpoint,{headers:{'Content-Type':'application/json'},...options});
  const data=await response.json();if(!response.ok)throw new Error(data.error||'Request failed. Please try again.');return data;
}
async function refreshBooths(){
  const rows=await serviceRequest('/booths');
  rows.forEach(row=>{const booth=byId(row.code);if(booth){booth.status=row.status==='reserved'?'held':row.status;booth.name=row.allocation_name||null;booth.label=booth.name;booth.details=row.details||'';booth.boothName=row.booth_name;booth.pricePaise=row.price_paise;booth.typeName=row.type_name;booth.sizeText=row.size_text;booth.includesText=row.includes_text;}});
  bookingReady=true;paint();renderPick();
}
function showBookingError(error){co.message=error.message;renderCo();}
let razorpayScript;
async function payForBooth(){
  if(!co.result?.gateway)return;
  if(!window.Razorpay){if(!razorpayScript)razorpayScript=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://checkout.razorpay.com/v1/checkout.js';script.onload=resolve;script.onerror=()=>{razorpayScript=null;reject(new Error('Unable to load Razorpay. Please try again.'));};document.head.appendChild(script);});await razorpayScript;}
  const gateway=co.result.gateway;
  new window.Razorpay({key:gateway.key,order_id:gateway.order_id,amount:gateway.amount,currency:gateway.currency,name:'Retail Jeweller India Forum',description:'Exhibitor booth '+co.b.id,prefill:{name:co.f.name,email:co.f.em,contact:co.f.ph},
    handler:async response=>{try{const result=await serviceRequest('/payments/verify',{method:'POST',body:JSON.stringify(response)});co.result.status=result.status;delete co.result.gateway;co.b.status=result.status==='paid'?'booked':'held';co.message='Payment verified.';paint();renderCo();}catch(error){showBookingError(error);}},
    modal:{ondismiss:()=>{co.message='Payment is not confirmed yet. You can retry or check its status.';renderCo();}}
  }).open();
}
let co={b:null,step:1,add:new Set(),hold:null,left:600,pay:'bank',f:{}};
function requestText(){const b=co.b,t=boothTier(b),x=totals(),f=co.f;
  const ads=[...co.add].map(id=>ADDONS.find(a=>a.id===id).name);
  return [`Hi Keshav, I'd like to book booth ${b.id} at the Retail Jeweller India Forum 2027.`,'',
    `Booth: ${b.id}, ${t.name} (${t.size})`,
    `Advertising: ${ads.length?ads.join(', '):'None'}`,
    t.price?`Total incl. 18% GST: ${inr(x.tot)}`:'Price: on request',
    `Preferred payment: ${co.pay==='razorpay'?'Pay by Razorpay':'Bank transfer'}`,'',
    `Company: ${f.co}`, f.gst?`GSTIN: ${f.gst}`:null,
    `Contact: ${f.name}`, `Phone: ${f.ph}`, `Email: ${f.em}`].filter(l=>l!==null).join('\n');}
function openCheckout(b){if(!bookingReady){alert('Booking availability is loading. Please try again shortly.');return;}co={attempt:crypto.randomUUID(),b,step:1,add:new Set(),hold:null,left:600,pay:'bank',f:co.f||{}};b.status='held';paint();renderCo();openOverlay('#coWrap');startHold();}
function startHold(){stopHold();co.hold=setInterval(()=>{co.left--;const h=$('#holdT');if(h)h.textContent=fmt(co.left);if(co.left<=0){stopHold();releaseBooth();closeOverlay($('#coWrap'));}},1000);}
function stopHold(){if(co.hold){clearInterval(co.hold);co.hold=null;}if(co.b&&co.b.status==='held'&&!co.result&&co.step!==4)releaseBooth();}
function releaseBooth(){if(co.b&&co.b.status==='held'){co.b.status='available';paint();if(selected)select(selected);}}
const fmt=s=>`${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
function totals(){const bp=boothTier(co.b).price||0;let a=0;co.add.forEach(id=>{a+=ADDONS.find(x=>x.id===id).price||0;});const sub=bp+a;return{bp,a,sub,gst:Math.round(sub*.18),tot:Math.round(sub*1.18)};}
function side(){const b=co.b,t=boothTier(b),x=totals();
  return `<span class="eyebrow">Your booking</span>
  <div style="display:flex;gap:12px;align-items:center"><span class="dot" style="background:${t.color};width:14px;height:40px;border-radius:4px"></span><div><b style="font-family:var(--f-display);font-size:26px">Booth ${b.id}</b><div style="font-size:13px;color:var(--muted)">${t.name} · ${t.size}</div></div></div>
  <div class="sum-line"><span>Booth</span><span class="tnum">${t.price?inr(t.price):'On request'}</span></div>
  ${[...co.add].map(id=>{const a=ADDONS.find(z=>z.id===id);return `<div class="sum-line"><span>${a.name}</span><span class="tnum">${a.price?inr(a.price):'On request'}</span></div>`}).join('')}
  <div class="sum-line" style="color:var(--muted)"><span>GST 18%</span><span class="tnum">${inr(x.gst)}</span></div>
  <div class="sum-line tot"><span>Total</span><span class="tnum">${inr(x.tot)}</span></div>
  ${!t.price||[...co.add].some(id=>!ADDONS.find(z=>z.id===id).price)?'<span class="flag" style="justify-self:start">We\'ll confirm prices for items marked On request</span>':''}
  ${co.step<4?`<div class="hold"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/></svg><span>Complete details in <b id="holdT">${fmt(co.left)}</b></span></div>`:''}`;}
function renderCo(){
  const s=co.step,names=['Booth','Advertising','Your details'];
  const steps=`<div class="steps">${names.map((n,i)=>`<span class="${i+1===s?'on':i+1<s?'done':''}">${i+1}. ${n}</span>`).join('')}</div>`;
  let main='';
  if(s===1){const b=co.b,t=boothTier(b);
    main=`${steps}<div><span class="eyebrow">Step 1</span><h3 id="coTitle" style="font-size:34px;margin-top:6px">You selected booth ${b.id}</h3><p style="color:var(--muted);margin-top:8px">Complete your details to reserve this booth. Availability is checked when you submit.</p></div>

    <div class="co-actions"><button class="btn btn-ghost" type="button" data-close>Choose a different booth</button><button class="btn btn-red" type="button" id="coNext">Next <span aria-hidden="true">→</span></button></div>`;}
  if(s===2){
    main=`${steps}<div><span class="eyebrow">Step 2 (optional)</span><h3 id="coTitle" style="font-size:34px;margin-top:6px">Add advertising</h3><p style="color:var(--muted);margin-top:8px">You can add advertising in our publications to your booking. Click "How this helps" under each option to see its reach and timing.</p></div>
    <div style="display:grid;gap:10px">${ADDONS.map(a=>`<div class="addon ${co.add.has(a.id)?'on':''}" data-id="${a.id}">
      <label class="addon-row" for="ad-${a.id}"><input type="checkbox" id="ad-${a.id}" ${a.price==null?'disabled':''} ${co.add.has(a.id)?'checked':''}>${a.logo?`<img src="${src(a.logo)}" alt="Retail DIVE">`:a.img?`<img src="${src(a.img)}" alt="">`:'<span class="ph-img">Tabloid</span>'}<span><b>${a.name}</b><small>${a.sub}</small></span><span class="ap tnum">${a.price?inr(a.price):'<span class="flag">On request</span>'}</span></label>
      <button class="more" type="button" aria-expanded="false" aria-controls="why-${a.id}"><span class="chev">›</span> How this helps</button>
      <div class="why" id="why-${a.id}" hidden>${a.img?`<div class="why-visual"><img src="${src(a.img)}" alt="${a.name} sample"></div>`:''}<div class="stats">${a.stats.map(x=>`<span>${x}</span>`).join('')}</div><ul>${a.why.map(w=>`<li>${w}</li>`).join('')}</ul>
      ${a.tl.length?`<div class="tl">${a.tl.map((t,i)=>`${i?'<i></i>':''}<em class="${a.hl.includes(i)?'hl':''}">${t}</em>`).join('')}</div>`:''}</div></div>`).join('')}</div>
    <div class="co-actions"><button class="btn btn-ghost" type="button" id="coBack">Back</button><button class="btn btn-red" type="button" id="coNext">${co.add.size?'Next':'Skip'} <span aria-hidden="true">→</span></button></div>`;}
  if(s===3){const x=totals();
    main=`${steps}<div><span class="eyebrow">Step 3</span><h3 id="coTitle" style="font-size:34px;margin-top:6px">Your details</h3><p style="color:var(--muted);margin-top:8px">These go into your booking request to Keshav, and on your invoice.</p></div>
    <form class="form" id="coForm">
      <label>Company name<input id="f-co" required autocomplete="organization" value="${esc(co.f.co)}"></label>
      <label>GSTIN (optional) <input id="f-gst" minlength="15" maxlength="15" value="${esc(co.f.gst)}"></label>
      <label>Contact person<input id="f-name" required autocomplete="name" value="${esc(co.f.name)}"></label>
      <label>Phone<input id="f-ph" type="tel" required autocomplete="tel" value="${esc(co.f.ph)}"></label>
      <label class="full">Work email<input id="f-em" type="email" required autocomplete="email" value="${esc(co.f.em)}"></label>
      <fieldset class="paypick full"><legend>How would you prefer to pay?</legend>
        <label><input type="radio" name="pay" value="bank" ${co.pay==='bank'?'checked':''}><span><b>Bank transfer</b><small>You'll get an invoice with our bank details</small></span></label>
        <label><input type="radio" name="pay" value="razorpay" ${co.pay==='razorpay'?'checked':''}><span><b>Pay by Razorpay</b><small>Pay securely now by card, UPI or net banking</small></span></label>
      </fieldset>
      <div class="full">${payCard()}</div>
      <div class="co-actions full"><button class="btn btn-ghost" type="button" id="coBack">Back</button><button class="btn btn-red" type="submit">Request booking <span aria-hidden="true">→</span></button></div>
    </form>`;}
  if(s===4){
    const status=co.result?.status||'payment_created';
    const paid=status==='paid';
    main=`<div class="success"><svg class="burst" id="burst" aria-hidden="true"></svg><span class="eyebrow">${paid?'Payment confirmed':'Booking recorded'}</span><h3 id="coTitle">Booth ${esc(co.b.id)}</h3>
      <p>Reference: <b>${esc(co.result?.reference)}</b></p>
      <p>${paid?'Your booth payment is confirmed.':status==='awaiting_bank'?'Your bank-transfer booking is recorded and is awaiting payment. Contact the organiser for bank instructions. It will be marked paid only after receipt is confirmed.':status==='payment_review'?'Your payment requires organiser review. Please contact us with your reference.':'Your booth is reserved and payment is pending. Complete your payment using Razorpay.'}</p>
      ${co.message?`<p role="status">${esc(co.message)}</p>`:''}
      <div class="send-row">${!paid&&co.result?.gateway?'<button class="btn btn-red" type="button" id="retryBoothPayment">Pay by Razorpay</button>':''}<button class="btn btn-ghost" type="button" id="checkBoothPayment">Check payment status</button></div>
      <div style="width:min(440px,100%);text-align:left">${payCard()}</div>
      <ol class="next"><li>Submit your exhibitor details, artwork, catalogue page and logo using the checklist form.</li><li>Send exhibitor pass names by <b>25 December</b>.</li></ol>
      <button class="btn btn-red" type="button" data-close>Back to the handbook</button></div>`;
  }
  $('#coBody').innerHTML=`<div class="co-main" ${s===4?'style="grid-column:1/-1"':''}>${main}</div>${s<4?`<aside class="co-side">${side()}</aside>`:''}`;
  const nx=$('#coNext');if(nx)nx.onclick=()=>{co.step++;renderCo();};
  const bk=$('#coBack');if(bk)bk.onclick=()=>{co.step--;renderCo();};
  $$('.addon').forEach(card=>{const id=card.dataset.id;const cb=$('input',card);
    cb.onchange=()=>{cb.checked?co.add.add(id):co.add.delete(id);card.classList.toggle('on',cb.checked);$('.co-side').innerHTML=side();$('#coNext').innerHTML=(co.add.size?'Next':'Skip')+' <span aria-hidden="true">→</span>';};
    const m=$('.more',card),w=$('.why',card);m.onclick=()=>{const open=m.getAttribute('aria-expanded')!=='true';m.setAttribute('aria-expanded',open);w.hidden=!open;if(open&&G)G.from(w.children,{y:8,duration:.3,stagger:.05});};});
  $$('input[name=pay]').forEach(r=>r.onchange=()=>{co.pay=r.value;});
  const retry=$('#retryBoothPayment');if(retry)retry.onclick=()=>payForBooth().catch(showBookingError);
  const check=$('#checkBoothPayment');if(check)check.onclick=async()=>{try{co.result=await serviceRequest('/bookings/'+encodeURIComponent(co.result.token));co.message='Payment status refreshed.';renderCo();}catch(error){showBookingError(error);}};
  const f=$('#coForm');if(f)f.addEventListener('submit',async e=>{
    e.preventDefault();if(co.busy)return;
    co.f={co:$('#f-co').value.trim(),gst:$('#f-gst').value.trim().toUpperCase(),name:$('#f-name').value.trim(),ph:$('#f-ph').value.trim(),em:$('#f-em').value.trim()};
    co.busy=true;f.querySelectorAll('button,input').forEach(node=>node.disabled=true);
    try{
      co.result=await serviceRequest('/bookings',{method:'POST',body:JSON.stringify({booth_code:co.b.id,company:co.f.co,gstin:co.f.gst,full_name:co.f.name,phone:co.f.ph,email:co.f.em,payment_method:co.pay,addons:[...co.add],idempotency_key:co.attempt})});
      co.step=4;if(co.hold){clearInterval(co.hold);co.hold=null;}co.b.status='held';paint();renderCo();
      if(co.pay==='razorpay')await payForBooth();
    }catch(error){if(co.step===4)showBookingError(error);else{let notice=f.querySelector('[role=alert]');if(!notice){notice=document.createElement('p');notice.role='alert';notice.className='full';f.appendChild(notice);}notice.textContent=error.message;}}
    finally{co.busy=false;f.querySelectorAll('button,input').forEach(node=>node.disabled=false);}
  });
  if(G&&s<4)G.from('.co-main > *',{y:14,duration:.4,stagger:.05,ease:'power2.out'});
}
function burst(){const s=$('#burst');if(!s||!G)return;const r=s.getBoundingClientRect();s.setAttribute('viewBox',`0 0 ${r.width} ${r.height}`);
  for(let i=0;i<28;i++){const p=el('path',{d:'M3 0h6l3 4-6 8-6-8z',fill:i%3?'#C62F30':'#F2B705',transform:`translate(${r.width/2},${r.height*.3})`},s);
    const a=Math.random()*Math.PI*2,d=120+Math.random()*220;
    G.to(p,{x:Math.cos(a)*d,y:Math.sin(a)*d+80,rotation:Math.random()*360,opacity:0,duration:1.6+Math.random(),ease:'power3.out'});}}

/* ---------- backdrop spec ---------- */
let bdW=6,bdImg=null;
function drawBackdrop(){
  const s=$('#backdrop');s.innerHTML='';const H=8,scale=Math.min(330/H,(bdW===8?380:300)/bdW);
  const w=bdW*scale,h=H*scale,ox=(520-w)/2,oy=14;
  const g=el('g',{},s);
  el('rect',{x:ox,y:oy,width:w,height:h,fill:'var(--surface)',stroke:'var(--ink)','stroke-width':1.2},g);
  if(bdImg){el('image',{href:bdImg,x:ox,y:oy,width:w,height:h,preserveAspectRatio:'xMidYMid slice'},g);}
  else{
    el('rect',{x:ox,y:oy,width:w,height:h*.12,fill:'var(--red)'},g);
    const t=el('text',{x:ox+w/2,y:oy+h*.3,'text-anchor':'middle','font-size':22,'font-weight':800,fill:'var(--ink)'},g);t.textContent='YOUR LOGO';
    const t2=el('text',{x:ox+w/2,y:oy+h*.3+24,'text-anchor':'middle','font-size':12,fill:'var(--muted)'},g);t2.textContent='Main message · product visual · QR code';
  }
  const tableTop=oy+h-2.5*scale;
  el('rect',{x:ox-10,y:tableTop,width:w+20,height:2.5*scale,fill:'var(--muted)',opacity:.55,rx:3},g);
  const tt=el('text',{x:ox+w/2,y:tableTop+2.5*scale/2,'text-anchor':'middle','dominant-baseline':'central','font-size':12,'font-weight':700,fill:'#fff'},g);tt.textContent='Table in front';
  el('line',{x1:ox,y1:oy+h+18,x2:ox+w,y2:oy+h+18,stroke:'var(--ink)'},g);
  const dw=el('text',{x:ox+w/2,y:oy+h+34,'text-anchor':'middle','font-size':12,'font-weight':800,fill:'var(--ink)'},g);dw.textContent=`${bdW} ft`;
  el('line',{x1:ox-24,y1:oy,x2:ox-24,y2:oy+h,stroke:'var(--ink)'},g);
  const dh=el('text',{x:ox-30,y:oy+h/2,'text-anchor':'middle','font-size':12,'font-weight':800,fill:'var(--ink)',transform:`rotate(-90 ${ox-30} ${oy+h/2})`},g);dh.textContent='8 ft';
  $('#bdDims').textContent=`${bdW} ft wide × 8 ft high`;
  $('#dlvBackdrop').textContent=`Your brand artwork for the backdrop, ${bdW} ft wide × 8 ft high, as a high-resolution PDF.`;
  if(G)G.from(g.children,{opacity:0,duration:.4,stagger:.02});
}
$$('#bdSize button').forEach(b=>b.onclick=()=>{bdW=+b.dataset.w;$$('#bdSize button').forEach(x=>x.setAttribute('aria-pressed',x===b));drawBackdrop();});
$('#bdFile').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{bdImg=r.result;drawBackdrop();};r.readAsDataURL(f);});
drawBackdrop();
const CAT=Array.from({length:25},(_,i)=>'cat-'+String(i+1).padStart(2,'0'));
$('#catSample').onclick=()=>openLB('RJIF 2026 catalogue',CAT);

/* ---------- day line ---------- */


/* ---------- start here: countdown, next deadline, calendar file ---------- */
(function(){
  const day=24*3600e3, today=new Date();today.setHours(0,0,0,0);
  const D=(y,m,d)=>new Date(y,m-1,d);
  const forum=D(2027,1,6);
  const steps=[{d:D(2026,12,20),t:'Last day to book a booth'},{d:D(2026,12,25),t:'All exhibitor materials and pass names'},{d:forum,t:'Forum day'}];
  const left=Math.round((forum-today)/day);
  const fmt=d=>d.toLocaleDateString('en-GB',{day:'numeric',month:'long'});
  const days=n=>n===0?'today':n===1?'tomorrow':`in ${n} days`;
  if(left>0){$('#cdDays').textContent=left;$('#cdLabel').textContent=left===1?'day to the Forum':'days to the Forum';$('#heroDays').textContent=left;}
  else{$('#cdDays').textContent='';$('#cdLabel').textContent=left===0?'The Forum is today':'Thank you for exhibiting at RJIF 2027';$('#heroDays').textContent=left===0?'Today':'–';}
  const nx=steps.find(x=>x.d>=today);
  $('#cdNext').innerHTML=nx?`Next: <b>${nx.t}</b>${fmt(nx.d)}, ${days(Math.round((nx.d-today)/day))}`:'';
  const ymd=d=>d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');
  const ev=[[D(2026,12,20),'RJIF 2027: last day to book a booth','Booth registration for the Retail Jeweller India Forum closes on 20 December.'],
    [D(2026,12,25),'RJIF 2027: send all exhibitor materials','Pass names, backdrop artwork (high-resolution PDF), social media artwork (1080 x 1350 px for a reel, or 1080 x 1080 px square for a picture), catalogue page (150-word profile, 9 x 8 in ad image, founder photo, contact details) and logo (PDF and PNG).'],
    [forum,'Retail Jeweller India Forum 2027','Arrive early to set up your booth, and collect your passes at the registration desk in the ballroom lobby.']];
  const gcal=([d,t,desc])=>{const n=new Date(d.getTime()+day);return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text='+encodeURIComponent(t)+'&dates='+ymd(d)+'/'+ymd(n)+'&details='+encodeURIComponent(desc)+'&location='+encodeURIComponent('Grand Hyatt, Santacruz (East), Mumbai');};
  const menu=$('#calMenu');
  menu.innerHTML='<span>Add to Google Calendar</span>'+ev.map(e=>`<a href="${gcal(e)}" target="_blank" rel="noopener"><b>${fmt(e[0])}</b>${(t=>t[0].toUpperCase()+t.slice(1))(e[1].replace('RJIF 2027: ',''))}</a>`).join('');
  $('#icsBtn').onclick=()=>{const open=menu.hidden;menu.hidden=!open;$('#icsBtn').setAttribute('aria-expanded',open);};
  document.addEventListener('click',e=>{if(!e.target.closest('.calwrap')){menu.hidden=true;$('#icsBtn').setAttribute('aria-expanded','false');}});
  if(G&&window.ScrollTrigger&&!PHONE){
    const wide=window.matchMedia('(min-width:1001px)').matches;
    G.fromTo('#journey .jfill',{scaleX:wide?0:1,scaleY:wide?1:0},{scaleX:1,scaleY:1,ease:'none',scrollTrigger:{trigger:'#journey',start:'top 80%',end:wide?'top 35%':'bottom 70%',scrub:.6}});
    G.from('#journey li',{y:24,opacity:0,duration:.6,stagger:.08,ease:'power3.out',scrollTrigger:{trigger:'#journey',start:'top 85%'}});
  }
})();

/* ---------- your booth drawing ---------- */
(function(){
  const s=$('#boothSvg');let w=6;
  function draw(){
    s.innerHTML='';const cx=300, bw=w===8?300:226, x0=cx-bw/2, x1=cx+bw/2, top=40, base=238, fd=46;
    // floor
    el('polygon',{points:`${x0},${base} ${x1},${base} ${x1+fd},${base+50} ${x0-fd},${base+50}`,fill:'var(--surface-2)',stroke:'var(--line)'},s);
    // side hoardings (8 ft)
    if(w===8){[[x0,-1],[x1,1]].forEach(([x,d])=>el('polygon',{class:'hd',points:`${x},${top+10} ${x},${base} ${x+d*fd},${base+50} ${x+d*fd},${top+42}`,fill:'var(--red-deep)',opacity:.85},s));}
    // backdrop
    const bd=el('g',{class:'bd'},s);
    el('rect',{x:x0,y:top,width:bw,height:base-top,fill:'var(--red)',rx:2},bd);
    el('rect',{x:x0+14,y:top+14,width:bw-28,height:base-top-28,fill:'none',stroke:'rgba(255,255,255,.35)','stroke-dasharray':'5 5'},bd);
    const t1=el('text',{x:cx,y:top+70,'text-anchor':'middle','font-size':20,'font-weight':800,fill:'#fff'},bd);t1.textContent='YOUR BRAND';
    const t2=el('text',{x:cx,y:top+92,'text-anchor':'middle','font-size':11,fill:'rgba(255,255,255,.8)'},bd);t2.textContent=`Backdrop · ${w} ft wide × 8 ft high`;
    // chairs (behind the table)
    [cx-52,cx+52].forEach(x=>{const c=el('g',{class:'ch'},s);el('rect',{x:x-16,y:base-62,width:32,height:40,rx:5,fill:'var(--plan-ink)',opacity:.75},c);el('rect',{x:x-19,y:base-26,width:38,height:8,rx:3,fill:'var(--plan-ink)'},c);});
    // table
    const tb=el('g',{class:'tb'},s);
    el('polygon',{points:`${cx-96},${base-6} ${cx+96},${base-6} ${cx+104},${base+6} ${cx-104},${base+6}`,fill:'var(--surface)',stroke:'var(--plan-wall)'},tb);
    el('rect',{x:cx-104,y:base+6,width:208,height:46,fill:'var(--surface-2)',stroke:'var(--plan-wall)'},tb);
    el('rect',{x:cx-104,y:base+6,width:208,height:8,fill:'var(--red-soft)'},tb);
    // passes
    const np=w===8?3:2,ps=el('g',{class:'ps'},s);
    for(let i=0;i<np;i++){const x=x1+fd+20+i*26,y=base-6;el('path',{d:`M${x+9},${y-30} L${x+9},${y-6}`,stroke:'var(--red)','stroke-width':2},ps);el('rect',{x,y:y-6,width:18,height:24,rx:3,fill:'var(--surface)',stroke:'var(--red)','stroke-width':1.5},ps);el('rect',{x:x+4,y:y,width:10,height:3,fill:'var(--red)'},ps);}
    // dimension
    const dm=el('g',{fill:'var(--muted)','font-size':11,'font-weight':700},s);
    el('path',{d:`M${x0-fd},${base+64} L${x1+fd},${base+64}`,stroke:'var(--muted)','stroke-width':1},dm);
    const dt=el('text',{x:cx,y:base+80,'text-anchor':'middle'},dm);dt.textContent=`${w} ft wide × 6 ft deep`;
    // markers
    const mk=[[1,cx-bw/2+26,top+26],[2,cx+70,base+30],[3,cx-52,base-74],[4,x1+fd+20+np*13,base-48]];
    if(w===8)mk.push([5,x0-fd+8,top+80],[6,x1+fd-8,top+80]);
    mk.forEach(([n,x,y])=>{const g=el('g',{class:'mk'},s);el('circle',{cx:x,cy:y,r:12,fill:'var(--ink)',stroke:'var(--surface)','stroke-width':2},g);const t=el('text',{x,y:y+4,'text-anchor':'middle','font-size':12,'font-weight':800,fill:'var(--surface)'},g);t.textContent=n;});
    $$('#btKey li[data-only]').forEach(li=>li.classList.toggle('off',w!==8));
    $('#btPasses').textContent=w===8?'Three exhibitor passes':'Two exhibitor passes';
    if(G){G.from('#boothSvg .bd',{scaleY:0,transformOrigin:'50% 100%',duration:.6,ease:'power3.out'});G.from('#boothSvg .hd',{opacity:0,duration:.5,delay:.3});
      G.from('#boothSvg .tb, #boothSvg .ch',{y:14,opacity:0,duration:.45,stagger:.06,delay:.25});G.from('#boothSvg .ps > *',{opacity:0,duration:.3,stagger:.03,delay:.45});
      G.from('#boothSvg .mk',{scale:0,transformOrigin:'50% 50%',duration:.4,stagger:.06,delay:.6,ease:'back.out(2.5)'});}
  }
  $$('#btSize button').forEach(b=>b.onclick=()=>{w=+b.dataset.w;$$('#btSize button').forEach(x=>x.setAttribute('aria-pressed',x===b));draw();});
  draw();
  if(G&&window.ScrollTrigger)ScrollTrigger.create({trigger:'#boothSvg',start:'top 80%',once:true,onEnter:draw});
  const BP=['booth-a','booth-b','pb-ball-1'];
  $('#btPhotos').innerHTML=BP.map((k,i)=>`<button type="button" data-i="${i}" aria-label="${P[k][0]}"><img src="${src(k)}" alt="" loading="lazy" decoding="async"></button>`).join('');
  $$('#btPhotos button').forEach(b=>b.onclick=()=>openLB('Booths at RJIF 2026',BP,+b.dataset.i));
})();

/* ---------- photos in the new sections, where-to-find buttons ---------- */
$$('img[data-k]').forEach(i=>{i.src=src(i.dataset.k);});
$$('#ballroom img').forEach((im,i)=>{im.onclick=()=>openLB('The ballroom, RJIF 2026',['seat-1','seat-2','seat-3','seat-4','seat-5','seat-6','seat-7','seat-8'],i);});
$$('#venuePics img').forEach((im,i)=>{im.style.cursor='zoom-in';im.onclick=()=>openLB('The venue',$$('#venuePics img').map(x=>x.dataset.k),i);});
$$('#where button').forEach(b=>b.onclick=()=>openLB(ZONES[b.dataset.z].t,ZONES[b.dataset.z].p));

/* ---------- welcome note ---------- */
(function(){
  const FAN=['sg-1','sg-2','sg-3','sg-4','sg-5','sg-6','sg-7','sg-8'];
  const fan=$('#fan');
  const spots=()=>{const n=FAN.length,mid=(n-1)/2,w=Math.min(fan.clientWidth,1100),cw=fan.querySelector('button')?fan.querySelector('button').offsetWidth:180,step=Math.min(cw*.72,(w-cw*1.45)/(n-1));return FAN.map((_,i)=>{const d=i-mid;return {x:d*step,y:d*d*4.5,r:d*4.2};});};
  fan.innerHTML=FAN.map((k,i)=>`<button type="button" data-i="${i}" aria-label="${P[k][0]}" style="z-index:${10-Math.round(Math.abs(i-(FAN.length-1)/2)*2)}"><img src="${src(k)}" alt="" loading="lazy" decoding="async"></button>`).join('');
  const cards=$$('#fan button');
  const place=(t)=>{const sp=spots();cards.forEach((c,i)=>{c.style.setProperty('--x',(sp[i].x*t)+'px');c.style.setProperty('--y',(sp[i].y*t)+'px');c.style.setProperty('--r',(sp[i].r*t)+'deg');});};
  cards.forEach(c=>c.onclick=()=>openLB('The Service Provider Gallery',FAN,+c.dataset.i));
  // split text into words for the grey-to-ink reveal
  const split=el=>{const words=el.textContent.split(/(\s+)/);el.textContent='';words.forEach(w=>{if(/^\s+$/.test(w)){el.appendChild(document.createTextNode(w));return;}const sp=document.createElement('span');sp.className='w';sp.textContent=w;el.appendChild(sp);});return $$('.w',el);};
  if(PHONE){/* swipe row, see CSS */}
  else {
    let shown=false;const show=()=>{if(shown)return;shown=true;fan.classList.add('spread');place(1);};
    if(RM){show();}
    else{
      place(0);
      if('IntersectionObserver' in window){const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){show();io.disconnect();}},{threshold:.15});io.observe(fan);}
      setTimeout(show,1800);
    }
    window.addEventListener('resize',()=>place(shown?1:0));
  }
})();

/* ---------- motion ---------- */
paint();renderPick();
refreshBooths().catch(()=>{bookingReady=false;});
if(G){
  const tl=G.timeline({defaults:{ease:'power3.out'},paused:document.visibilityState!=='visible'});
  // never leave the hero half-drawn: finish the intro if it can't play (hidden tab, thumbnail capture)
  setTimeout(()=>{if(tl.progress()<1)tl.progress(1);},2600);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&tl.paused())tl.progress(1);},{once:true});
  tl.from('#heroMark',{scale:.4,rotation:-25,duration:.9,ease:'back.out(2)'})
    .from('.hero h1 .line>span',{yPercent:105,duration:.9,stagger:.09},'-=.55')
    .from('.hero .sub, .hero .ctas',{y:16,duration:.6,stagger:.08},'-=.5')
    .from('.fact',{x:24,duration:.5,stagger:.06},'-=.6')
    .from('.reach > div',{y:20,duration:.5,stagger:.06},'-=.4');
  G.to('#heroMark .rays',{opacity:.35,duration:1.2,repeat:-1,yoyo:true,ease:'sine.inOut'});
  G.to('.hero .bg img',{scale:1.08,duration:18,ease:'none',repeat:-1,yoyo:true});
  if(window.ScrollTrigger){
    $$('[data-count]').forEach(n=>{const end=+n.dataset.count,suf=n.dataset.suffix||'';const o={v:0};
      const fin=()=>{n.textContent=end.toLocaleString('en-IN')+suf;};
      const tw=G.to(o,{v:end,duration:1.6,ease:'power2.out',delay:.6,paused:document.visibilityState!=='visible',onUpdate:()=>{n.textContent=Math.round(o.v).toLocaleString('en-IN')+suf;},onComplete:fin});
      setTimeout(()=>{tw.kill();fin();},3200);});
    $$('.reveal').forEach(r=>G.from(r,{y:36,duration:.8,ease:'power3.out',immediateRender:false,scrollTrigger:{trigger:r,start:'top 88%'}}));
    // photos open like a curtain as they come into view
    if(!PHONE)$$('.mosaic img, #ballroom img, #btPhotos button, .eve img, .flow img, #venuePics img').forEach((p,i)=>G.fromTo(p,{clipPath:'inset(0 0 100% 0)'},{clipPath:'inset(0 0 0% 0)',duration:1,ease:'power3.inOut',delay:(i%3)*.08,scrollTrigger:{trigger:p,start:'top 92%'}}));

  }
}
})();

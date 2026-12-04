// Space of War - servidor multiplayer (sem dependências). Node >= 18.
const http=require('http'),crypto=require('crypto');
const PORT=process.env.PORT||8080,WS_=30000,MAXH=+process.env.MAXH||50,MINB=10,TOTAL=MAXH+MINB,TICK=50,VIEW=1600;
const rnd=(a,b)=>a+Math.random()*(b-a),TAU=Math.PI*2;
// ---------- WebSocket mínimo ----------
function send(c,o){if(c.dead)return;const d=Buffer.from(JSON.stringify(o)),n=d.length;let h;
 if(n<126)h=Buffer.from([0x81,n]);else if(n<65536){h=Buffer.alloc(4);h[0]=0x81;h[1]=126;h.writeUInt16BE(n,2)}else{h=Buffer.alloc(10);h[0]=0x81;h[1]=127;h.writeBigUInt64BE(BigInt(n),2)}
 try{c.sock.write(Buffer.concat([h,d]))}catch(e){}}
function parse(c,chunk,onMsg){c.buf=Buffer.concat([c.buf,chunk]);
 for(;;){const b=c.buf;if(b.length<2)return;const op=b[0]&15;let len=b[1]&127,o=2;
  if(len===126){if(b.length<4)return;len=b.readUInt16BE(2);o=4}else if(len===127){if(b.length<10)return;len=Number(b.readBigUInt64BE(2));o=10}
  if(len>8192){c.sock.destroy();return}
  const masked=b[1]&128;if(!masked){c.sock.destroy();return}
  if(b.length<o+4+len)return;const m=b.slice(o,o+4),d=Buffer.alloc(len);for(let i=0;i<len;i++)d[i]=b[o+4+i]^m[i&3];
  c.buf=b.slice(o+4+len);
  if(op===8){c.sock.end();return}
  if(op===9){try{c.sock.write(Buffer.concat([Buffer.from([0x8a,len]),d]))}catch(e){}continue}
  if(op===1){try{onMsg(c,JSON.parse(d.toString()))}catch(e){}}}}
// ---------- Salas ----------
class Room{
 constructor(id){this.id=id;this.hum=new Map();this.ents=new Map();this.bul=[];this.n=1;this.t=0;this.fixBots()}
 get nh(){return this.hum.size}
 spawn(e){e.x=rnd(800,WS_-800);e.y=rnd(800,WS_-800);e.a=rnd(0,TAU);e.vx=e.vy=0;e.hp=e.mh=100;e.inv=3;e.cd=0;return e}
 add(name,ship,c){const id=this.n++;const e=this.spawn({id,name:String(name||'Piloto').slice(0,14),ship:(ship|0)%18,bot:false,sc:0,k:0,in:{a:0,th:0,f:0},c});this.ents.set(id,e);this.hum.set(id,e);this.fixBots();return e}
 remove(id){this.ents.delete(id);this.hum.delete(id);this.fixBots()}
 fixBots(){const want=Math.max(MINB,TOTAL-this.nh);let bots=[...this.ents.values()].filter(e=>e.bot);
  while(bots.length>want){const b=bots.pop();this.ents.delete(b.id)}
  while(bots.length<want){const id=this.n++;const b=this.spawn({id,name:'Bot'+id,ship:(Math.random()*12)|0,bot:true,sc:0,k:0,in:{a:0,th:1,f:0},tgt:0,wa:rnd(0,TAU)});this.ents.set(id,b);bots.push(b)}}
 die(e,by){if(by){by.sc+=e.bot?50:150;by.k++}e.sc=0;this.spawn(e);if(e.c)send(e.c,{t:'dead',by:by?by.name:''})}
 step(dt){this.t+=dt;const es=[...this.ents.values()];
  for(const e of es){
   if(e.bot){let n=null,nd=1e9;for(const o of es){if(o===e)continue;const d=(o.x-e.x)**2+(o.y-e.y)**2;if(d<nd){nd=d;n=o}}
    if(n&&nd<900*900){e.in.a=Math.atan2(n.y-e.y,n.x-e.x);e.in.f=nd<650*650?1:0}else{e.wa+=rnd(-.05,.05);e.in.a=e.wa;e.in.f=0}}
   if(e.inv>0)e.inv-=dt;e.cd-=dt;
   let da=((e.in.a-e.a+Math.PI*3)%TAU)-Math.PI;e.a+=Math.max(-5*dt,Math.min(5*dt,da));
   const th=e.in.th?1:0;e.vx+=Math.cos(e.a)*th*420*dt;e.vy+=Math.sin(e.a)*th*420*dt;const f=Math.pow(.5,dt*1.5);e.vx*=f;e.vy*=f;
   e.x+=e.vx*dt;e.y+=e.vy*dt;if(e.x<0||e.x>WS_){e.x=Math.max(0,Math.min(WS_,e.x));e.vx*=-.5}if(e.y<0||e.y>WS_){e.y=Math.max(0,Math.min(WS_,e.y));e.vy*=-.5}
   if(e.in.f&&e.cd<=0){e.cd=.25;this.bul.push({x:e.x+Math.cos(e.a)*20,y:e.y+Math.sin(e.a)*20,vx:Math.cos(e.a)*900+e.vx,vy:Math.sin(e.a)*900+e.vy,o:e.id,l:1.2})}}
  for(const b of this.bul){b.x+=b.vx*dt;b.y+=b.vy*dt;b.l-=dt;
   for(const e of es){if(e.id===b.o||e.inv>0||b.l<=0)continue;if((e.x-b.x)**2+(e.y-b.y)**2<24*24){b.l=0;e.hp-=20;if(e.hp<=0)this.die(e,this.ents.get(b.o))}}}
  this.bul=this.bul.filter(b=>b.l>0)}
 snap(){for(const e of this.hum.values()){const near=[],bs=[];
   for(const o of this.ents.values()){if(Math.abs(o.x-e.x)<VIEW&&Math.abs(o.y-e.y)<VIEW)near.push([o.id,o.x|0,o.y|0,+o.a.toFixed(2),o.hp|0,o.ship,o.bot?o.name:o.name,o.inv>0?1:0])}
   for(const b of this.bul)if(Math.abs(b.x-e.x)<VIEW&&Math.abs(b.y-e.y)<VIEW)bs.push([b.x|0,b.y|0]);
   const top=[...this.ents.values()].sort((a,b)=>b.sc-a.sc).slice(0,5).map(o=>[o.name,o.sc]);
   send(e.c,{t:'s',me:e.id,sc:e.sc,k:e.k,p:near,b:bs,top,room:this.id,n:this.nh})}}
}
const rooms=[];
function place(){let r=rooms.find(r=>r.nh<MAXH);if(!r){r=new Room(rooms.length+1);rooms.push(r)}return r}
function onMsg(c,m){
 if(m.t==='join'&&!c.e){const r=place();c.room=r;c.e=r.add(m.name,m.ship,c);send(c,{t:'hi',id:c.e.id,room:r.id,ws:WS_})}
 else if(m.t==='in'&&c.e){const i=c.e.in;i.a=+m.a||0;i.th=m.th?1:0;i.f=m.f?1:0}}
// ---------- HTTP + upgrade ----------
const srv=http.createServer((q,s)=>{if(q.url==='/status'){s.writeHead(200,{'content-type':'application/json','access-control-allow-origin':'*'});s.end(JSON.stringify({rooms:rooms.map(r=>({id:r.id,humans:r.nh,bots:r.ents.size-r.nh}))}))}else{s.writeHead(200,{'content-type':'text/plain'});s.end('Space of War server OK')}});
srv.on('upgrade',(q,sock)=>{const k=q.headers['sec-websocket-key'];if(!k){sock.destroy();return}
 sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+crypto.createHash('sha1').update(k+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')+'\r\n\r\n');
 const c={sock,buf:Buffer.alloc(0),dead:false,e:null,room:null};sock.setNoDelay(true);
 sock.on('data',d=>parse(c,d,onMsg));
 const end=()=>{if(c.dead)return;c.dead=true;if(c.room&&c.e)c.room.remove(c.e.id)};sock.on('close',end);sock.on('error',end)});
let last=Date.now(),sn=0;
setInterval(()=>{const now=Date.now(),dt=Math.min(.1,(now-last)/1000);last=now;sn++;for(const r of rooms){r.step(dt);if(r.nh&&sn%1===0)r.snap()}},TICK);
if(require.main===module)srv.listen(PORT,()=>console.log('Servidor na porta '+PORT));
module.exports={srv,rooms};

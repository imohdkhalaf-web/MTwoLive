import express from 'express'
import {Server} from 'socket.io'
import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {verifyToken,createClerkClient} from '@clerk/backend'
const {CLERK_PUBLISHABLE_KEY:key,CLERK_SECRET_KEY:secret,APP_ORIGIN,RENDER_EXTERNAL_URL,PORT=3000}=process.env
const origin=APP_ORIGIN||RENDER_EXTERNAL_URL||'http://localhost:'+PORT
const clerk=key&&secret&&createClerkClient({secretKey:secret,publishableKey:key})
const app=express(), server=createServer(app)
const io=new Server(server,{maxHttpBufferSize:180000,allowRequest:(req,cb)=>cb(null,!req.headers.origin||req.headers.origin===origin)})
app.use(express.static('public'))
app.get('/config',(_,res)=>res.json({key:clerk?key:null}))
app.get('/health',(_,res)=>res.json({ok:true}))
const rooms=new Map()
app.get('/live',(_,res)=>res.set('Cache-Control','no-store').json([...rooms.values()].filter(r=>r.public).map(r=>({
 code:r.code,title:r.title,category:r.category,thumb:r.thumb,alias:r.host.alias,avatar:r.host.avatar,count:r.viewers.size
}))))
io.use(async(s,next)=>{
 try{
 const token=s.handshake.auth.token
 if(token){
 if(!clerk)throw Error()
 const claims=await verifyToken(token,{secretKey:secret,authorizedParties:[origin]})
 const user=await clerk.users.getUser(claims.sub)
 s.identity='account:'+user.id
 s.avatar=user.hasImage?user.imageUrl:""
 s.alias=user.username||'Member-'+user.id.slice(-4)
 }
 s.identity??='guest:'+String(s.handshake.auth.device||s.id).slice(0,64)
 next()
 }catch{next(Error('Sign in again.'))}
})
io.on('connection',s=>{
 let room,last=0
 const count=()=>{
  room.peak=Math.max(room.peak||0,room.viewers.size)
  io.to(room.code).emit('count',room.viewers.size,room.peak)
 }
 const host=()=>room?.host===s
 const staff=()=>host()||room?.mods.has(s.id)
 function roster(){
  const list=[...room.viewers].map(id=>({id,signed:!!io.sockets.sockets.get(id)?.alias,name:io.sockets.sockets.get(id)?.label,mod:room.mods.has(id),asked:room.hands.has(id)}))
  room.host.emit('people',list)
  for(const id of room.mods)io.to(id).emit('people',list)
 }
 function announceGuest(){
  const list=[...room.guests.values()].map(({timer,...rest})=>rest)
  room.host.emit('seats',list)
  for(const id of room.viewers)io.to(id).emit('seats',list.filter(g=>g.phase==='live'||g.id===id))
  roster()
 }
 function dismiss(id){
  clearTimeout(room.guests.get(id)?.timer);room.guests.delete(id);announceGuest()
 }
 s.on('hand',up=>{
  if(!room?.viewers.has(s.id)||room.guests.has(s.id))return
  if(up===true)room.hands.set(s.id,s.label);else room.hands.delete(s.id)
  s.emit('raised',room.hands.has(s.id));roster()
 })
 s.on('inviteCam',id=>{
  if(!host()||room.guests.size>=4||!room.hands.has(id)||room.scene!=='liveView')return
  const g={id,name:room.hands.get(id),key:randomBytes(12).toString('hex'),phase:'invited',muted:false,volume:100}
  room.guests.set(id,g);room.hands.delete(id);io.to(id).emit('raised',false)
  g.timer=setTimeout(()=>dismiss(id),120000);announceGuest()
 })
 s.on('readyCam',(key,mode)=>{
  const g=room?.guests.get(s.id)
  if(g?.phase!=='invited'||g.key!==key||!['mic','cam','both'].includes(mode))return
  g.phase='ready';g.mode=mode;announceGuest()
 })
 s.on('seat',(id,key,action,value)=>{
  const g=room?.guests.get(id)
  if(!g||g.key!==key)return
  if(action==='leave'&&(s.id===id||staff()))return dismiss(id)
  if(!staff())return
  if(action==='air'&&host()&&g.phase==='ready'){clearTimeout(g.timer);g.phase='live'}
  else if(action==='mute')g.muted=!!value
  else if(action==='volume'&&host()&&Number.isFinite(value))g.volume=Math.min(200,Math.max(0,value))
  else return
  announceGuest()
 })
 s.on('manage',(id,action)=>{
  if(!staff()||!room.viewers.has(id)||s.id===id||(!host()&&room.mods.has(id)))return
  const other=io.sockets.sockets.get(id)
  if(!other)return
  if(action==='mod'&&host()&&other.alias){
   if(room.mods.has(id))room.mods.delete(id);else room.mods.add(id)
   other.emit('staff',room.mods.has(id));roster()
  }
  if(['kick','ban'].includes(action)){
   if(action==='ban')room.bans.add(other.identity)
   other.emit('removed',action);other.disconnect(true)
  }
 })
 s.on('pin',id=>{
  if(!staff())return
  const item=room.messages.get(id)
  if(!item&&id!==null)return
  room.pin=item||null;io.to(room.code).emit('pinned',room.pin)
 })
 s.on('recording',on=>{
  if(!host())return
  room.recording=on===true
  io.to(room.code).emit('recording',room.recording)
 })
 s.on('fx',name=>{
  if(host()&&room.scene==='liveView'&&['Pop','Zap','Boom','Ping'].includes(name))s.to(room.code).emit('fx',name)
 })
 let lastPic=0,lastAudio=0
 for(const event of ['guestFrame','guestSound'])s.on(event,(key,data)=>{
  const g=room?.guests.get(s.id)
  if(g?.phase!=='live'||g.key!==key||room.scene!=='liveView'||!Buffer.isBuffer(data))return
  if(event==='guestFrame'){
   if(g.mode==='mic'||Date.now()-lastPic<95||data.length>46000||data[0]!==255||data[1]!==216)return
   lastPic=Date.now();room.host.volatile.emit(event,key,data)
  }else{
   if(g.mode==='cam'||g.muted||Date.now()-lastAudio<18||!data.length||data.length>12000||data.length%2)return
   lastAudio=Date.now();s.to(room.code).volatile.emit(event,key,data)
  }
 })
 let lastHeart=0
 const broadcastPoll=()=>{
  const p=room.poll
  if(!p)return
  const totals=[0,0]
  for(const n of p.votes.values())totals[n]++
  io.to(room.code).emit('poll',{id:p.id,q:p.q,choices:p.choices,totals,closed:p.closed})
 }
 s.on('heart',()=>{
  if(!room||s===room.host||Date.now()-lastHeart<400)return
  lastHeart=Date.now();io.to(room.code).emit('heart')
 })
 s.on('createPoll',data=>{
  if(!room||s!==room.host||room.poll&&!room.poll.closed)return
  if(![data?.q,data?.a,data?.b].every(x=>typeof x==='string'&&x.trim()&&x.length<=100))return
  room.poll={id:randomBytes(8).toString('hex'),q:data.q,choices:[data.a,data.b],votes:new Map(),closed:false}
  broadcastPoll()
 })
 s.on('vote',(id,n)=>{
  const p=room?.poll
  if(!p||p.closed||p.id!==id||![0,1].includes(n)||s===room.host)return
  p.votes.set(s.id,n);broadcastPoll()
 })
 s.on('endPoll',()=>{
  if(room?.host!==s||!room.poll)return
  room.poll.closed=true;broadcastPoll()
 })
 s.on('scene',id=>{
  if(room?.host!==s||!['liveView','soon','brb','afk'].includes(id))return
  if(id!=='liveView')for(const gid of room.guests.keys())dismiss(gid)
 room.scene=id;io.to(room.code).emit('scene',id)
 })

 s.on('host',(options,ack)=>{
 const {title,thumb,category,visibility}=options||{}
 if(typeof ack!=='function')return
 if(!s.alias||room)return ack(null)
 const code=randomBytes(16).toString('hex')
 room={code,guests:new Map(),mods:new Set(),messages:new Map(),bans:new Set(),hands:new Map(),serial:0,vertical:options?.vertical===true,relay:options?.relay===true,public:visibility==='public',category:['Gaming','Chat','Creative'].includes(category)?category:'Chat',
 thumb:typeof thumb==='string'&&thumb.length<150000&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(thumb)?thumb:'',
 title:String(title||'Live studio').slice(0,60),host:s,viewers:new Set()}
 rooms.set(code,room);s.join(code);ack(code)
 })
 s.on('watch',(code,ack)=>{
 if(typeof ack!=='function')return
 const r=rooms.get(code)
 if(room||!r||r.bans.has(s.identity)||r.viewers.size>=5)return ack(null)
 room=r;r.viewers.add(s.id);s.label=(s.alias||'Viewer')+' #'+(++r.serial);s.join(code)
 ack({title:r.title,host:r.host.id,relay:r.relay,vertical:r.vertical,public:r.public,label:s.label});count();broadcastPoll();announceGuest();s.emit('recording',!!r.recording);s.emit('pinned',room.pin||null);s.emit('scene',r.scene||'liveView');if(!r.relay)r.host.emit('viewer',s.id)
 })
 for(const [event,max] of [['frame',110000],['sound',16000]]){
 let lastPacket=0
 s.on(event,data=>{
 if(room?.host!==s||!room.relay||event==="sound"&&room.scene!=='liveView'||!Buffer.isBuffer(data)||!data.length||data.length>max||data.length%2&&event==='sound')return
 if(Date.now()-lastPacket<(event==='frame'?60:12))return
 lastPacket=Date.now();s.to(room.code).volatile.emit(event,data)
 })
 }
 s.on('signal',(id,data)=>{
 if(room&&(s===room.host?room.viewers.has(id):room.host.id===id))
 io.to(id).emit('signal',s.id,data)
 })
 s.on('chat',msg=>{
 if(!room||!s.alias||typeof msg!=='string'||!msg.trim()||Date.now()-last<800)return
 last=Date.now()
 const item={name:s.alias,text:msg.trim().slice(0,200),id:randomBytes(6).toString('hex'),from:s.id}
 room.messages.set(item.id,item)
 if(room.messages.size>100)room.messages.delete(room.messages.keys().next().value)
 io.to(room.code).emit('chat',item.name,item.text,item.id,item.from)
 })
 s.on('disconnect',()=>{
 if(!room)return
 if(s===room.host){
 for(const g of room.guests.values())clearTimeout(g.timer);rooms.delete(room.code);io.to(room.code).emit('ended');io.in(room.code).disconnectSockets()
 }else{room.viewers.delete(s.id);room.hands.delete(s.id);room.mods.delete(s.id);dismiss(s.id);room.host.emit('gone',s.id);count()}
 })
})
server.listen(PORT)

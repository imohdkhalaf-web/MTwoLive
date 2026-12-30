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
 s.avatar=user.hasImage?user.imageUrl:""
 s.alias=user.username||'Member-'+user.id.slice(-4)
 }
 next()
 }catch{next(Error('Sign in again.'))}
})
io.on('connection',s=>{
 let room,last=0
 const count=()=>{
  room.peak=Math.max(room.peak||0,room.viewers.size)
  io.to(room.code).emit('count',room.viewers.size,room.peak)
 }
 // A raised hand is never permission to send images.
 const roster=()=>{
  if(!room)return
  room.host.emit('hands',[...room.hands].map(([id,name])=>({id,name})))
 }
 function announceGuest(){
  const g=room.guest
  const info=g?{name:g.name,phase:g.phase,key:g.key,corner:g.corner}:null
  room.host.emit('guestStatus',info)
  for(const id of room.viewers){
   const mine=g?.id===id
   io.to(id).emit('guestStatus',mine?{...info,mine:true}:g?.phase==='live'?info:null)
  }
 }
 function dismiss(){
  if(room.guest)clearTimeout(room.guest.timeout)
  room.guest=null;announceGuest();roster()
 }
 let lastPic=0
 s.on('hand',up=>{
  if(!room?.viewers.has(s.id)||room.guest?.id===s.id)return
  if(up===true)room.hands.set(s.id,s.label)
  else room.hands.delete(s.id)
  s.emit('raised',room.hands.has(s.id));roster()
 })
 s.on('inviteCam',id=>{
  if(!room||room.host!==s||room.guest||!room.hands.has(id)||room.scene!=='liveView')return
  room.guest={id,name:room.hands.get(id),key:randomBytes(12).toString('hex'),phase:'invited',corner:'tl'}
  room.hands.delete(id);io.to(id).emit('raised',false)
  room.guest.timeout=setTimeout(dismiss,90000)
  announceGuest();roster()
 })
 s.on('readyCam',key=>{
  const g=room?.guest
  if(!g||g.id!==s.id||g.key!==key||g.phase!=='invited'||room.scene!=='liveView')return
  g.phase='ready';announceGuest()
 })
 s.on('airCam',key=>{
  const g=room?.guest
  if(!g||room.host!==s||g.key!==key||g.phase!=='ready'||room.scene!=='liveView')return
  clearTimeout(g.timeout);g.phase='live';announceGuest()
 })
 s.on('cornerCam',(key,c)=>{
  if(room?.host!==s||!room.guest||room.guest.key!==key||!['tl','tr','bl','br'].includes(c))return
  room.guest.corner=c;announceGuest()
 })
 s.on('endCam',key=>{
  const g=room?.guest
  if(g&&g.key===key&&(room.host===s||g.id===s.id))dismiss()
 })
 s.on('guestFrame',(key,bytes)=>{
  const g=room?.guest
  if(!g||g.id!==s.id||g.phase!=='live'||g.key!==key||room.scene!=='liveView'||Date.now()-lastPic<90)return
  if(!Buffer.isBuffer(bytes)||bytes.length>45000||bytes[0]!==255||bytes[1]!==216)return
  lastPic=Date.now()
  s.to(room.code).volatile.emit('guestFrame',key,bytes)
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
  if(id!=='liveView'&&room.guest)dismiss()
 room.scene=id;io.to(room.code).emit('scene',id)
 })

 s.on('host',(options,ack)=>{
 const {title,thumb,category,visibility}=options||{}
 if(typeof ack!=='function')return
 if(!s.alias||room)return ack(null)
 const code=randomBytes(16).toString('hex')
 room={code,hands:new Map(),serial:0,relay:options?.relay===true,public:visibility==='public',category:['Gaming','Chat','Creative'].includes(category)?category:'Chat',
 thumb:typeof thumb==='string'&&thumb.length<150000&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(thumb)?thumb:'',
 title:String(title||'Live studio').slice(0,60),host:s,viewers:new Set()}
 rooms.set(code,room);s.join(code);ack(code)
 })
 s.on('watch',(code,ack)=>{
 if(typeof ack!=='function')return
 const r=rooms.get(code)
 if(room||!r||r.viewers.size>=5)return ack(null)
 room=r;r.viewers.add(s.id);s.label=(s.alias||'Viewer')+' #'+(++r.serial);s.join(code)
 ack({title:r.title,host:r.host.id,relay:r.relay,public:r.public,label:s.label});count();broadcastPoll();announceGuest();s.emit('scene',r.scene||'liveView');if(!r.relay)r.host.emit('viewer',s.id)
 })
 for(const [event,max] of [['frame',110000],['sound',16000]]){
 let lastPacket=0
 s.on(event,data=>{
 if(room?.host!==s||!room.relay||room.scene!=='liveView'||!Buffer.isBuffer(data)||!data.length||data.length>max||data.length%2&&event==='sound')return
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
 last=Date.now();io.to(room.code).emit('chat',s.alias,msg.trim().slice(0,200))
 })
 s.on('disconnect',()=>{
 if(!room)return
 if(s===room.host){
 clearTimeout(room.guest?.timeout);rooms.delete(room.code);io.to(room.code).emit('ended');io.in(room.code).disconnectSockets()
 }else{room.viewers.delete(s.id);room.hands.delete(s.id);if(room.guest?.id===s.id)dismiss();else roster();room.host.emit('gone',s.id);count()}
 })
})
server.listen(PORT)

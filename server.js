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
 const count=()=>io.to(room.code).emit('count',room.viewers.size)
 s.on('host',(options,ack)=>{
 const {title,thumb,category,visibility}=options||{}
 if(typeof ack!=='function')return
 if(!s.alias||room)return ack(null)
 const code=randomBytes(16).toString('hex')
 room={code,public:visibility==='public',category:['Gaming','Chat','Creative'].includes(category)?category:'Chat',
 thumb:typeof thumb==='string'&&thumb.length<150000&&/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(thumb)?thumb:'',
 title:String(title||'Live studio').slice(0,60),host:s,viewers:new Set()}
 rooms.set(code,room);s.join(code);ack(code)
 })
 s.on('watch',(code,ack)=>{
 if(typeof ack!=='function')return
 const r=rooms.get(code)
 if(room||!r||r.viewers.size>=5)return ack(null)
 room=r;r.viewers.add(s.id);s.join(code)
 ack({title:r.title,host:r.host.id});count();r.host.emit('viewer',s.id)
 })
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
 rooms.delete(room.code);io.to(room.code).emit('ended');io.in(room.code).disconnectSockets()
 }else{room.viewers.delete(s.id);room.host.emit('gone',s.id);count()}
 })
})
server.listen(PORT)

const $=id=>document.getElementById(id), note=t=>$('notice').textContent=t
const code=location.hash.slice(1), v=$('video'), peers=new Map()
let stream,socket,active=false
if(code){$('studio').hidden=true;$('watch').hidden=false;$('heading').textContent='Private invitation';note('Tap Watch stream to join. Your camera stays off.')}
$('join').onsubmit=e=>{
 e.preventDefault()
 const id=$('url').value.trim().split('#').pop()
 if(/^[a-f0-9]{32}$/.test(id)){location.hash=id;location.reload()}else note('Check the invite link.')
}
function loadScript(src,key){
 return new Promise((resolve,reject)=>{
  const tag=document.createElement('script')
  tag.crossOrigin='anonymous'
  if(key)tag.dataset.clerkPublishableKey=key
  tag.onload=resolve
  tag.onerror=()=>reject(new Error('Clerk script failed'))
  tag.src=src
  document.head.append(tag)
 })
}
async function setup(){
 const {key}=await (await fetch('/config',{cache:'no-store'})).json()
 if(!key){note('Clerk is not configured. Camera preview is available locally.');return false}
 const domain=atob(key.split('_')[2].replace(/-/g,'+').replace(/_/g,'/')).replace(/\$$/,'')
 if(!/^[a-z0-9.-]+$/i.test(domain))throw Error('Invalid Clerk domain')
 const base='https://'+domain+'/npm/@clerk/'
 await loadScript(base+'ui@1/dist/ui.browser.js')
 await loadScript(base+'clerk-js@6/dist/clerk.browser.js',key)
 await window.Clerk.load({ui:{ClerkUI:window.__internal_ClerkUICtor}})
 const user=Clerk.user?.id
 if(user){$('login').hidden=true;Clerk.mountUserButton($('account'))}
 Clerk.addListener(x=>{if(x.user?.id!==user)location.replace('/')})
 return true
}
const authReady=setup().catch(()=>{note('Could not load sign-in. Refresh the page and try again.');return false})
$('login').onclick=async()=>{
 const login=$('login')
 login.disabled=true
 login.textContent='Loading…'
 try{if(await authReady)await Clerk.openSignIn()
 else note('Sign-in unavailable. Refresh the page and check Clerk setup.')}
 catch{note('Could not open sign-in. Refresh and retry.')}
 finally{login.disabled=false;login.textContent='Sign in'}
}
let thumb='',list=[],mode='Home',source,cam,audio,frame,locked=false,sharing=false
const mix=$('mix'),ctx=mix.getContext('2d'),box={x:920,y:440,w:320}
const followed=new Set()
try{
 const saved=JSON.parse(localStorage.getItem('mtwo.follow')||'[]')
 if(Array.isArray(saved))for(const alias of saved)if(typeof alias==='string')followed.add(alias)
}catch{/* Navigation and in-memory follows work without storage. */}
function element(parent,tag,text,cls){
 const e=document.createElement(tag);e.className=cls||'';e.textContent=text;parent.append(e);return e
}
function render(){
 const root=$('cards');root.replaceChildren()
 const q=$('search').value.toLowerCase(),f=$('filter').value
 const items=list.filter(r=>(r.title+' '+r.alias).toLowerCase().includes(q)&&(f==='All'||f===r.category||f==='Following'&&followed.has(r.alias)))
 items.sort((a,b)=>Number(followed.has(b.alias))-Number(followed.has(a.alias))||b.count-a.count)
 for(const r of items){
 const card=element(root,'article',''),art=element(card,'div','','art')
 if(r.thumb)element(art,'img','').src=r.thumb
 else element(art,'b','M2')
 element(art,'small',r.category+' · '+r.count+' watching')
 element(card,'h3',r.title)
 const row=element(card,'div','','row'),a=element(row,'span',r.alias[0],'avatar')
 if(r.avatar?.startsWith('https://')){a.style.backgroundImage='url('+JSON.stringify(r.avatar)+')';a.textContent=''}
 element(row,'span','@'+r.alias)
 element(row,'button',followed.has(r.alias)?'Following':'+ Follow').onclick=()=>{
 followed.has(r.alias)?followed.delete(r.alias):followed.add(r.alias)
 try{localStorage.setItem('mtwo.follow',JSON.stringify([...followed]))}catch{note('Following changes last until you reload this page.')}render()}
 element(card,'button','Watch live','red').onclick=()=>{location.hash=r.code;location.reload()}
 }
 if(!items.length)element(root,'div',q||f!=='All'?'No matching streams right now.':'No public streams yet. Start one or join with an invite.','',).id='empty'
 $('alerts').textContent='Alerts'+(list.some(r=>followed.has(r.alias))?' •':'')
}
async function refresh(){
 if($('home').hidden)return
 try{list=await (await fetch('/live')).json();render()}catch{note('Cannot load streams. Retrying…')}
}
$('filter').onchange=$('search').oninput=render
function browse(name){
 scrollTo(0,0);mode=name;$('hero').hidden=name!=='Home';$('feed').textContent=name==='Home'?'Live now':name==='Alerts'?'Following · live now':name
 $('filter').value=name==='Alerts'?'Following':'All';$('search').value='';render()
 if(name==='Explore')$('search').focus()
}
$('front').onclick=()=>browse('Home')
$('explore').onclick=()=>browse('Explore')
$('alerts').onclick=()=>browse('Alerts')
$('profile').onclick=()=>window.Clerk?.user?Clerk.openUserProfile():$('login').click()
function enter(){
 $('tabs').hidden=$('home').hidden=true;$('room').hidden=false;$('stop').hidden=false;scrollTo(0,0)
}
$('create').onclick=$('start').onclick=()=>{enter();note(!navigator.mediaDevices?.getDisplayMedia?'Screen sharing is unavailable here. Try desktop Chrome or Edge.':'Preview before going live. Hide notifications and private windows.')}
if(!navigator.mediaDevices?.getDisplayMedia)$('screen').textContent='Share screen · unavailable'
if(code)enter();else{refresh();setInterval(refresh,8000)}
$('visibility').onchange=()=>$('hint').textContent=$('visibility').value==='public'?'Anyone can find and watch this stream on Home.':'Anyone with the link can watch.'
$('file').onchange=async()=>{
 try{
 const img=await createImageBitmap($('file').files[0]),c=document.createElement('canvas')
 c.width=480;c.height=270
 const k=Math.max(480/img.width,270/img.height),w=k*img.width,h=k*img.height
 c.getContext('2d').drawImage(img,(480-w)/2,(270-h)/2,w,h);img.close()
 thumb=c.toDataURL('image/jpeg',.68);$('thumb').src=thumb;$('thumb').hidden=false
 }catch{note('Choose a JPG or PNG thumbnail.')}
}
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v))
function move(x,y,w){
 if(locked)return
 box.w=clamp(w,120,720);box.x=clamp(x,0,1280-box.w);box.y=clamp(y,0,720-box.w*.75);$('size').value=box.w
}
$('size').oninput=e=>move(box.x,box.y,+e.target.value)
$('reset').onclick=()=>move(920,440,320)
$('lock').onclick=()=>{locked=!locked;$('lock').textContent=locked?'Unlock':'Lock';$('corner').disabled=$('size').disabled=$('reset').disabled=locked}
const points=new Map()
let drag
function pos(e){const r=mix.getBoundingClientRect();return [(e.clientX-r.left)*1280/r.width,(e.clientY-r.top)*720/r.height]}
function distance(){const [a,b]=points.values();return Math.hypot(a[0]-b[0],a[1]-b[1])||1}
mix.onpointerdown=e=>{
 if(!cam||locked||points.size>=2)return
 const [x,y]=pos(e),dx=x-box.x,dy=y-box.y
 if(!points.size&&(dx<0||dy<0||dx>box.w||dy>box.w*.75))return
 mix.setPointerCapture(e.pointerId);points.set(e.pointerId,[x,y])
 drag={...box,dx,dy,corner:dx>box.w-68&&dy>box.w*.75-68,d:points.size===2?distance():0}
}
mix.onpointermove=e=>{
 if(!points.has(e.pointerId)||!drag)return
 const p=pos(e);points.set(e.pointerId,p)
 if(points.size===2)move(drag.x,drag.y,drag.w*distance()/drag.d)
 else if(drag.corner)move(drag.x,drag.y,p[0]-drag.x)
 else move(p[0]-drag.dx,p[1]-drag.dy,drag.w)
}
mix.onpointerup=mix.onpointercancel=()=>{points.clear();drag=null}
for(const [id,d] of [['plus',1],['minus',-1],['zero',0]])$(id).onclick=()=>{
 $('counter').checked=true;$('number').textContent=d?Math.max(0,+$('number').textContent+d):0
}
function halt(s){s?.getTracks().forEach(t=>t.stop())}
async function player(s){
 const el=document.createElement('video');el.muted=el.playsInline=true;el.srcObject=s
 try{await el.play();return el}catch(e){halt(s);throw e}
}
function paint(){
 ctx.fillStyle='#07070b';ctx.fillRect(0,0,1280,720)
 const k=Math.min(1280/source.videoWidth,720/source.videoHeight),w=source.videoWidth*k,h=source.videoHeight*k
 if(source.readyState>=2)ctx.drawImage(source,(1280-w)/2,(720-h)/2,w,h)
 if(cam?.readyState>=2){
 const {x,y,w}=box
 ctx.drawImage(cam,x,y,w,w*.75);ctx.strokeStyle='#ff3255';ctx.lineWidth=5;ctx.strokeRect(x,y,w,w*.75)
 if(!locked){ctx.fillStyle='#ff3255';ctx.fillRect(x+w-22,y+w*.75-22,22,22)}
 }
 if($('counter').checked){
 const t=($('label').value||'Count')+'   '+$('number').textContent
 ctx.font='bold 36px system-ui';ctx.fillStyle='#13131eed';ctx.fillRect(26,620,ctx.measureText(t).width+48,72)
 ctx.fillStyle='white';ctx.fillText(t,50,668)
 }
}
$('face').onclick=async()=>{
 if(cam){halt(cam.srcObject);cam=null;$('face').textContent='Add facecam';return}
 $('face').disabled=true
 try{cam=await player(await navigator.mediaDevices.getUserMedia({video:{aspectRatio:4/3}}));$('corner').onchange();$('face').textContent='Hide facecam';note('Drag the camera, pinch, pull its red corner or use the slider.')}
 catch{note('Camera unavailable. Screen sharing continues.')}
 finally{$('face').disabled=false}
}
async function preview(display){
 $('sources').hidden=true
 try{
 sharing=display
 source=await player(await (display?navigator.mediaDevices.getDisplayMedia({video:true,audio:false}):navigator.mediaDevices.getUserMedia({video:true})))
 source.srcObject.getVideoTracks()[0].onended=()=>{closeAll();location.href='/'}
 mix.hidden=false;paint();frame=setInterval(paint,40);stream=mix.captureStream(25)
 $('state').textContent='PREVIEW';$('tools').hidden=false;$('faceTools').hidden=!display;$('go').disabled=false
 $('stop').textContent='Stop preview';note('Preview only. Enable your microphone before going live if you want audio.')
 }catch{closeAll();mix.hidden=true;$('sources').hidden=false;note('Preview unavailable. Check permissions or try a different browser.')}
}
$('screen').onclick=()=>navigator.mediaDevices?.getDisplayMedia?preview(true):note('Screen capture is unavailable in this browser. Try desktop Chrome or Edge.')
$('preview').onclick=()=>preview(false)
let context,shifter,meterFrame,outputTrack
const pitchModule=`
class Pitch extends AudioWorkletProcessor{
 constructor(){
  super()
  this.buf=new Float32Array(16384)
  this.pos=this.phase=0
  this.span=Math.round(sampleRate*.055)
  this.speed=1
  this.port.onmessage=e=>this.speed=2**(e.data/12)
 }
 read(phase){
  const i=this.pos-8-phase*this.span,n=Math.floor(i),f=i-n
  return this.buf[n&16383]*(1-f)+this.buf[(n+1)&16383]*f
 }
 process(inputs,outputs){
  const x=inputs[0][0],y=outputs[0][0]
  for(let i=0;i<y.length;i++){
   const v=x?x[i]:0
   this.buf[this.pos&16383]=v
   const a=this.phase,b=(a+.5)%1,w=.5-.5*Math.cos(2*Math.PI*a)
   y[i]=this.speed===1?v:this.read(a)*w+this.read(b)*(1-w)
   this.phase=(a+(1-this.speed)/this.span+1)%1
   this.pos++
  }
  return true
 }
}
registerProcessor('voice-pitch',Pitch)`
$('pitch').oninput=()=>{
 const n=Number($('pitch').value)
 $('tone').textContent=n===0?'Natural':(n>0?'High +':'Low ')+n
 shifter?.port.postMessage(n)
}
$('natural').onclick=()=>{$('pitch').value=0;$('pitch').oninput()}
async function enableAudio(){
 context=new AudioContext()
 const ready=context.resume()
 try{
 audio=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false})
 await ready
 const input=context.createMediaStreamSource(audio),out=context.createMediaStreamDestination()
 const url=URL.createObjectURL(new Blob([pitchModule],{type:'text/javascript'}))
 try{
  await context.audioWorklet.addModule(url)
  shifter=new AudioWorkletNode(context,'voice-pitch',{outputChannelCount:[1]})
  input.connect(shifter).connect(out)
  $('voice').hidden=false
 }catch{
  input.connect(out)
  $('plain').hidden=false
 }finally{URL.revokeObjectURL(url)}
 outputTrack=out.stream.getAudioTracks()[0]
 stream.addTrack(outputTrack)
 const meter=context.createAnalyser(),data=new Float32Array(512)
 meter.fftSize=512;input.connect(meter)
 function tick(){
  meter.getFloatTimeDomainData(data)
  $('level').value=Math.min(1,Math.sqrt(data.reduce((a,x)=>a+x*x,0)/512)*5)
  meterFrame=requestAnimationFrame(tick)
 }
 tick();$('meter').hidden=false;$('mic').textContent='Mute mic'
 audio.getAudioTracks()[0].onended=()=>{outputTrack.enabled=false;note('Mic disconnected. Restart preview to reconnect.')}
 }catch(e){halt(audio);audio=null;context.close();context=null;throw e}
}
$('mic').onclick=async()=>{
 if(!audio){
 $('mic').disabled=$('go').disabled=true
 try{await enableAudio()}catch{note('Allow microphone access and try again.')}
 finally{$('mic').disabled=$('go').disabled=false}
 return
 }
 const t=audio.getAudioTracks()[0]
 outputTrack.enabled=t.enabled=!t.enabled
 $('mic').textContent=t.enabled?'Mute mic':'Unmute mic'
}
$('only').onclick=async()=>{
 $('sources').hidden=true
 stream=new MediaStream()
 try{
 await enableAudio()
 $('state').textContent='MIC ONLY · PREVIEW'
 $('tools').hidden=false;$('faceTools').hidden=true
 $('counter').closest('.row').hidden=$('number').closest('.row').hidden=true
 $('go').disabled=false;$('stop').textContent='Stop preview'
 note('Audio only. Your camera is off. Watch the mic meter as you speak.')
 }catch{$('sources').hidden=false;note('Allow microphone access to use Mic only.')}
}
$('corner').onchange=()=>{
 const c=$('corner').value
 move(c.endsWith('r')?1280-box.w-24:24,c.startsWith('b')?696-box.w*.75:24,box.w)
}
function closeAll(){
 cancelAnimationFrame(meterFrame);context?.close();context=null
 $('tools').hidden=true
 clearInterval(frame);halt(source?.srcObject);halt(cam?.srcObject);halt(audio);mix.hidden=true;$('badge').hidden=true
 active=false;stream?.getTracks().forEach(t=>t.stop());peers.forEach(p=>p.close());peers.clear();socket?.disconnect()
}
window.addEventListener('pagehide',closeAll)
$('stop').onclick=()=>{closeAll();location.href='/'}
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('invite').value);note('Invite copied. Anyone with this link can watch.')}catch{$('invite').select();note('Copy the selected invite.')}}
function peer(id){
 const p=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})
 peers.set(id,p)
 p.pending=[]
 p.onicecandidate=e=>{if(e.candidate)socket.emit('signal',id,{ice:e.candidate.toJSON()})}
 p.onconnectionstatechange=()=>{if(p.connectionState==='failed')note('Video connection failed. Try another network.')}
 p.ontrack=e=>{v.srcObject=e.streams[0];v.hidden=false;v.style.height=v.srcObject.getVideoTracks().length?'100%':'60px';v.controls=true;v.play().catch(()=>note('Tap play on the video.'))}
 return p
}
function end(){
 closeAll();v.srcObject=null;v.hidden=true;$('state').textContent='OFFLINE'
 $('studio').hidden=$('invite').hidden=$('copy').hidden=$('watch').hidden=true
 $('stop').hidden=false;$('stop').textContent='Back to studio'
 $('message').disabled=$('send').disabled=true;note('Stream ended or connection lost.')
}
async function connect(){
 if(!code&&$('visibility').value==='public'&&window.Clerk?.session&&!confirm('Go public? Anyone can watch your video and hear an enabled mic.'))return
 if(typeof window.io!=='function')return note('Live connection is still loading. Please retry or reload.')
 if(!code&&!window.Clerk?.session)return $('login').click()
 const btn=$(code?'watch':'go');btn.disabled=true
 let token
 try{token=await window.Clerk?.session?.getToken()}catch{btn.disabled=false;return note('Please sign in again.')}
 socket=io({auth:{token},reconnection:false})
 socket.on('connect_error',()=>{btn.disabled=false;note('Connection failed. Check sign-in and server settings.')})
 socket.on('disconnect',()=>{if(active)end()})
 socket.on('ended',end)
 socket.on('viewer',async id=>{
 const p=peer(id);stream.getTracks().forEach(t=>p.addTrack(t,stream))
 await p.setLocalDescription(await p.createOffer());socket.emit("signal",id,p.localDescription.toJSON())
 })
 socket.on('gone',id=>{peers.get(id)?.close();peers.delete(id)})
 socket.on('signal',async(id,data)=>{
 try{
 if(code&&id!==socket.hostId)return
 const p=peers.get(id)||(code?peer(id):null)
 if(!p)return
 if(data.ice){
 if(!p.remoteDescription)p.pending.push(data.ice)
 else await p.addIceCandidate(data.ice)
 return
 }
 await p.setRemoteDescription(data)
 if(code){await p.setLocalDescription(await p.createAnswer());socket.emit("signal",id,p.localDescription.toJSON())}
 for(const c of p.pending.splice(0))await p.addIceCandidate(c)
 }catch{note('Could not negotiate video. Rejoin the stream.')}
 })
 socket.on('count',n=>$('count').textContent=' · '+n+' watching')
 socket.on('chat',(name,msg)=>{
 const row=document.createElement('p'),b=document.createElement('em')
 b.textContent=name+' ';row.append(b,msg);$('log').append(row)
 if($('log').children.length>100)$('log').firstChild.remove()
 $('log').scrollTop=$('log').scrollHeight
 })
 socket.on('connect',()=>socket.emit(code?'watch':'host',code||{title:$('title').value,visibility:$('visibility').value,category:$('category').value,thumb},r=>{
 if(!r){socket.disconnect();btn.disabled=false;return note('Room unavailable, full, or sign-in required.')}
 active=true;btn.hidden=true;$('stop').hidden=false;$('state').textContent='🔴 LIVE'
 $('message').disabled=$('send').disabled=!token
 if(code){socket.hostId=r.host;$('heading').textContent=r.title;note('Connecting to video…');v.onplaying=()=>note(v.srcObject?.getVideoTracks().length?'Watching live.':'Listening live · mic only.')}
 else{
 $('settings').hidden=true;$('badge').hidden=false;$('state').hidden=true;$('mic').disabled=!audio;$('title').disabled=true;$('stop').textContent='End stream'
 $('invite').value=location.origin+'/#'+r;$('invite').hidden=$('copy').hidden=false;note('You are live. Check your stream before sharing the link.')
 }
 }))
}
$('go').onclick=$('watch').onclick=connect
$('chat').onsubmit=e=>{e.preventDefault();if(active){socket.emit('chat',$('message').value);$('message').value=''}}

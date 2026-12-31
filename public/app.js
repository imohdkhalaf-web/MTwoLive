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
 box.w=clamp(w,120,720);box.x=clamp(x,0,W()-box.w);box.y=clamp(y,0,H()-box.w*.75);$('size').value=box.w
}
$('size').oninput=e=>move(box.x,box.y,+e.target.value)
$('reset').onclick=()=>move(W()-360,H()-280,320)
$('lock').onclick=()=>{locked=!locked;$('lock').textContent=locked?'Unlock':'Lock';$('corner').disabled=$('size').disabled=$('reset').disabled=locked}
const points=new Map()
let drag
function pos(e){const r=mix.getBoundingClientRect();return [(e.clientX-r.left)*W()/r.width,(e.clientY-r.top)*H()/r.height]}
function distance(){const [a,b]=points.values();return Math.hypot(a[0]-b[0],a[1]-b[1])||1}
mix.onpointerdown=e=>{
 if(scene!=='liveView'||textDrag)return
 const [tx,ty]=pos(e),b=labelBox
 if(caption&&!points.size&&tx>=b.x&&tx<=b.x+b.w&&ty>=b.y&&ty<=b.y+b.h){
  textDrag={id:e.pointerId,x:tx-b.x,y:ty-b.y};mix.setPointerCapture(e.pointerId);return
 }
 if(!cam||locked||points.size>=2)return
 const [x,y]=pos(e),dx=x-box.x,dy=y-box.y
 if(!points.size&&(dx<0||dy<0||dx>box.w||dy>box.w*.75))return
 mix.setPointerCapture(e.pointerId);points.set(e.pointerId,[x,y])
 drag={...box,dx,dy,corner:dx>box.w-68&&dy>box.w*.75-68,d:points.size===2?distance():0}
}
mix.onpointermove=e=>{
 if(textDrag?.id===e.pointerId){
 const [x,y]=pos(e);labelBox.x=x-textDrag.x;labelBox.y=y-textDrag.y;return
 }
 if(!points.has(e.pointerId)||!drag)return
 const p=pos(e);points.set(e.pointerId,p)
 if(points.size===2)move(drag.x,drag.y,drag.w*distance()/drag.d)
 else if(drag.corner)move(drag.x,drag.y,p[0]-drag.x)
 else move(p[0]-drag.dx,p[1]-drag.dy,drag.w)
}
mix.onpointerup=mix.onpointercancel=()=>{textDrag=null;points.clear();drag=null}
for(const [id,d] of [['plus',1],['minus',-1],['zero',0]])$(id).onclick=()=>{
 $('counter').checked=true;$('number').textContent=d?Math.max(0,+$('number').textContent+d):0
}
function halt(s){s?.getTracks().forEach(t=>t.stop())}
async function player(s){
 const el=document.createElement('video');el.muted=el.playsInline=true;el.srcObject=s
 try{await el.play();return el}catch(e){halt(s);throw e}
}
let scene='liveView',rotation=0,facing='user',caption='',textDrag=null,started=0
const labelBox={x:70,y:112,w:0,h:0}
const mini=document.createElement('canvas')
mini.width=96;mini.height=54
const filters={Mono:'grayscale(1)',Neon:'saturate(2.6) hue-rotate(50deg)',Ice:'hue-rotate(170deg)',Sunset:'sepia(.6) saturate(1.8)',Negative:'invert(1)',Retro:'sepia(.9) contrast(1.3)'}
function drawFeed(el,x,y,w,h,effect){
 const name=effect?$('look').value:'Original'
 ctx.save()
 ctx.filter=filters[name]||'none'
 if(name==='Pixel'){
  mini.getContext('2d').drawImage(el,0,0,96,54)
  ctx.imageSmoothingEnabled=false;ctx.drawImage(mini,x,y,w,h)
 }else ctx.drawImage(el,x,y,w,h)
 if(name==='Laser'){
  if(!sharing||el===cam)track(el)
  ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip()
  ctx.shadowColor='#ff0035';ctx.shadowBlur=20
  for(const i of [-1,1]){
   const eye=eyes?.[i===-1?0:1],a=x+w*(eye?.x??(.5+i*.105)),b=y+h*(eye?.y??.43)
   ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(x+w*(.5+i*.7),y+h*(.65+.12*Math.sin(performance.now()/500)))
   ctx.lineWidth=w*.018;ctx.strokeStyle='#ff0035';ctx.stroke()
   ctx.strokeStyle='white';ctx.lineWidth=w*.005;ctx.stroke()
  }
 }
 ctx.restore()
}
function card(){
 ctx.save();ctx.scale(W()/1280,H()/720)
 const g=ctx.createLinearGradient(0,0,1280,720)
 g.addColorStop(0,'#10091c');g.addColorStop(1,scene==='soon'?'#981139':'#3932aa')
 ctx.fillStyle=g;ctx.fillRect(0,0,1280,720);ctx.restore();if(background){backdrop();ctx.fillStyle='#0909168c';ctx.fillRect(0,0,W(),H())}
 ctx.save();ctx.textAlign='center';ctx.fillStyle='white'
 ctx.font='bold 32px system-ui';ctx.fillText('◉  MtwoLive',W()/2,H()*.31)
 ctx.font='900 98px system-ui';ctx.fillText(cards[scene],W()/2,H()*.55,W()*.9)
 ctx.font='34px system-ui';ctx.fillText($('title').value||'Stay tuned',W()/2,H()*.68,W()*.88)
 ctx.fillRect(W()/2-200+300*(1+Math.sin(performance.now()/800))/2,H()*.76,100,7);ctx.restore()
}
function syncMic(){
 if(!audio||!outputTrack)return
 const on=scene==='liveView'&&audio.getAudioTracks()[0].enabled
 outputTrack.enabled=on
 $('mic').textContent=on?'Mute mic':'Unmute mic'
}
for(const id of ['liveView','soon','brb','afk'])$(id).onclick=()=>{
 scene=id
 for(const k of Object.keys(cards))$(k).classList.toggle('red',id===k)
 if(id!=='liveView'&&audio)audio.getAudioTracks()[0].enabled=false
 $('mic').disabled=id!=='liveView'||(active&&!audio)
 syncMic();paint();showCard(id);if(active)socket.emit('scene',id)
 note(id==='liveView'?'Video showing. Check your mic before speaking.':'Video covered and mic muted. Capture stays active. Tap Resume to return.')
}
$('rotate').onclick=()=>{rotation=(rotation+1)%4; $('rotate').textContent='Rotate · '+rotation*90+'°'}
$('apply').onclick=()=>{caption=$('caption').value.trim()}
$('clearText').onclick=()=>{caption=$('caption').value=''}
function drawLabel(){
 if(!caption)return
 const b=labelBox,size=+$('fontSize').value
 ctx.save();ctx.font='bold '+size+'px system-ui';ctx.textBaseline='middle'
 b.w=Math.min(W()-30,ctx.measureText(caption).width+40);b.h=size+30
 b.x=clamp(b.x,0,W()-b.w);b.y=clamp(b.y,0,H()-b.h)
 ctx.fillStyle='#090914cc';ctx.fillRect(b.x,b.y,b.w,b.h)
 ctx.fillStyle=$('ink').value;ctx.fillText(caption,b.x+20,b.y+b.h/2,b.w-40);ctx.restore()
}
let picked,peak=0,gain,testRecorder,testURL,measuring=false
const cards={liveView:'',soon:'Starting Soon',brb:'Be Right Back',afk:'Away from keyboard'}
function showCard(id){
 blocked=id!=='liveView';$('guestPanel').hidden=blocked;updateHand()
 relayEpoch++;stopRelayAudio();if(code&&id!=='liveView')mix.hidden=true
 $('cover').textContent=cards[id]||''
 $('cover').hidden=id==='liveView'||!code
}
function attachRoom(){
 setupGuests()
 receiveRelay()
 socket.on('scene',id=>{if(code){showCard(id);if(id!=='liveView'&&!socket.relay)setTimeout(()=>{if(v.videoWidth&&blocked)$('cover').hidden=true},900)}})
 socket.on('heart',()=>{
 hearts++
 const h=element($('stage'),'span','♥','love')
 h.style.left=(50+Math.random()*42)+'%';setTimeout(()=>h.remove(),1700)
 })
 socket.on('poll',p=>{
 const box=$('pollbox')
 box.hidden=false;box.replaceChildren()
 element(box,'h3',p.q)
 p.choices.forEach((opt,i)=>{
 const b=element(box,'button',opt+' · '+p.totals[i])
 b.disabled=!code||p.closed
 b.setAttribute('aria-pressed',String(picked===p.id+i))
 b.onclick=()=>{picked=p.id+i;socket.emit('vote',p.id,i)}
 })
 if(p.closed)element(box,'p','Poll closed')
 else if(!code)element(box,'button','Close poll').onclick=()=>socket.emit('endPoll')
 $('newPoll').disabled=!p.closed
 })
}
$('heart').onclick=()=>socket.emit('heart')
$('newPoll').onclick=()=>{$('ask').hidden=!$('ask').hidden}
$('publishPoll').onclick=()=>{
 const [q,a,b]=['question','choiceA','choiceB'].map(k=>$(k).value.trim())
 if(!q||!a||!b||a===b)return note('Enter a question and two different choices.')
 socket.emit('createPoll',{q,a,b});$('ask').hidden=true
}
$('share').onclick=async()=>{
 try{if(navigator.share)await navigator.share({title:'MtwoLive',url:$('invite').value})
 else $('copy').click()}catch(e){if(e.name!=='AbortError')$('copy').click()}
}
function wide(on){
 $('stage').classList.toggle('wide',on)
 $('full').textContent=on?'✕':'⛶'
 document.body.style.overflow=on?'hidden':''
}
document.addEventListener('fullscreenchange',()=>wide(!!document.fullscreenElement))
document.addEventListener('keydown',e=>{if(e.key==='Escape')wide(false)})
$('full').onclick=async()=>{
 const stage=$('stage')
 if(document.fullscreenElement){await document.exitFullscreen();return}
 if(stage.classList.contains('wide'))return wide(false)
 wide(true)
 try{await stage.requestFullscreen?.()}catch{/* Keep in-page fullscreen. */}
}
$('volume').oninput=()=>{
 $('percent').textContent=$('volume').value+'%'
 if(gain)gain.gain.setTargetAtTime(+$('volume').value/100,context.currentTime,.015)
}
function stopTest(){
 $('testAudio').pause()
 if(testURL)URL.revokeObjectURL(testURL)
 $('testAudio').hidden=true
}
$('testMic').onclick=async()=>{
 if(active||measuring)return
 if(!outputTrack?.enabled)return $('micResult').textContent='Resume and unmute your mic first.'
 stopTest();measuring=true
 $('go').disabled=$('testMic').disabled=true
 let max=0,chunks=[]
 $('micResult').textContent='Speak for three seconds…'
 const id=setInterval(()=>max=Math.max(max,$('level').value),50)
 try{
 await context.resume()
 if(window.MediaRecorder){
 testRecorder=new MediaRecorder(new MediaStream([outputTrack]))
 testRecorder.ondataavailable=e=>chunks.push(e.data)
 testRecorder.onstop=()=>{
 if(!chunks.length||active)return
 testURL=URL.createObjectURL(new Blob(chunks,{type:testRecorder.mimeType}))
 $('testAudio').src=testURL;$('testAudio').hidden=false
 }
 testRecorder.start()
 }
 }catch{}
 setTimeout(()=>{
 clearInterval(id);if(testRecorder?.state==='recording')testRecorder.stop()
 $('micResult').textContent=max>.015?'Sound detected.':'No signal. Check mic permission and volume.'
 measuring=false;$('go').disabled=$('testMic').disabled=false
 },3000)
}
let eyes,lastSample=0,detector
$('look').onchange=async()=>{
 eyes=null;$('tracker').textContent=''
 if($('look').value!=='Laser'||detector)return
 $('tracker').textContent='Loading on-device eye tracking…'
 try{
 const path='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14'
 const {FaceDetector,FilesetResolver}=await import(path+'/vision_bundle.mjs')
 detector=await FaceDetector.createFromOptions(await FilesetResolver.forVisionTasks(path+'/wasm'),{
 baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite'},runningMode:'VIDEO'})
 $('tracker').textContent='Eye tracking ready. Face the camera.'
 }catch{$('tracker').textContent='Tracking unavailable. Using fixed beams.'}
}
function track(el){
 if(!detector||performance.now()-lastSample<95)return
 lastSample=performance.now()
 try{eyes=detector.detectForVideo(el,lastSample).detections[0]?.keypoints?.slice(0,2).sort((a,b)=>a.x-b.x)}
 catch{eyes=null;detector=null;$('tracker').textContent='Using fixed beams.'}
}
$('rgb').onclick=()=>{const b=$('rgb');b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'))}
function border(x,y,w,h){
 if($('rgb').getAttribute('aria-pressed')!=='true')return
 ctx.save()
 const g=ctx.createLinearGradient(x,y,x+w,y+h)
 for(let i=0;i<=6;i++)g.addColorStop(i/6,'hsl('+((performance.now()/14+i*60)%360)+' 95% 58%)')
 ctx.strokeStyle=g;ctx.lineWidth=12;ctx.strokeRect(x+6,y+6,w-12,h-12);ctx.restore()
}
async function switchCamera(next){
 const old=sharing?cam:source
 if(!old)return note('Add a facecam first.')
 const track=old.srcObject.getVideoTracks()[0],previous=track.getSettings().facingMode||facing
 const ended=track.onended
 $('camera').disabled=$('flip').disabled=$('face').disabled=true
 const open=async mode=>player(await navigator.mediaDevices.getUserMedia({video:{facingMode:{exact:mode}}}))
 let fresh
 try{
 if(track.readyState==='live'&&track.getSettings().facingMode===next)return
 try{fresh=await open(next)}
 catch(err){
 if(['NotAllowedError','OverconstrainedError','NotFoundError'].includes(err.name))throw err
 track.onended=null;track.stop()
 fresh=await open(next)
 }
 facing=next
 }catch{
 if(track.readyState==='ended'){
 try{fresh=await open(previous)}catch{note('Camera unavailable. Reconnect your camera and retry.');return}
 }
 note('That camera is unavailable. Keeping the previous view.')
 }finally{
 if(fresh){
 if(sharing)cam=fresh
 else{source=fresh;fresh.srcObject.getVideoTracks()[0].onended=ended}
 halt(old.srcObject);eyes=null
 }
 $('camera').value=facing
 $('camera').disabled=$('flip').disabled=$('face').disabled=false
 }
}
$('flip').onclick=()=>switchCamera(facing==='user'?'environment':'user')
$('camera').onchange=()=>switchCamera($('camera').value)
async function combo(screen){
 if(screen&&!navigator.mediaDevices?.getDisplayMedia)return note('Screen capture is unavailable here. Try Camera + mic.')
 const resuming=new AudioContext()
 resuming.resume().catch(()=>{})
 await preview(screen)
 if(!stream||mix.hidden){resuming.close();return}
 $('go').disabled=$('mic').disabled=true
 try{
  await enableAudio(resuming)
  if(screen)await $('face').onclick()
  note(screen&&!cam?'Screen and mic ready. Camera unavailable.':'Preview ready with mic on. Check what is visible before going live.')
 }catch{note('Mic unavailable. Try Enable mic before going live.')}
 finally{$('go').disabled=false;$('mic').disabled=scene!=='liveView';syncMic()}
}
$('both').onclick=()=>combo(false)
$('allMedia').onclick=()=>combo(true)
$('face').onclick=async()=>{
 if(cam){halt(cam.srcObject);cam=null;$('face').textContent='Add facecam';return}
 $('face').disabled=true
 try{cam=await player(await navigator.mediaDevices.getUserMedia({video:{aspectRatio:4/3}}));$('camera').value=facing=cam.srcObject.getVideoTracks()[0].getSettings().facingMode||'user';$('corner').onchange();$('face').textContent='Hide facecam';note('Drag the camera, pinch, pull its red corner or use the slider.')}
 catch{note('Camera unavailable. Screen sharing continues.')}
 finally{$('face').disabled=false}
}
async function preview(display){
 orient($('format').value==='Portrait');$('sources').hidden=true
 try{
 sharing=display
 source=await player(await (display?navigator.mediaDevices.getDisplayMedia({video:true,audio:false}):navigator.mediaDevices.getUserMedia({video:true})))
 if(!display)$('camera').value=facing=source.srcObject.getVideoTracks()[0].getSettings().facingMode||'user'
 source.srcObject.getVideoTracks()[0].onended=finish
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
  this.delay=new Float32Array(Math.round(sampleRate*.26))
  this.port.onmessage=e=>{
   if(typeof e.data==='number')this.speed=2**(e.data/12)
   else{this.robot=e.data.robot;this.echo=e.data.echo;if(!this.echo)this.delay.fill(0)}
  }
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
   if(this.robot)y[i]*=.15+.85*Math.sin(2*Math.PI*72*this.pos/sampleRate)
   if(this.echo){
    const d=this.pos%this.delay.length
    y[i]=y[i]*.73+this.delay[d]*.45;this.delay[d]=y[i]
   }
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
$('natural').onclick=()=>{effect('robot',false);effect('echo',false);$('pitch').value=0;$('pitch').oninput()}
const effects={robot:false,echo:false}
function effect(id,on){
 effects[id]=on;$(id).setAttribute('aria-pressed',String(on));shifter?.port.postMessage(effects)
}
for(const id of Object.keys(effects))$(id).onclick=()=>effect(id,!effects[id])
async function enableAudio(existing){
 context=existing||new AudioContext()
 const ready=context.resume()
 try{
 audio=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false})
 await ready
 const input=context.createMediaStreamSource(audio),out=context.createMediaStreamDestination()
 gain=context.createGain();gain.connect(out);$('volume').oninput()
 $('testPanel').hidden=false
 const url=URL.createObjectURL(new Blob([pitchModule],{type:'text/javascript'}))
 try{
  await context.audioWorklet.addModule(url)
  shifter=new AudioWorkletNode(context,'voice-pitch',{outputChannelCount:[1]})
  input.connect(shifter).connect(gain)
  $('voice').hidden=false
 }catch{
  input.connect(gain)
  $('plain').hidden=false
 }finally{URL.revokeObjectURL(url)}
 outputTrack=out.stream.getAudioTracks()[0]
 outputTrack.enabled=scene==='liveView'
 stream.addTrack(outputTrack)
 const meter=context.createAnalyser(),data=new Float32Array(512)
 meter.fftSize=512;gain.connect(meter)
 function tick(){
  meter.getFloatTimeDomainData(data)
  $('level').value=Math.min(1,Math.sqrt(data.reduce((a,x)=>a+x*x,0)/512)*5)
  meterFrame=requestAnimationFrame(tick)
 }
 tick();$('meter').hidden=false;if(scene!=='liveView')audio.getAudioTracks()[0].enabled=false;syncMic()
 audio.getAudioTracks()[0].onended=()=>{outputTrack.enabled=false;note('Mic disconnected. Restart preview to reconnect.')}
 }catch(e){halt(audio);audio=null;context.close();context=null;throw e}
}
$('mic').onclick=async()=>{
 if(scene!=='liveView')return
 if(!audio){
 $('mic').disabled=$('go').disabled=true
 try{await enableAudio()}catch{note('Allow microphone access and try again.')}
 finally{$('mic').disabled=scene!=='liveView';$('go').disabled=false}
 return
 }
 await context.resume().catch(()=>{})
 const t=audio.getAudioTracks()[0]
 outputTrack.enabled=t.enabled=!t.enabled
 $('mic').textContent=t.enabled?'Mute mic':'Unmute mic'
}
$('only').onclick=async()=>{
 orient($('format').value==='Portrait');$('sources').hidden=true
 stream=new MediaStream()
 try{
 await enableAudio()
 mix.hidden=false;paint();frame=setInterval(paint,40);stream.addTrack(mix.captureStream(25).getVideoTracks()[0])
 $('visual').hidden=true;$('state').textContent='MIC ONLY · PREVIEW'
 $('tools').hidden=false;$('faceTools').hidden=true
 $('counter').closest('.row').hidden=$('number').closest('.row').hidden=true
 $('go').disabled=false;$('stop').textContent='Stop preview'
 note('Audio only. Your camera is off. Watch the mic meter as you speak.')
 }catch{$('sources').hidden=false;note('Allow microphone access to use Mic only.')}
}
$('corner').onchange=()=>{
 const c=$('corner').value
 move(c.endsWith('r')?W()-box.w-24:24,c.startsWith('b')?H()-24-box.w*.75:24,box.w)
}
function closeAll(){
 clearInterval(countdown)
 if(recorder?.state==='recording')recorder.stop()
 release();mine=null;$('recFlag').hidden=true
 for(const key of pendingAudio.keys())silence(key)
 for(const p of pictures.values())p.bmp.close()
 pictures.clear()
 studioAudio?.close();studioAudio=null
 
 guestUI()
 wide(false);if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})
 stopRelay()
 stopTest();$('cover').hidden=$('share').hidden=$('social').hidden=true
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
 p.ontrack=e=>{if(v.srcObject===e.streams[0])return;v.srcObject=e.streams[0];v.hidden=false;v.style.height=v.srcObject.getVideoTracks().length?'100%':'60px';v.controls=true;v.play().catch(()=>{$('playSound').hidden=false;note('Tap Play with sound.')})}
 return p
}
function end(){
 closeAll();v.srcObject=null;v.hidden=true;$('state').textContent='OFFLINE'
 $('studio').hidden=$('invite').hidden=$('copy').hidden=$('watch').hidden=true
 $('stop').hidden=false;$('stop').textContent='Back to studio'
 $('message').disabled=$('send').disabled=true;note('Stream ended or connection lost.')
}
async function connect(){
 if(measuring)return
 unlock()
 stopTest()
 context?.resume().catch(()=>{})
 if(code&&!relayContext){relayContext=new AudioContext();relayContext.resume().catch(()=>{})}
 if(!code&&$('visibility').value==='public'&&window.Clerk?.session&&!confirm('Go public? Anyone can watch your video and hear an enabled mic.'))return
 if(typeof window.io!=='function')return note('Live connection is still loading. Please retry or reload.')
 if(!code&&!window.Clerk?.session)return $('login').click()
 const btn=$(code?'watch':'go');btn.disabled=true
 let token
 try{token=await window.Clerk?.session?.getToken()}catch{btn.disabled=false;return note('Please sign in again.')}
 let device=crypto.randomUUID()
 try{device=localStorage.getItem('mtwo.device')||device;localStorage.setItem('mtwo.device',device)}catch{}
 socket=io({auth:{token,device},reconnection:false});attachRoom()
 socket.on('connect_error',()=>{btn.disabled=false;note('Connection failed. Check sign-in and server settings.')})
 socket.on('disconnect',()=>{if(active){if(code)end();else finish()}})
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
 socket.on('count',(n,high)=>{if(!code&&n>watchers&&(n===+$('goal').value||n===5))celebrate();peakCount=Math.max(peakCount,n);watchers=n;$('count').textContent=' · '+n+' watching · Peak '+(high??n)})
 socket.on('chat',(name,msg,id,from)=>{
 chats++;bubbles.set(from,{msg,until:performance.now()+4300})
 const row=document.createElement('p'),b=document.createElement('em')
 b.textContent=name+' ';row.append(b,msg);if(!code||moderator)action(row,'Pin',()=>socket.emit('pin',id));$('log').append(row)
 if($('log').children.length>100)$('log').firstChild.remove()
 $('log').scrollTop=$('log').scrollHeight
 })
 socket.on('connect',()=>socket.emit(code?'watch':'host',code||{title:$('title').value,visibility:$('visibility').value,vertical:W()<H(),category:$('category').value,relay:$('relay').checked,thumb},r=>{
 if(!r){socket.disconnect();btn.disabled=false;return note('Room unavailable, full, or sign-in required.')}
 active=true;started=Date.now()
 $('guestPanel').hidden=blocked
 if(code){
 $('audience').textContent=(r.public?'Public stream. Anyone can watch.':'Invite-only stream. Anyone with the link can watch.')+' You are '+r.label+'.'
 orient(!!r.vertical)
 }
 guestUI()
 $('social').hidden=false;$('heart').hidden=!code;$('newPoll').hidden=!!code
 $('share').hidden=!!code;$('testPanel').hidden=true
 if(!code){$('record').hidden=false;$('delay').hidden=true;socket.emit('scene',scene);if($('relay').checked)runRelay()}
 if(!code){
 const timer=setInterval(()=>{
 if(!active)return clearInterval(timer)
 const seconds=Math.floor((Date.now()-started)/1000)
 $('stats').textContent='LIVE · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · '+($('count').textContent.replace(' · ','')||'0 watching')
 },500)
 }
 btn.hidden=true;$('stop').hidden=false;$('state').textContent='🔴 LIVE'
 $('message').disabled=$('send').disabled=!token
 if(code){socket.hostId=r.host;$('heading').textContent=r.title;note(r.relay?'Connected · server relay':'Connecting to video…');socket.relay=r.relay;v.onplaying=()=>note(v.srcObject?.getVideoTracks().length?'Watching live.':'Listening live · mic only.')}
 else{
 $('settings').hidden=true;$('badge').hidden=false;$('state').hidden=true;$('mic').disabled=!audio||scene!=='liveView';$('title').disabled=true;$('stop').textContent='End stream'
 $('invite').value=location.origin+'/#'+r;$('invite').hidden=$('copy').hidden=false;note('You are live. Check your stream before sharing the link.')
 }
 }))
}
$('go').onclick=$('watch').onclick=connect
$('chat').onsubmit=e=>{e.preventDefault();if(active){socket.emit('chat',$('message').value);$('message').value=''}}

$('playSound').onclick=async()=>{if(socket.relay)await relayContext.resume();else{v.muted=false;await v.play();}$('playSound').hidden=true}
let relayTimer,processor,relayContext,nextTime=0,watchers=0,rendering=false,relayEpoch=0
const relayAudio=new Set()
function stopRelayAudio(){
 for(const node of relayAudio)node.stop()
 relayAudio.clear();nextTime=0
}
function stopRelay(){
 clearInterval(relayTimer);stopRelayAudio()
 if(processor){processor.disconnect();processor.onaudioprocess=null}
 relayContext?.close();relayContext=null
}
function runRelay(){
 if(stream.getVideoTracks().length){
 const low=document.createElement('canvas')
 low.width=W()/2;low.height=H()/2
 const pen=low.getContext('2d')
 let busy=false
 relayTimer=setInterval(()=>{
 if(!active||!watchers||busy||!socket.io.engine.transport.writable)return
 const epoch=relayEpoch
 busy=true;pen.drawImage(mix,0,0,low.width,low.height)
 low.toBlob(async blob=>{
 try{if(blob&&active&&epoch===relayEpoch)socket.volatile.emit('frame',await blob.arrayBuffer())}
 finally{busy=false}
 },'image/jpeg',.6)
 },125)
 }
 if(gain){
 processor=context.createScriptProcessor(4096,1,1)
 gain.connect(processor);processor.connect(context.destination)
 processor.onaudioprocess=e=>{
 if(!active||!watchers||!outputTrack.enabled||scene!=='liveView')return
 const samples=e.inputBuffer.getChannelData(0),stride=context.sampleRate/16000
 const pcm=new Int16Array(Math.floor(samples.length/stride))
 for(let i=0;i<pcm.length;i++)pcm[i]=Math.round(clamp(samples[Math.floor(i*stride)],-1,1)*32767)
 socket.volatile.emit('sound',pcm.buffer)
 }
 }
}
function receiveRelay(){
 socket.on('frame',async data=>{
 if(!code||rendering)return
 const epoch=relayEpoch
 rendering=true
 try{
 const image=await createImageBitmap(new Blob([data],{type:'image/jpeg'}))
 if(active&&epoch===relayEpoch){
 $('cover').hidden=true;
 ctx.drawImage(image,0,0,W(),H());mix.hidden=false
 if(!mix.dataset.received){mix.dataset.received='yes';note('Watching live · server relay')}
 }
 image.close()
 }finally{rendering=false}
 })
 socket.on('sound',data=>{
 if(!code||!active||!$('cover').hidden||!relayContext)return
 if(relayContext.state!=='running'){$('playSound').hidden=false;return}
 const pcm=new Int16Array(data),buf=relayContext.createBuffer(1,pcm.length,16000)
 const samples=buf.getChannelData(0)
 for(let i=0;i<pcm.length;i++)samples[i]=pcm[i]/32768
 const node=relayContext.createBufferSource();node.buffer=buf;node.connect(relayContext.destination)
 const now=relayContext.currentTime
 if(nextTime>now+.6)return
 if(nextTime<now)nextTime=now+.1
 relayAudio.add(node);node.onended=()=>relayAudio.delete(node)
 node.start(nextTime);nextTime+=buf.duration
 })
}

let blocked=false,raised=false,moderator=false,people=[],seats=[],mine,media,micPipe,voiceFX,camTimer,muted=false,joinSerial=0
let studioAudio,recordBus,recorder,hearts=0,chats=0,guestTotal=0,peakCount=0
const pictures=new Map(),speech=new Map(),pendingAudio=new Map(),bubbles=new Map(),talk=new Map()
const localVideo=$('localVideo')
function unlock(){
 if(!studioAudio||studioAudio.state==='closed'){
  studioAudio=new AudioContext()
  recordBus=studioAudio.createMediaStreamDestination()
 }
 studioAudio.resume().catch(()=>{})
}
function micState(){
 const t=media?.getAudioTracks()[0]
 if(!t)return
 t.enabled=!muted&&!mine?.muted
 $('gMute').disabled=!!mine?.muted
 $('gMute').textContent=mine?.muted?'Muted by host':t.enabled?'Mute my mic':'Unmute my mic'
}
$('gMute').onclick=()=>{muted=!muted;micState()}
function release(){
 joinSerial++;clearInterval(camTimer);camTimer=null
 halt(media);media=null;localVideo.srcObject=null;localVideo.hidden=true
 if(micPipe){micPipe.onaudioprocess=null;micPipe.disconnect();micPipe=null}
 voiceFX?.disconnect();voiceFX=null
 $('myAudio').hidden=true;$('guestMode').disabled=false;$('camPreview').disabled=false
 $('gLevel').value=0;$('gVoice').value='Natural';muted=false
}
function seatAction(g,action,val){socket.emit('seat',g.id,g.key,action,val)}
function leaveSeat(){
 if(mine)seatAction(mine,'leave')
 release();mine=null;guestUI()
}
function updateHand(){
 $('hand').hidden=!code||!!mine||blocked
 $('hand').textContent=raised?'Cancel request':'Request to join'
}
function guestUI(){
 updateHand()
 const live=mine?.phase==='live'
 $('stageStop').hidden=!live
 $('guestConsent').hidden=!mine
 $('camPreview').hidden=!!media
 $('acceptCam').hidden=!media||mine?.phase!=='invited'
 $('camStop').textContent=live?'Leave guest spot':'Decline / cancel'
 $('guestNote').textContent=code?(live?'● ON AIR · '+mine.mode:mine?.phase==='ready'?'Waiting for host approval':mine?'Choose what to share.':raised?'Request sent. Mic and camera off.':'Request a spot to talk or show your camera.'):'Guest spots · '+seats.length+' / 4'
 if(mine?.muted)muted=true
 micState()
}
$('stageStop').onclick=$('camStop').onclick=leaveSeat
$('hand').onclick=()=>socket.emit('hand',!raised)
function setVoice(){
 const name=$('gVoice').value
 voiceFX?.port.postMessage({robot:name==='Robot',echo:name==='Echo'})
 voiceFX?.port.postMessage(name==='High'?6:name==='Low'?-6:0)
}
$('gVoice').onchange=setVoice
$('camPreview').onclick=async()=>{
 if(mine?.phase!=='invited'||media)return
 unlock()
 const mode=$('guestMode').value,seq=++joinSerial
 $('camPreview').disabled=$('guestMode').disabled=true
 try{
 const local=await navigator.mediaDevices.getUserMedia({video:mode==='mic'?false:{width:{ideal:480},facingMode:'user'},audio:mode==='cam'?false:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
 if(seq!==joinSerial||document.hidden){halt(local);if(seq===joinSerial)leaveSeat();return}
 media=local
 for(const t of media.getTracks())t.onended=()=>{if(seq===joinSerial)leaveSeat()}
 if(mode!=='mic'){localVideo.srcObject=local;localVideo.hidden=false;await localVideo.play()}
 if(seq!==joinSerial)return
 if(mode!=='cam'){
 const input=studioAudio.createMediaStreamSource(local)
 const url=URL.createObjectURL(new Blob([pitchModule],{type:'text/javascript'}))
 try{
 if(!studioAudio.guestModule){await studioAudio.audioWorklet.addModule(url);studioAudio.guestModule=true}
 if(seq!==joinSerial)return
 voiceFX=new AudioWorkletNode(studioAudio,'voice-pitch',{outputChannelCount:[1]});input.connect(voiceFX);$('gVoice').disabled=false
 }catch{$('gVoice').disabled=true}finally{URL.revokeObjectURL(url)}
 if(seq!==joinSerial)return
 const pipe=studioAudio.createScriptProcessor(4096,1,1)
 micPipe=pipe
 ;(voiceFX||input).connect(pipe);pipe.connect(studioAudio.destination)
 pipe.onaudioprocess=e=>{
 if(seq!==joinSerial)return
 const samples=e.inputBuffer.getChannelData(0),stride=studioAudio.sampleRate/16000
 const pcm=new Int16Array(Math.floor(samples.length/stride));let sum=0
 for(let i=0;i<pcm.length;i++){const x=samples[Math.floor(i*stride)];pcm[i]=clamp(x,-1,1)*32767;sum+=x*x}
 $('gLevel').value=Math.min(1,Math.sqrt(sum/pcm.length)*6)
 if(mine?.phase==='live'&&!muted&&!mine.muted&&active&&!document.hidden)socket.volatile.emit('guestSound',mine.key,pcm.buffer)
 }
 $('myAudio').hidden=false
 }
 guestUI()
 }catch{if(seq===joinSerial){release();guestUI();$('guestNote').textContent='Check permissions or try a different mode.'}}
}
$('acceptCam').onclick=()=>{
 if(media&&mine?.phase==='invited')socket.emit('readyCam',mine.key,$('guestMode').value)
}
function sendCamera(){
 const c=document.createElement('canvas');c.width=320;c.height=240
 const pen=c.getContext('2d'),seq=joinSerial
 let busy=false
 camTimer=setInterval(()=>{
 if(busy||localVideo.readyState<2||document.hidden||!socket.connected)return
 const w=localVideo.videoWidth,h=localVideo.videoHeight,k=Math.min(320/w,240/h)
 pen.fillStyle='#0d0e13';pen.fillRect(0,0,320,240);pen.drawImage(localVideo,(320-w*k)/2,(240-h*k)/2,w*k,h*k)
 busy=true
 c.toBlob(async b=>{
 try{
 const data=await b?.arrayBuffer()
 if(data&&seq===joinSerial&&!document.hidden&&mine?.phase==='live')socket.volatile.emit('guestFrame',mine.key,data)
 }finally{busy=false}
 },'image/jpeg',.60)
 },155)
}
function action(parent,label,fn){
 const el=element(parent,'button',label);el.onclick=fn;return el
}
function roster(){
 const panel=$('people');panel.replaceChildren()
 if(code&&!moderator)return
 for(const p of people){
 const row=element(panel,'div','','person')
 element(row,'b',p.name+(p.mod?' · MOD':''));element(row,'br','')
 if(!code&&p.asked)action(row,'Invite',()=>socket.emit('inviteCam',p.id)).disabled=seats.length>=4
 if(code&&(p.mod||p.id===socket.id))continue
 for(const a of (!code&&p.signed?['mod','kick','ban']:['kick','ban']))action(row,a==='mod'?(p.mod?'Remove mod':'Make mod'):a,()=>{
 if(confirm(a+' · '+p.name+'?'))socket.emit('manage',p.id,a)})
 }
}
function listSeats(){
 $('seats').replaceChildren()
 for(const g of seats){
 const row=element($('seats'),'div','','person');row.dataset.key=g.key
 element(row,'b',g.name+' · '+(g.mode||'invited')+(g.muted?' · muted':''));element(row,'br','')
 if(code&&!moderator)continue
 if(!code&&g.phase==='ready')action(row,'Add to stream',()=>seatAction(g,'air')).className='red'
 if(g.phase==='live'&&g.mode!=='cam'){
 action(row,g.muted?'Allow mic':'Mute',()=>seatAction(g,'mute',!g.muted))
 if(!code){
 const slider=element(row,'input','');slider.type='range';slider.max=200;slider.value=g.volume;slider.setAttribute('aria-label','Guest volume')
 element(row,'span',g.volume+'%');slider.onchange=()=>seatAction(g,'volume',+slider.value)
 }}
 action(row,'Remove',()=>seatAction(g,'leave'))
 }
 roster()
 const f=$('focus'),before=f.value
 f.replaceChildren(new Option('Host','host'))
 for(const g of liveGuests())f.add(new Option(g.name,g.key))
 f.value=before;if(!f.value)f.value='host'
 setSliders()
}
const liveGuests=()=>seats.filter(g=>g.phase==='live')
function silence(key){
 for(const n of pendingAudio.get(key)||[])try{n.stop()}catch{}
 pendingAudio.delete(key);speech.delete(key);talk.delete(key)
}
function hear(key,data){
 const g=seats.find(g=>g.key===key)
 if(!g||g.muted||blocked||!studioAudio)return
 const ac=studioAudio,pcm=new Int16Array(data),buf=ac.createBuffer(1,pcm.length,16000),out=buf.getChannelData(0)
 let sum=0
 for(let i=0;i<pcm.length;i++){const x=pcm[i]/32768;sum+=x*x;out[i]=x*g.volume/100}
 if(sum/pcm.length>.00025)talk.set(key,performance.now()+320)
 if(ac.state!=='running'){$('listen').hidden=false;return}
 const time=Math.max(speech.get(key)||0,ac.currentTime+.025)
 if(time>ac.currentTime+.45)return
 const n=ac.createBufferSource();n.buffer=buf;n.connect(ac.destination);n.connect(recordBus)
 if(!pendingAudio.has(key))pendingAudio.set(key,new Set())
 pendingAudio.get(key).add(n);n.onended=()=>pendingAudio.get(key)?.delete(n)
 n.start(time);speech.set(key,time+buf.duration)
}
$('listen').onclick=()=>{unlock();$('listen').hidden=true}
function setupGuests(){
 socket.on('raised',x=>{raised=x;guestUI()})
 socket.on('people',x=>{people=x;roster()})
 socket.on('staff',x=>{moderator=x;listSeats();note(x?'You are a moderator.':'Moderator role removed.')})
 socket.on('removed',why=>note('You were removed from this room.'))
 socket.on('pinned',item=>{$('pinned').hidden=!item;$('pinned').textContent=item?'📌 '+item.name+' · '+item.text:'';if(item&&(!code||moderator))action($('pinned'),'Unpin',()=>socket.emit('pin',null))})
 socket.on('seats',list=>{
 for(const old of seats){
 const next=list.find(g=>g.key===old.key)
 if(!next||next.muted)silence(old.key)
 if(!next){pictures.get(old.key)?.bmp.close();pictures.delete(old.key)}
 }
 guestTotal+=list.filter(g=>g.phase==='live'&&!seats.some(x=>x.key===g.key&&x.phase==='live')).length
 seats=list
 const next=list.find(g=>g.id===socket.id)
 if(mine&&mine.key!==next?.key)release()
 mine=next;guestUI();listSeats()
 if(mine?.phase==='live'&&mine.mode!=='mic'&&!camTimer&&media)sendCamera()
 })
 socket.on('guestSound',hear)
 socket.on('guestFrame',async(key,data)=>{
 if(code||!active)return
 try{
 const bmp=await createImageBitmap(new Blob([data],{type:'image/jpeg'}))
 if(!active||!seats.some(g=>g.key===key)){bmp.close();return}
 pictures.get(key)?.bmp.close();pictures.set(key,{bmp,time:performance.now()})
 }catch{}
 })
 socket.on('recording',on=>$('recFlag').hidden=!on)
 socket.on('fx',sound)
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&mine)leaveSeat()})
setInterval(()=>{
 for(const row of $('seats').children)row.classList.toggle('talking',row.dataset.key===mine?.key?!muted&&$('gLevel').value>.08:talk.get(row.dataset.key)>performance.now())
},140)
const presets=[
 ['Classic','ff375a','ff375a'],['Neon','00ffba','cf25ff'],['RGB','ff0000','00fff0'],['Fire','ff1900','ffd400'],['Ice','a3faff','2670ff'],['Lightning','fff976','9c4fff'],['Galaxy','6419bd','ff59db'],['Rainbow','ff0088','88ff00'],['Glitch','23fffd','ff145c'],['Gold','996100','fff28c'],['Diamond','41bdf9','ffffff'],['Emerald','048755','6cffbf'],['Lava','621000','ff5b00'],['Ocean','0447c2','0afceb'],['Clouds','90cafa','ffffff'],['Pixel','74d430','19530f'],['Cyberpunk','ffea00','fa00fb'],['Holographic','8afdd6','fbc1ff'],['Black Hole','13072d','9066ff'],['Plasma','ff00c9','861aff'],['Crystal','baa2ff','66f9ff'],['Royal Crown','ffc62d','9232de'],['Infinity ♾️','00ccff','b94aff'],['Liquid Glass','b3eaff','ffffff'],['M2017M','ff1429','ffda19']
]
for(const [name] of presets)$('styleName').add(new Option(name,name))
$('styleName').value='M2017M'
$('rgb').onclick=()=>{$('styleName').value=$('styleName').value==='RGB'?'Classic':'RGB';$('rgb').setAttribute('aria-pressed',String($('styleName').value==='RGB'))}
const W=()=>mix.width,H=()=>mix.height
function orient(vertical){
 mix.width=vertical?720:1280;mix.height=vertical?1280:720
 $('stage').classList.toggle('vertical',vertical)
 $('format').disabled=true
 box.x=W()-box.w-24;box.y=H()-box.w*.75-24
 goalBox.x=W()-250;countBox.y=H()-90
}
function shape(w,h,kind){
 const p=new Path2D(),r=Math.min(w,h)/2
 if(kind==='Circle')p.arc(0,0,r,0,Math.PI*2)
 else if(kind==='Star'||kind==='Hexagon'){
 const n=kind==='Star'?10:6
 for(let i=0;i<n;i++){
 const a=i*2*Math.PI/n-Math.PI/2,k=kind==='Star'&&i%2?.64:1
 p.lineTo(Math.cos(a)*r*k,Math.sin(a)*r*k)
 }p.closePath()
 }else if(kind==='Square')p.rect(-r,-r,2*r,2*r)
 else p.roundRect(-w/2,-h/2,w,h,kind==='Rounded'?r*.28:0)
 return p
}
function outline(p,w,h,talking){
 const index=$('styleName').selectedIndex,[name,c1,c2]=presets[index]
 const d=+$('weight').value,phase=performance.now()*.00025*+$('speed').value
 if(!d)return
 ctx.save()
 const angle=phase+index
 const x=Math.cos(angle)*w*.48,y=Math.sin(angle)*h*.48
 const grad=ctx.createLinearGradient(-x,-y,x,y)
 const custom=$('custom').checked
 for(let i=0;i<=8;i++){
 const c=custom?(i%2?$('colorB').value:$('colorA').value):[2,7].includes(index)?'hsl('+(360*i/8+phase*90)+' 100% 58%)':'#'+(i%2?c2:c1)
 if(i===0||i===8||!custom)grad.addColorStop(i/8,custom&&i===8?$('colorB').value:c)
 }
 ctx.strokeStyle=grad;ctx.lineWidth=d+($('reactive').checked&&talking?6+3*Math.sin(phase*10):0)
 ctx.shadowColor=talking?'#33ffaf':'#'+c2;ctx.shadowBlur=index?d*1.8:0
 ctx.lineJoin='round'
 if([4,5,8,10,15,16,20,22].includes(index)){
 ctx.setLineDash([[5,4],[34,6,3,5],[30,14,6,18],[10,5],[16,8],[42,10],[4,9],[70,16]][[4,5,8,10,15,16,20,22].indexOf(index)])
 ctx.lineDashOffset=-phase*60
 }
 ctx.stroke(p)
 if([9,11,17,18,23].includes(index)){ctx.lineWidth=2;ctx.strokeStyle='#ffffffcc';ctx.stroke(p)}
 if(index===21){ctx.font='32px system-ui';ctx.fillText('👑',-18,-h/2+24)}
 ctx.restore()
}
let background,selection='host',items=[],moves=new Map(),strokes=[],pointer,activeSpeaker='host',lastSpeaker=0,particles=[]
const countBox={x:24,y:630,w:265,h:58},goalBox={x:1030,y:24,w:225,h:54}
function backdrop(){
 ctx.fillStyle='#090914';ctx.fillRect(0,0,W(),H())
 if(!background)return
 const k=Math.max(W()/background.width,H()/background.height)*$('bgZoom').value/100
 ctx.drawImage(background,(W()-background.width*k)*$('bgX').value/100,(H()-background.height*k)*$('bgY').value/100,background.width*k,background.height*k)
}
$('back').onchange=async()=>{
 try{const img=await createImageBitmap($('back').files[0]);background?.close();background=img}catch{note('Choose a JPG or PNG.')}
}
$('removeBg').onclick=()=>{background?.close();background=null;$('back').value=''}
function rect(key,x,y,w,h,a=0){return {key,x,y,w,h,a}}
function arrange(keys){
 const w=W(),h=H(),n=keys.length,mode=$('layout').selectedIndex
 const full=k=>rect(k,0,0,w,h)
 if(mode===5)return keys.map((k,i)=>moves.get(k)||rect(k,25+i*56,35+i*55,w*.42,w*.3))
 if(n===1)return [full('host')]
 if(mode===1)return keys.map((k,i)=>w>h?rect(k,i*w/n,0,w/n,h):rect(k,0,i*h/n,w,h/n))
 if(mode===2)return keys.map((k,i)=>i===4?rect(k,w*.36,h*.36,w*.28,h*.28):rect(k,i%2*w/2,Math.floor(i/2)*h/2,w/2,h/2))
 let main=mode===3?$('focus').value:mode===4?activeSpeaker:'host'
 if(!keys.includes(main))main='host'
 const tw=Math.min(w*.29,(w-40)/(n-1)),th=Math.min(h*.30,tw*.75)
 return [full(main),...keys.filter(k=>k!==main).map((k,i)=>rect(k,10+i*tw,h-th-16,tw-8,th))]
}
function tile(r){
 const {key,x,y,w,h,a}=r,host=key==='host',g=seats.find(person=>person.key===key)
 const pic=pictures.get(key),image=host?source:pic&&performance.now()-pic.time<1900?pic.bmp:null
 const talking=talk.get(key)>performance.now()
 ctx.save();ctx.translate(x+w/2,y+h/2);ctx.rotate(a*Math.PI/180)
 const path=shape(w,h,host&&sharing?'Rectangle':$('shape').value)
 ctx.save();ctx.clip(path)
 if(image&&(!host||source.readyState>=2)){
 const iw=host?image.videoWidth:image.width,ih=host?image.videoHeight:image.height
 const turn=host?rotation:0
 const k=(host?Math.min:Math.max)((turn%2?h:w)/iw,(turn%2?w:h)/ih)
 ctx.rotate(turn*Math.PI/2)
 if(host)drawFeed(image,-iw*k/2,-ih*k/2,iw*k,ih*k,!cam)
 else ctx.drawImage(image,-iw*k/2,-ih*k/2,iw*k,ih*k)
 }else{
 ctx.fillStyle='#211735';ctx.fillRect(-w/2,-h/2,w,h)
 ctx.fillStyle=talking?'#61ffbf':'#ffbbc3';ctx.textAlign='center';ctx.font='bold '+Math.min(44,w/7)+'px system-ui'
 ctx.fillText(g?.name||'Audio live',0,0,w*.78)
 }
 ctx.restore();outline(path,w,h,talking)
 const bubble=bubbles.get(host?socket?.id:g?.id)
 if(g||bubble?.until>performance.now()){
 ctx.fillStyle='#0d091cde';ctx.fillRect(-w/2,h/2-36,w,36)
 ctx.fillStyle=talking?'#5affba':'white';ctx.font='bold 19px system-ui'
 ctx.fillText(bubble?.until>performance.now()?bubble.msg:g?.name||'Host',-w/2+9,h/2-11,w-16)
 }
 ctx.restore()
}
function chip(b,t){
 ctx.font='bold 29px system-ui';b.w=Math.min(W()-24,ctx.measureText(t).width+36)
 b.x=clamp(b.x,0,W()-b.w);b.y=clamp(b.y,0,H()-b.h)
 ctx.fillStyle='#111122da';ctx.fillRect(b.x,b.y,b.w,b.h);ctx.fillStyle='white';ctx.fillText(t,b.x+16,b.y+37,b.w-30)
}
function paint(){
 if(scene!=='liveView')return card()
 backdrop()
 const now=performance.now()
 if(audio&&outputTrack?.enabled&&$('level').value>.08)talk.set('host',now+310)
 const keys=['host',...liveGuests().map(g=>g.key)]
 if(now-lastSpeaker>900){
 const speaker=keys.find(k=>talk.get(k)>now)
 if(speaker&&speaker!==activeSpeaker){activeSpeaker=speaker;lastSpeaker=now}
 }
 items=arrange(keys);items.forEach(tile)
 if(cam?.readyState>=2){
 const {x,y,w}=box
 ctx.save();ctx.translate(x+w/2,y+w*.375)
 const p=shape(w,w*.75,$('shape').value);ctx.save();ctx.clip(p);drawFeed(cam,-w/2,-w*.375,w,w*.75,true);ctx.restore();outline(p,w,w*.75,talk.get('host')>now);ctx.restore()
 }
 ctx.save();ctx.lineCap=ctx.lineJoin='round';ctx.lineWidth=7
 for(const line of strokes){ctx.strokeStyle=line.color;ctx.stroke(line.path)}
 ctx.restore()
 const hud=$('game').value
 if($('counter').checked||hud!=='No HUD')chip(countBox,hud==='Speedrun'?'TIME '+(active?((Date.now()-started)/1000).toFixed(1):'0.0'):(hud==='No HUD'?$('label').value:hud)+'  '+$('number').textContent)
 if($('showGoal').checked)chip(goalBox,'Viewers  '+watchers+' / '+(+$('goal').value||4))
 drawLabel()
 for(const p of particles){p.y+=p.v;p.x+=p.dx;ctx.fillStyle=p.c;ctx.fillRect(p.x,p.y,11,17)}
 particles=particles.filter(p=>p.y<H())
}
function celebrate(){
 particles=Array.from({length:90},()=>({x:Math.random()*W(),y:-Math.random()*210,v:5+Math.random()*14,dx:Math.random()*5-2.5,c:'hsl('+Math.random()*360+' 90% 60%)'}))
}
function free(){
 if($('layout').selectedIndex!==5){
 moves=new Map(items.map(r=>[r.key,{...r}]));$('layout').selectedIndex=5
 }
}
$('free').onclick=()=>{free();note('Drag a camera on the preview. Select its name for size and rotation.')}
$('layout').onchange=()=>{if($('layout').selectedIndex===5)moves=new Map(items.map(r=>[r.key,{...r}]))}
function setSliders(){
 selection=$('focus').value||'host'
 const r=items.find(t=>t.key===selection)
 if(r){$('scale').value=r.w/W()*100;$('angle').value=r.a}
}
$('focus').onchange=setSliders
for(const id of ['scale','angle'])$(id).oninput=()=>{
 free();const r=items.find(t=>t.key===selection)
 if(!r)return
 const w=W()*$('scale').value/100,h=Math.min(H(),r.h*w/r.w)
 moves.set(selection,rect(selection,clamp(r.x,0,W()-w),clamp(r.y,0,H()-h),w,h,+$('angle').value))
}
$('pen').onclick=()=>$('pen').setAttribute('aria-pressed',String($('pen').getAttribute('aria-pressed')!=='true'))
$('undo').onclick=()=>strokes.pop()
$('erase').onclick=()=>strokes=[]
const originalDown=mix.onpointerdown,originalMove=mix.onpointermove,originalUp=mix.onpointerup
function inside(r,x,y){return x>=r.x&&y>=r.y&&x<=r.x+r.w&&y<=r.y+r.h}
mix.onpointerdown=e=>{
 if(code||scene!=='liveView')return
 const [x,y]=pos(e)
 if($('pen').getAttribute('aria-pressed')==='true'){
 const path=new Path2D();path.moveTo(x,y);strokes.push({path,color:$('paintColor').value});if(strokes.length>120)strokes.shift()
 pointer={path,id:e.pointerId}
 }else{
 if(caption&&inside(labelBox,x,y))return originalDown(e)
 let r=$('showGoal').checked&&inside(goalBox,x,y)?goalBox:($('counter').checked||$('game').selectedIndex)&&inside(countBox,x,y)?countBox:null
 if(!r&&cam&&inside({...box,h:box.w*.75},x,y))return originalDown(e)
 if(!r&&$('layout').selectedIndex===5){
 r=items.slice().reverse().find(z=>inside(z,x,y))
 if(r){moves.set(r.key,r);$('focus').value=r.key;setSliders()}
 }
 if(!r)return originalDown(e)
 pointer={r,id:e.pointerId,dx:x-r.x,dy:y-r.y}
 }
 mix.setPointerCapture(e.pointerId)
}
mix.onpointermove=e=>{
 if(pointer?.id!==e.pointerId)return originalMove(e)
 const [x,y]=pos(e),{path,r,dx,dy}=pointer
 if(path)path.lineTo(x,y)
 else {r.x=clamp(x-dx,0,W()-r.w);r.y=clamp(y-dy,0,H()-r.h)}
}
mix.onpointerup=mix.onpointercancel=()=>{pointer=null;originalUp()}
$('theme').onclick=()=>{$('theme').textContent=document.body.classList.toggle('light')?'Dark':'Light'}
function sound(name){
 unlock()
 const ac=studioAudio,t=ac.currentTime,osc=ac.createOscillator(),amp=ac.createGain()
 const [start,finish,duration,type]=({Pop:[180,680,.11,'sine'],Boom:[130,31,.6,'triangle'],Zap:[1300,90,.32,'sawtooth'],Ping:[1050,1010,.45,'sine']})[name]
 osc.type=type;osc.frequency.setValueAtTime(start,t);osc.frequency.exponentialRampToValueAtTime(finish,t+duration)
 amp.gain.setValueAtTime(.1,t);amp.gain.exponentialRampToValueAtTime(.0001,t+duration)
 osc.connect(amp);amp.connect(ac.destination);amp.connect(recordBus);osc.start();osc.stop(t+duration)
}
for(const s of ['Pop','Boom','Zap','Ping'])action($('board'),s,()=>{
 if(scene!=='liveView')return
 sound(s);if(active)socket.emit('fx',s)
})
let recordingInput,recorded=0
$('record').onclick=()=>{
 if(recorder?.state==='recording'){recorder.stop();return}
 if(!window.MediaRecorder)return note('Recording unavailable here.')
 if(!confirm('Save this broadcast locally? Tell guests first and record only with their permission.'))return
 unlock()
 try{
 if(outputTrack&&!recordingInput){
 recordingInput=studioAudio.createMediaStreamSource(new MediaStream([outputTrack]));recordingInput.connect(recordBus)
 }
 const tracks=[...stream.getVideoTracks(),...recordBus.stream.getAudioTracks()]
 const rec=new MediaRecorder(new MediaStream(tracks),{videoBitsPerSecond:2400000})
 recorder=rec;const chunks=[]
 rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
 rec.onstop=()=>{
 if(active)socket.emit('recording',false)
 $('record').textContent='Record';$('record').classList.remove('red')
 if(!chunks.length)return note('Recording empty. Please check available storage.')
 const a=element($('downloads'),'a','Save stream recording '+(++recorded))
 a.href=URL.createObjectURL(new Blob(chunks,{type:rec.mimeType}))
 a.download='MtwoLive-'+Date.now()+(rec.mimeType.includes('mp4')?'.mp4':'.webm')
 note('Tap Save stream recording before leaving this page.')
 }
 rec.start(1000);socket.emit('recording',true);$('record').textContent='■ Stop recording';$('record').classList.add('red')
 }catch{note('Your browser could not start recording.')}
}
function finish(){
 if(!active||code){closeAll();location.href='/';return}
 const seconds=Math.round((Date.now()-started)/1000)
 $('report').textContent=Math.floor(seconds/60)+'m '+seconds%60+'s · Peak '+peakCount+' viewers · '+guestTotal+' guest appearances · '+hearts+' hearts · '+chats+' chat messages'
 closeAll();$('summary').hidden=false;$('room').hidden=true;scrollTo(0,0)
}
let countdown
$('stop').onclick=finish
$('go').onclick=()=>{
 if(countdown){clearInterval(countdown);countdown=null;$('go').textContent='Go live';return}
 let left=+$('delay').value
 if(!left)return connect()
 unlock();$('go').textContent='Cancel · '+left
 countdown=setInterval(()=>{
 if(--left>0){$('go').textContent='Cancel · '+left;return}
 clearInterval(countdown);countdown=null;$('go').textContent='Go live';connect()
 },1000)
}

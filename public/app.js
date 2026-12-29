const $=id=>document.getElementById(id), note=t=>$('notice').textContent=t
const code=location.hash.slice(1), v=$('video'), peers=new Map()
let stream,socket,active=false
if(code){$('studio').hidden=true;$('watch').hidden=false;$('heading').textContent='Private invitation';note('Tap Watch stream to join. Your camera stays off.')}
$('join').onsubmit=e=>{
 e.preventDefault()
 const id=$('url').value.trim().split('#').pop()
 if(/^[a-f0-9]{32}$/.test(id)){location.hash=id;location.reload()}else note('Check the invite link.')
}
$('login').onclick=()=>window.Clerk?.loaded?Clerk.openSignIn():note('Sign-in needs Clerk setup. See README.md.')
async function setup(){
 const {key}=await (await fetch('/config')).json()
 if(!key){note('Clerk is not configured. Camera preview is available locally.');return}
 const script=document.createElement('script')
 script.crossOrigin='anonymous'
 script.dataset.clerkPublishableKey=key
 script.src='https://'+atob(key.split('_')[2]).replace(/\$$/,'')+'/npm/@clerk/clerk-js@5/dist/clerk.browser.js'
 await new Promise((ok,no)=>{script.onload=ok;script.onerror=no;document.head.append(script)})
 await Clerk.load()
 const user=Clerk.user?.id
 if(user){$('login').hidden=true;Clerk.mountUserButton($('account'))}
 Clerk.addListener(x=>{if(x.user?.id!==user)location.reload()})
}
setup().catch(()=>note('Could not load Clerk. Check your keys and domain.'))
$('preview').onclick=async()=>{
 try{
 $('preview').disabled=true
 stream=await navigator.mediaDevices.getUserMedia({video:{width:640,height:480},audio:true})
 v.muted=true;v.srcObject=stream;v.hidden=false
 $('state').textContent='PREVIEW';$('go').disabled=false;$('stop').hidden=$('mic').hidden=false
 $('stop').textContent='Stop preview';note('Only you can see this preview.')
 }catch{$('preview').disabled=false;note('Allow camera and microphone access on HTTPS or localhost.')}
}
$('mic').onclick=()=>{const t=stream.getAudioTracks()[0];t.enabled=!t.enabled;$('mic').textContent=t.enabled?'Mute':'Unmute'}
function closeAll(){
 active=false;stream?.getTracks().forEach(t=>t.stop());peers.forEach(p=>p.close());peers.clear();socket?.disconnect()
}
window.addEventListener('pagehide',closeAll)
$('stop').onclick=()=>{closeAll();location.href='/'}
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('invite').value);note('Invite copied. Anyone with this link can watch.')}catch{$('invite').select();note('Copy the selected invite.')}}
function peer(id){
 const p=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})
 peers.set(id,p)
 p.onicecandidate=e=>{if(!e.candidate)socket.emit('signal',id,p.localDescription.toJSON())}
 p.onconnectionstatechange=()=>{if(p.connectionState==='failed')note('Video connection failed. Try another network.')}
 p.ontrack=e=>{v.srcObject=e.streams[0];v.hidden=false;v.controls=true;v.play().catch(()=>note('Tap play on the video.'))}
 return p
}
function end(){
 closeAll();v.srcObject=null;v.hidden=true;$('state').textContent='OFFLINE'
 $('studio').hidden=$('invite').hidden=$('copy').hidden=$('watch').hidden=true
 $('stop').hidden=false;$('stop').textContent='Back to studio'
 $('message').disabled=$('send').disabled=true;note('Stream ended or connection lost.')
}
async function connect(){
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
 await p.setLocalDescription(await p.createOffer())
 })
 socket.on('gone',id=>{peers.get(id)?.close();peers.delete(id)})
 socket.on('signal',async(id,data)=>{
 try{
 if(code&&id!==socket.hostId)return
 const p=code?peer(id):peers.get(id)
 await p.setRemoteDescription(data)
 if(code)await p.setLocalDescription(await p.createAnswer())
 }catch{note('Could not negotiate video. Rejoin the stream.')}
 })
 socket.on('count',n=>$('count').textContent=' · '+n+' watching')
 socket.on('chat',(name,msg)=>{
 const row=document.createElement('p'),b=document.createElement('em')
 b.textContent=name+' ';row.append(b,msg);$('log').append(row)
 if($('log').children.length>100)$('log').firstChild.remove()
 $('log').scrollTop=$('log').scrollHeight
 })
 socket.on('connect',()=>socket.emit(code?'watch':'host',code||$('title').value,r=>{
 if(!r){socket.disconnect();btn.disabled=false;return note('Room unavailable, full, or sign-in required.')}
 active=true;btn.hidden=true;$('stop').hidden=false;$('state').textContent='🔴 LIVE'
 $('message').disabled=$('send').disabled=!token
 if(code){socket.hostId=r.host;$('heading').textContent=r.title;note('Connecting to video…');v.onplaying=()=>note('Watching live.')}
 else{
 $('preview').hidden=true;$('title').disabled=true;$('stop').textContent='End stream'
 $('invite').value=location.origin+'/#'+r;$('invite').hidden=$('copy').hidden=false;note('You are live. Share your invite privately.')
 }
 }))
}
$('go').onclick=$('watch').onclick=connect
$('chat').onsubmit=e=>{e.preventDefault();if(active){socket.emit('chat',$('message').value);$('message').value=''}}

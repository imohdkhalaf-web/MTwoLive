import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {io} from 'socket.io-client'
test('guests cannot host or join missing rooms',{timeout:10000},async t=>{
 const child=spawn(process.execPath,['server.js'],{env:{PORT:'43567'}})
 const client=io('http://127.0.0.1:43567')
 t.after(()=>{client.disconnect();child.kill()})
 assert.equal(await client.emitWithAck('host','demo'),null)
 assert.equal(await client.emitWithAck('watch','missing'),null)
})

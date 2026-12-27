import lens from './check.js'
import {spawn, execFileSync} from 'node:child_process'
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {tmpdir} from 'node:os'
import {resolve,join,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const here = dirname(fileURLToPath(import.meta.url))
const modules = resolve(here, process.env.ROUTELENS_MODULES || 'node_modules', '@knolo')
const binary = (pkg, name = 'knolo-' + pkg) => join(modules, pkg, 'bin', name + '.mjs')
const pin = JSON.parse(readFileSync(join(here,'pin.json'), 'utf8'))
const temp = mkdtempSync(join(tmpdir(), 'route-lens-'))
const env = {HOME:temp, USERPROFILE:temp, GROK_HOME:temp, TZ:'UTC', LC_ALL:'C'}
const config = join(temp, 'mount.json')
const image = join(here, 'files.v5')
const toJSON = data => JSON.stringify(data, null, 2) + '\n'
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const configData = {
  agentId:'dispatch', sessionId:'training', auditDir:join(temp, 'audit'),
  mounts:[{id:'files', path:image, ...pin, policyPath:join(here,'policy.json'),
    agents:['dispatch'], principal:'box:reader'}]
}

function connect() {
  const proc = spawn(process.execPath, [binary('mcp'), '--config', config],
    {cwd:temp,env,stdio:['pipe','pipe','inherit']})
  const lines = createInterface({input:proc.stdout})
  const iter = lines[Symbol.asyncIterator]()
  let id = 0
  const timeout = setTimeout(() => proc.kill(), 20000)
  const send = obj => proc.stdin.write(JSON.stringify({jsonrpc:'2.0',...obj}) + '\n')
  async function request(method, params={}) {
    send({id:++id,method,params})
    for (;;) {
      const {done, value} = await iter.next()
      if (done) throw Error('MCP server exited before responding')
      const message = JSON.parse(value)
      if ('method' in message && !('id' in message)) continue
      assert.equal(message.id,id)
      assert(!message.error,JSON.stringify(message.error))
      if (message.result.isError) throw Error(JSON.stringify(message.result.content))
      return message.result
    }
  }
  async function start() {
    await request('initialize',{protocolVersion:'2025-03-26',capabilities:{},
      clientInfo:{name:'route-lens',version:'1.0.0'}})
    send({method:'notifications/initialized'})
  }
  const tool = (name,args={})=>request('tools/call',{name,arguments:args})
  const close = () => {clearTimeout(timeout); lines.close(); proc.stdin.end(); proc.kill()}
  return {request,start,tool,close}
}

const read = name => readFileSync(join(here, name))
const readJSON = name => JSON.parse(read(name))
const evidence = join(here, 'evidence')
const rules = ['identity.md','load.md','savings.md']
const query = 'harbor dispatch release policy'
const save = process.argv.includes('--save')
const run = (bin,...args) => execFileSync(process.execPath,[bin,...args],
  {env,cwd:temp,encoding:'utf8',stdio:['ignore','pipe','inherit'],timeout:20000})

function rebuild() {
  // Copy an allowlist of three files into an empty home. No global source roots.
  const root = join(temp,'input')
  const output = join(temp,'build')
  const folder = join(root,'rules')
  mkdirSync(folder,{recursive:true})
  for (const name of rules) writeFileSync(join(folder,name),read('rules/' + name))
  const file = join(temp,'build.json')
  writeFileSync(file,toJSON({
    grokHome:root, output, agents:['dispatch'], agentId:'dispatch', sessionId:'training',
    scopes:{skills:{roots:[]},files:{roots:[folder]},memory:{roots:[]},transcripts:{roots:[]}}
  }))
  const out = join(temp,'release')
  run(binary('box'),'build','--config',file)
  run(binary('box'),'export','--config',file,'--out',out,'--license','Apache-2.0')
  const report = JSON.parse(readFileSync(join(out,'export-report.json')))
  assert.equal(report.ok,true)
  assert.deepEqual(report.findings,[])
  assert.deepEqual(report.overrides,[])
  assert.equal(report.images.length,1)
  assert.equal(report.images[0].chunks,3)
  assert.equal(report.images[0].stateRoot,pin.stateRoot)
  assert.deepEqual(readFileSync(join(out,'files.v5')),read('files.v5'))
  assert.deepEqual(JSON.parse(readFileSync(join(output,'policy.json'))),readJSON('policy.json'))
  console.log('Rebuilt from three rule pages · exported bytes and read policy match')
}

async function search() {
  const c = connect()
  try {
    await c.start()
    const {results} = (await c.tool('knolo_verify',{imageId:'files'})).structuredContent
    assert.equal(results.length,1)
    assert(results[0].valid)
    assert.equal(results[0].byteSha256, pin.sha256)
    assert.equal(results[0].stateRoot,pin.stateRoot)
    const {hits} = (await c.tool('knolo_search',{query,imageIds:['files'],limit:4})).structuredContent
    assert.equal(hits.length,3)
    assert.equal(new Set(hits.map(h=>h.receiptId)).size,1)
    assert.equal(new Set(hits.map(h=>h.objectId)).size,3)
    const pages = rules.map(name => {
      const path = 'rules/' + name
      const hit = hits.find(h=>h.excerpt.startsWith('source: ' + path + '\n'))
      assert(hit,'No result for ' + path)
      assert.equal(hit.imageId,'files')
      assert.equal(hit.stateRoot,pin.stateRoot)
      assert.equal(hit.start,0)
      const text = hit.excerpt.split('\n').slice(3).join('\n')
      assert.equal(text,read(path).toString('utf8').trimEnd())
      return text
    })
    return {hits,rules:lens.fromRules(pages)}
  } finally {
    c.close()
  }
}
const cli = (...args) => run(binary('cli','knolo'),'receipt',...args)

function prove(file, hits) {
  const verification = cli('verify',file,'--pack',image)
  const v = JSON.parse(verification)
  assert(v.ok && v.decision === 'allow' && v.integrity === 'record-and-replay')
  assert.equal(v.principal,'box:reader')
  assert.equal(v.byteSha256,pin.sha256)
  assert.equal(v.stateRoot,pin.stateRoot)
  const bytes = readFileSync(file)
  const b = JSON.parse(bytes)
  assert.equal(b.receipt.query, query)
  assert.equal(b.receipt.receiptId,v.receiptId)
  assert.deepEqual(b.receipt.queryResult.hits.map(h=>h.objectId),hits.map(h=>h.objectId))
  const citation = cli('cite',file,'--pack',image)
  const answer = JSON.parse(citation)
  assert.deepEqual(answer.pack,{byteSha256:pin.sha256,stateRoot:pin.stateRoot})
  assert.equal(answer.bundleSha256,'sha256-' + sha256(bytes))
  return {'bundle.json':bytes.toString('utf8'),'verify.json':verification,'cite.json':citation}
}

function calculate(input, hits) {
  const doc = readJSON('dispatch.json')
  const decisions = {}
  for (const [name,plan] of Object.entries(doc.plans)) {
    const {ok,baseline,plan:trip,ceiling,margin,issues} = lens.audit(doc,plan,input)
    decisions[name] = {ok,baseline:baseline.length,candidate:trip.length,ceiling,margin,
      orders:trip.distinct,loads:trip.trips.map(t=>t.load),issues}
    console.log(name.padEnd(10),ok ? 'PASS' : 'HOLD', (trip.length/100).toFixed(2),
      'km', issues.map(i=>i.rule + ' ' + i.detail).join(', '))
  }
  return toJSON({fixtureSha256:sha256(read('dispatch.json')), unit:'0.01 km', query,
    objectIds:hits.map(h=>h.objectId),rules:input,decisions})
}

async function main() {
  assert.deepEqual(Object.keys(pin).sort(),['sha256','stateRoot'])
  assert.equal(sha256(read('files.v5')),pin.sha256)
  rebuild()
  writeFileSync(config,toJSON(configData))
  const {hits,rules:input} = await search()
  const file = join(temp,'bundle.json')
  const exported = JSON.parse(cli('export',hits[0].receiptId,'--config',config,'--out',file))
  assert(exported.ok)
  const fresh = prove(file,hits)
  assert.equal(JSON.parse(fresh['verify.json']).receiptId,hits[0].receiptId)
  console.log('MCP · three policy hits · fresh receipt exported, verified and cited')
  const record = {'decisions.json':calculate(input,hits), ...fresh}
  if (save) {
    mkdirSync(evidence,{recursive:true})
    for (const [name,body] of Object.entries(record)) writeFileSync(join(evidence,name),body)
  }
  const archived = prove(join(evidence,'bundle.json'),hits)
  for (const [name,body] of Object.entries({...archived,'decisions.json':record['decisions.json']})) {
    assert.equal(read('evidence/' + name).toString('utf8'),body,'Drift in ' + name)
  }
  console.log('Archived verification, citation and independently computed decisions match')
}
try {
  await main()
} finally {
  rmSync(temp,{recursive:true,force:true})
}

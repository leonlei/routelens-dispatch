const {test} = require('node:test')
const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const {join} = require('node:path')
const f = require('./dispatch.json')
const {audit,fromRules,leg} = require('./check.js')
const pages = ['identity','load','savings'].map(n=>readFileSync(join(__dirname,'rules',n+'.md'),'utf8'))
const rules = fromRules(pages)
const check = (plan=f.plans.valid,doc=f,r=rules) => audit(doc,plan,r)
const codes = result => result.issues.map(i=>i.rule)
const line = {orders:[['A',1,0,1],['B',2,0,1],['C',49,0,1]],depot:[0,0],baseline:[['B','A','C']]}

test('identical traces and distances, different coverage',()=>{
  const gap = check(f.plans.omission)
  const fixed = check()
  assert.deepEqual(gap.plan.missing,['12'])
  assert.deepEqual(codes(gap),['HD1'])
  assert.equal(gap.plan.length,5885)
  assert.equal(gap.ok,false)
  assert.equal(fixed.plan.length,gap.plan.length)
  assert.equal(fixed.baseline.length,6954)
  assert.equal(fixed.plan.trips[0].legs[2],0)
  assert.deepEqual(fixed.plan.trips.map(t=>t.load),[10,10])
  assert.equal(fixed.ok,true)
})
test('a displayed 2.00% falls short by one hundredth of a km',()=>{
  const x = check(f.plans.rounding)
  assert.equal((100*(x.baseline.length-x.plan.length)/x.baseline.length).toFixed(2),'2.00')
  assert.equal(x.plan.length,6815)
  assert.equal(x.ceiling,6814)
  assert.equal(x.margin,-800)
  assert.deepEqual(codes(x),['HD3'])
  assert.equal(x.ok,false)
})
test('van capacity binds even when total capacity would suffice',()=>{
  const x = check(f.plans.capacity)
  assert.deepEqual(x.plan.trips.map(t=>t.load),[12,8])
  assert.deepEqual(codes(x),['HD2'])
  assert.equal(x.ok,false)
})
test('exactly 2% qualifies including both depot legs',()=>{
  const x = check([['A','B','C']],line)
  assert.deepEqual([x.baseline.length,x.plan.length,x.margin,x.ok],[10000,9800,0,true])
  assert.deepEqual(x.plan.trips[0].legs,[100,100,4700,4900])
})
test('unknown visits have no invented distances or savings',()=>{
  const x = check([['A','C','B','unknown']],line)
  assert.equal(x.plan.length,null)
  assert.equal(x.margin,null)
  assert.equal(x.ok,false)
  assert.deepEqual(codes(x),['HD1'])
})
test('IDs are case sensitive, with no coercion or trimming',()=>{
  assert.throws(()=>check([[12]],line),/quoted/)
  assert.throws(()=>check([[' A']],line),/quoted/)
  assert.deepEqual(check([['a','B','C']],line).plan.missing,['A'])
  assert.throws(()=>check([],{...line,orders:line.orders.concat([line.orders[0]])}),/Duplicate/)
})
test('repeat across vans, extra trips and empty routes block release',()=>{
  const x = check([['A','B','C'],['C']],line)
  assert.match(x.issues.find(i=>i.rule==='HD1').detail,/Repeated/)
  assert(codes(check([['A'],['B'],['C']],line)).includes('HD2'))
  assert(codes(check([['A','B','C'],[]],line)).includes('HD2'))
  assert.equal(check([],line).ok,false)
})
test('invalid baselines cannot support a claim',()=>{
  const zero = {depot:[0,0],orders:[['x',0,0,1]],baseline:[['x']]}
  for (const x of [check(zero.baseline,zero),check(undefined,{...f,baseline:f.plans.omission}),
      check(undefined,{...f,baseline:f.plans.capacity})]) {
    assert.equal(x.margin,null)
    assert.equal(x.ceiling,null)
    assert.equal(x.ok,false)
    assert.match(x.issues[0].detail,/Baseline/)
  }
})
test('bounded dimensions and sizes',()=>{
  assert.throws(()=>check([],{...line,depot:[0.1,0]}),/integer/)
  assert.throws(()=>check([],{...line,orders:[['a',0,0,0]]}),/load/)
  assert.throws(()=>check([],{...line,orders:Array(81).fill(['x',0,1,1])}),/80/)
  assert.throws(()=>check([Array(161).fill('C')],line),/160/)
  assert.equal(leg([-10000,-10000],[10000,10000]),2828427)
  assert.equal(leg([0,0],[1,1]),141)
})
test('incomplete and conflicting policy sets fail closed',()=>{
  assert.throws(()=>fromRules(pages.slice(1)))
  assert.throws(()=>fromRules([pages[0],pages[0],pages[2]]))
  assert.throws(()=>fromRules([pages[0],pages[1],pages[2]+'\nHD3 duplicate']))
  assert.throws(()=>fromRules([pages[0],pages[1],pages[2].replace('minBps=200','minBps=0')]))
  assert.throws(()=>fromRules([pages[0].replace('identity=exact','identity=number'),...pages.slice(1)]))
  assert.deepEqual(fromRules(pages.slice().reverse()),rules)
})
test('what-if checks actually consume the three retrieved pages',()=>{
  const revised = fromRules(pages.map(p=>p.replace('minBps=200','minBps=199').replace('capacity=10','capacity=12')))
  assert.equal(check(f.plans.rounding,f,revised).ok,true)
  assert.equal(check(f.plans.capacity,f,revised).ok,true)
  assert.equal(check(f.plans.omission,f,revised).ok,false)
})
test('80 orders at the documented limit',()=>{
  const orders = Array.from({length:80},(_,i)=>['a'+i,i+1,0,1])
  const all = orders.map(row=>row[0])
  const doc = {orders,depot:[0,0],baseline:[all.filter((id,i)=>i%2),all.filter((id,i)=>!(i%2))]}
  const fleet = fromRules(pages.map(p=>p.replace('capacity=10','capacity=40')))
  const x = check([all.slice(0,40),all.slice(40)],doc,fleet)
  assert.deepEqual([x.ok,x.plan.distinct,x.plan.length],[true,80,24000])
})

test('the standalone viewer embeds this exact engine, example and source copy',()=>{
  const ui = readFileSync(join(__dirname,'index.html'),'utf8')
  const engine = /<script id="engine">([\s\S]*?)<\/script>/.exec(ui)[1]
  assert.equal(engine.trim(),readFileSync(join(__dirname,'check.js'),'utf8').trim())
  const data = JSON.parse(/<script id="fixture" type="application\/json">(.*?)<\/script>/.exec(ui)[1])
  assert.deepEqual(data,{sample:f,pages,pin:require('./pin.json')})
})

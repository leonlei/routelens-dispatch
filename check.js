// RouteLens. An order ID stays a string even at a shared doorstep.
;(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory()
  else root.RouteLens = factory()
})(globalThis, function () {
  'use strict'

  function need(ok, what) {
    if (!ok) throw new Error(what)
  }
  const whole = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
  const point = p => Array.isArray(p) && p.length === 2 && p.every(n => whole(n, -10000, 10000))
  const idOK = id => typeof id === 'string' && /^[a-zA-Z0-9_.-]{1,32}$/.test(id)
  const limit = 80

  function fromRules(pages) {
    need(Array.isArray(pages) && pages.length === 3, 'Provide all three rule pages')
    const rows = pages.map(page => {
      const rule = page.split(/\r?\n/).filter(line => /^HD\d+ /.test(line))
      need(rule.length === 1, 'Expected one rule per page')
      return rule[0]
    }).sort()
    need(rows[0] === 'HD1 check=manifest occurrence=once identity=exact', 'Unsupported ID rule')
    const load = /^HD2 check=load vehicles=([1-9]\d*) capacity=([1-9]\d*)$/.exec(rows[1])
    const cost = /^HD3 check=distance returns=yes metric=euclidean scale=100 minBps=([1-9]\d*)$/.exec(rows[2])
    need(load && cost, 'Missing or unsupported load or distance rule')
    const [vans, capacity, minBps] = [load[1], load[2], cost[1]].map(Number)
    need(whole(vans, 1, limit) && whole(capacity, 1, 100000) && whole(minBps, 1, 10000),
      'Values outside supported rule range')
    return Object.freeze({vans, capacity, minBps})
  }

  // All sides are integers. At the stated coordinate bounds even 4*s fits exactly.
  function leg(a, b) {
    const s = 10000 * ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2)
    const k = Math.floor(Math.sqrt(s))
    return 4 * s >= (2 * k + 1) ** 2 ? k + 1 : k
  }

  function audit(doc, candidate, rules) {
    need(doc && point(doc.depot), 'Use two integer depot coordinates within ±10000')
    need(Array.isArray(doc.orders) && whole(doc.orders.length, 1, limit), 'Use 1–80 orders')
    const orders = new Map()
    for (const row of doc.orders) {
      need(Array.isArray(row) && row.length === 4, 'Each order needs [ID, x, y, load]')
      const [id, x, y, load] = row
      need(idOK(id), 'Order IDs must be quoted strings of 1–32 letters, digits, dots, underscores or hyphens')
      need(!orders.has(id), 'Duplicate ID in the manifest — ' + id)
      need(point([x, y]) && whole(load, 1, 100000), 'Invalid coordinates or load for ' + id)
      orders.set(id, {xy:[x,y], load})
    }

    function inspect(plan) {
      need(Array.isArray(plan) && plan.length <= limit, 'Provide an array of up to 80 trips')
      const issues = []
      const issue = (rule, detail) => issues.push({rule, detail})
      const seen = new Set()
      const unknown = new Set()
      const repeated = new Set()
      let count = 0
      if (plan.length > rules.vans) issue('HD2', 'Too many trips — ' + plan.length)
      if (!plan.length) issue('HD2', 'No trips')
      const trips = plan.map((ids,i) => {
        need(Array.isArray(ids) && (count += ids.length) <= 2 * limit, 'Use at most 160 visits across trips')
        if (!ids.length) issue('HD2', 'Empty trip ' + (i + 1))
        let load = 0
        const path = [doc.depot]
        let complete = true
        for (const id of ids) {
          need(idOK(id), 'Trip IDs must be quoted strings in the same format as order IDs')
          if (seen.has(id)) repeated.add(id)
          seen.add(id)
          const order = orders.get(id)
          if (!order) {
            unknown.add(id)
            complete = false
            continue
          }
          path.push(order.xy)
          load += order.load
        }
        // No fabricated shortcuts through unknown visits.
        if (!complete) return {load:null, length:null, legs:null}
        if (load > rules.capacity) issue('HD2', 'Van ' + (i + 1) + ' carries ' + load + ' of ' + rules.capacity)
        path.push(doc.depot)
        const legs = path.slice(1).map((to,j) => leg(path[j], to))
        return {load, length:legs.reduce((s,n)=>s+n, 0), legs}
      })
      const missing = [...orders.keys()].filter(id => !seen.has(id))
      if (missing.length) issue('HD1', 'Missing — ' + missing.join(', '))
      if (unknown.size) issue('HD1', 'Unknown — ' + [...unknown].join(', '))
      if (repeated.size) issue('HD1', 'Repeated — ' + [...repeated].join(', '))
      const length = unknown.size ? null : trips.reduce((s,t)=>s+t.length, 0)
      return {length, trips, missing, distinct:orders.size - missing.length, issues}
    }

    const baseline = inspect(doc.baseline)
    if (baseline.length === 0) baseline.issues.push({rule:'HD3', detail:'Baseline has zero distance'})
    const plan = inspect(candidate)
    const issues = [...baseline.issues.map(i=>({...i,detail:'Baseline · ' + i.detail})), ...plan.issues]
    const b = baseline.length
    const c = plan.length
    const ceiling = baseline.issues.length ? null : Math.floor(b * (10000 - rules.minBps) / 10000)
    const margin = ceiling === null || c === null ? null : (b - c) * 10000 - b * rules.minBps
    if (margin !== null && margin < 0) issues.push({rule:'HD3',detail:'Below the minimum distance saving'})
    return {ok:issues.length === 0, baseline, plan, ceiling, margin, issues}
  }

  return Object.freeze({audit, fromRules, leg})
})

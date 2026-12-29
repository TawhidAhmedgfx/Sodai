// The order of stops for a rider with several orders. Run: node tests/route.test.mjs
import assert from 'node:assert/strict';
import { airKm, plan } from '../src/lib/route.ts';
const at = { lat: 24.08, lng: 89.63 }, p = (n, e) => ({ lat: 24.08 + n / 111, lng: 89.63 + e / 101 }), H = Date.now() + 3600e3;
const j = (id, picked, shop, home, due = H) => ({ id, picked, shop, home, due }), show = (s) => s.map((x) => x.id + x.kind[0]).join(' ');
assert.ok(Math.abs(airKm(at, p(3, 0)) - 3) < 0.05);
assert.equal(show(plan([j(1, false, p(1, 0), p(4, 0)), j(2, false, p(1.2, 0), p(3, 0))], at)), '1s 2s 2h 1h'); // both shops first, then the nearer home
assert.equal(show(plan([j(1, true, null, p(5, 0)), j(2, true, null, p(1, 0)), j(3, true, null, p(2, 0))], at)), '2h 3h 1h');
assert.equal(show(plan([j(1, true, null, p(5, 0), Date.now() + 5 * 60e3), j(2, true, null, p(1, 0))], at)), '1h 2h'); // running out of time
assert.equal(show(plan([j(1, true, null, p(5, 0)), j(2, true, null, p(1, 0))], at, 1)), '1h 2h'); // the rider's own choice
assert.equal(show(plan([j(1, true, null, null), j(2, true, null, p(1, 0))], null)).length, 5); // no places, no crash
const many = plan([1, 2, 3].map((i) => j(i, false, p(i, 0), p(0, i))), at); assert.equal(many.length, 6); for (const i of [1, 2, 3]) assert.ok(many.findIndex((s) => s.id === i && s.kind === 'shop') < many.findIndex((s) => s.id === i && s.kind === 'home'));
console.log('route PASSED');

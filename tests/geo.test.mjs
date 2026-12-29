// Spellings real people type. Run: node tests/geo.test.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs';
import { findPlaces, sound } from '../shared/geo.ts';
const all = JSON.parse(fs.readFileSync(new URL('../shared/places.json', import.meta.url))).map((p, i) => ({ id: i + 1, ...p }));
const want = { 'দক্ষিণ বনগ্রাম': ['দক্ষিণ বনগ্রাম', 'দক্ষিন বনগ্রাম', 'dokkhin bongram', 'dakshin bangram', 'dokhin bongram', 'dakkhin', 'বনগ্রাম দক্ষিণ'], 'বৃশালিখা': ['বৃশালিখা', 'brishalikha', 'brisalikha', 'বৃসালিখা', 'brishalika', 'brish'], 'সিএন্ডবি বাজার': ['c&b', 'C&B bazar', 'cnb', 'সিএন্ডবি', 'সি এন্ড বি', 'সিএনবি'], 'বেড়া বাজার': ['বেড়া বাজার', 'বেড়া বাজার', 'bera bazar', 'bera bajar', 'বেরা বাজার'],
  'হাতিগাড়া': ['hatigara', 'hatigora', 'হাতিগারা', 'হাতিগাড়া'], 'পেঁচাকোলা': ['pechakola', 'পেচাকোলা', 'pachakola'], 'নাটিয়াবাড়ী': ['natiabari', 'নাটিয়াবাড়ি', 'natiyabari'], 'কাশিনাথপুর হাট': ['kashinathpur', 'kasinathpur', 'কাশীনাথপুর'], 'আমাইকোলা': ['amaikola', 'আমাইকলা', 'amaicola'], 'সানিলা': ['sanila', 'shanila', 'সানিলা'], 'শীতলপুর': ['shitolpur', 'sitalpur', 'শিতলপুর'], 'বিশ্বনাথপুর': ['bishwanathpur', 'biswanathpur', 'bishonathpur'], 'কৈটোলা': ['koitola', 'kaitola', 'কইটোলা'], 'ঘোপশিলেন্দা': ['ghopshilenda', 'gopsilenda'] };
let bad = 0, n = 0;
for (const [name, qs] of Object.entries(want)) for (const q of qs) { n++; const r = findPlaces(all, q, 3).map((p) => p.name); if (!r.includes(name)) { bad++; console.log('MISS', q, '->', r, sound(q), sound(name)); } }
assert.equal(findPlaces(all, 'যদুপুর').filter((p) => p.name === 'যদুপুর').length, 2); assert.equal(findPlaces(all, 'zzzz').length, 0); assert.equal(findPlaces(all, '').length, 40);
const t = performance.now(); for (let i = 0; i < 200; i++) findPlaces(all, 'dokkhin bongram'); console.log(((performance.now() - t) / 200).toFixed(2), 'ms per search');
assert.equal(bad, 0); console.log(n, 'spellings found, PASSED');

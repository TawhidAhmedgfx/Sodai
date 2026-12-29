"""Turns shared/Bera_Upazila_Gram_List.xlsx into shared/places.json and the seed migration.
The sheet has no "nearest bazar" column. BAZARS and NEAR below are a DRAFT made from its notes and
summary page, so every row is written with verified = false. The admin corrects them in the app.
Run: python3 tools/make-places.py"""
import json, openpyxl, re
wb = openpyxl.load_workbook('shared/Bera_Upazila_Gram_List.xlsx'); P = 'বেড়া পৌরসভা'
s = lambda c: re.sub(r'\s+', ' ', str(c or '')).strip()
# name, English, extra spellings, union, thana. Only names that stand in the sheet.
BAZARS = [('বেড়া বাজার', 'Bera Bazar', ['bera bajar'], P, 'বেড়া'), ('সিএন্ডবি বাজার', 'C&B Bazar', ['cnb', 'c and b', 'সি এন্ড বি', 'সিএনবি'], P, 'বেড়া'), ('বনগ্রাম বাজার', 'Bongram Bazar', [], P, 'বেড়া'),
  ('ডাকবাংলা বাজার', 'Dakbanglo Bazar', ['ডাকবাংলো'], P, 'বেড়া'), ('মোহনগঞ্জ বাজার', 'Mohongonj Bazar', ['mohanganj'], P, 'বেড়া'), ('করমজা বাজার', 'Koromja Bazar', ['karamja'], P, 'বেড়া'),
  ('খাকছাড়া হাটবাজার', 'Khakchara Hat', ['কৈলা'], 'চাকলা', 'বেড়া'), ('রাকসা বাজার', 'Raksa Bazar', [], 'নতুন ভারেঙ্গা', 'বেড়া'), ('নতুন বাজার', 'Notun Bazar', [], 'নতুন ভারেঙ্গা', 'বেড়া'), ('বাটিয়াখড়া বাজার', 'Batiakhara Bazar', [], 'নতুন ভারেঙ্গা', 'বেড়া'),
  ('কাশিনাথপুর হাট', 'Kashinathpur Hat', ['kashinathpur bazar', 'কাশীনাথপুর'], 'জাতসাখিনী', 'আমিনপুর'), ('আমিনপুর বাজার', 'Aminpur Bazar', [], 'জাতসাখিনী', 'আমিনপুর'), ('নাটিয়াবাড়ী হাট', 'Natiabari Hat', [], 'জাতসাখিনী', 'আমিনপুর'),
  ('মাসুমদিয়া বাজার', 'Masumdia Bazar', ['মাশুমদিয়া'], 'মাশুমদিয়া', 'আমিনপুর'), ('বাঁধের হাট', 'Badher Hat', ['bandher hat'], 'মাশুমদিয়া', 'আমিনপুর'), ('কাজিরহাট', 'Kazirhat', ['kajirhat'], 'মাশুমদিয়া', 'আমিনপুর'),
  ('ভবানীপুর বাজার', 'Bhobanipur Bazar', ['bhabanipur'], 'রূপপুর', 'আমিনপুর'), ('কৈটোলা স্লুইজ গেট বাজার', 'Koitola Sluice Gate Bazar', [], 'কৈটোলা', 'বেড়া'), ('হাটুরিয়া বাজার', 'Haturia Bazar', [], 'হাটুরিয়া নাকালিয়া', 'বেড়া'),
  ('নাকালিয়া বাজার', 'Nakalia Bazar', [], 'হাটুরিয়া নাকালিয়া', 'বেড়া'), ('রামনারায়ণপুর হাট', 'Ramnarayanpur Hat', [], 'ঢালারচর', 'আমিনপুর'), ('গোয়ালনগর হাট', 'Goyalnagar Hat', [], 'ঢালারচর', 'আমিনপুর')]
BERA, CNB, BON, DAK, MOH, KOR = [b[0] for b in BAZARS[:6]]
WARD = {'০১': [BON, BERA, CNB], '০২': [BON, BERA], '০৩': [BERA, BON], '০৪': [BERA, DAK], '০৫': [MOH, BERA], '০৬': [MOH, BERA], '০৭': [MOH, BERA], '০৮': [CNB, BERA], '০৯': [BERA, CNB], '১০': [KOR, CNB]}
UNION = {'চাকলা': ['খাকছাড়া হাটবাজার'], 'নতুন ভারেঙ্গা': ['রাকসা বাজার', 'নতুন বাজার'], 'পুরান ভারেঙ্গা': ['কাশিনাথপুর হাট'], 'জাতসাখিনী': ['আমিনপুর বাজার', 'কাশিনাথপুর হাট'], 'মাশুমদিয়া': ['মাসুমদিয়া বাজার', 'বাঁধের হাট', 'কাজিরহাট'],
  'রূপপুর': ['ভবানীপুর বাজার'], 'কৈটোলা': ['কৈটোলা স্লুইজ গেট বাজার'], 'হাটুরিয়া নাকালিয়া': ['হাটুরিয়া বাজার', 'নাকালিয়া বাজার'], 'ঢালারচর': ['রামনারায়ণপুর হাট', 'গোয়ালনগর হাট']}
# Where a note in the sheet says more than the ward or union does
SPECIAL = {'বৃশালিখা': [CNB, BERA], 'বৃশালিখা পশ্চিম পাড়া': [CNB, BERA], 'কোল ঘাট': [BERA, BON], 'শ্মশান ঘাট': [BERA, BON], 'আমাইকোলা': [CNB, KOR], 'নিশিবাড়ী': [KOR, CNB], 'বাটিয়াখড়া': ['বাটিয়াখড়া বাজার', 'রাকসা বাজার'], 'নতুন বাটিয়াখড়া': ['বাটিয়াখড়া বাজার', 'রাকসা বাজার'],
  'নাটিয়াবাড়ী': ['নাটিয়াবাড়ী হাট', 'আমিনপুর বাজার'], 'নাকালিয়া': ['নাকালিয়া বাজার'], 'পেঁচাকোলা': ['নাকালিয়া বাজার', 'হাটুরিয়া বাজার'], 'নতুন পেঁচাকোলা': ['নাকালিয়া বাজার', MOH], 'গোয়ালনগর': ['গোয়ালনগর হাট', 'রামনারায়ণপুর হাট']}
LAND = {'কোল ঘাট', 'শ্মশান ঘাট', 'কলেজ হাসপাতাল চত্বর'}
def split(name):  # "বনগ্রাম দক্ষিণ (দক্ষিণ বনগ্রাম)" -> name + spelling people also use
    m = re.match(r'^(.*?)\s*\((.+)\)$', name); return (m[1], [m[2]]) if m else (name, [])
out = [dict(name=n, name_en=e, aliases=a, kind='bazar', union_name=u, ward='', thana=t, post_code='', note='', bazars=[]) for n, e, a, u, t in BAZARS]; by = {(p['name'], p['union_name']): p for p in out}
def add(name, en, kind, union, ward, thana, post, note, near):
    bn, al = split(name); e, al2 = split(en)
    if bn == 'বনগ্রাম দক্ষিণ': bn, al = 'দক্ষিণ বনগ্রাম', ['বনগ্রাম দক্ষিণ', 'Dakkhin Bongram']  # the name already used in the app
    if 'বাসা' in al: bn, al, al2, e = 'বনগ্রাম বাজার আবাসিক', ['বনগ্রাম বাজার বাসা'], [], 'Bongram Bazar Abashik'
    row = by.get((bn, union))
    if row: row.update(ward=ward, post_code=post, note=note); return
    row = dict(name=bn, name_en=e, aliases=al + al2, kind='landmark' if bn in LAND else kind, union_name=union, ward=ward, thana=thana, post_code=post, note=note, bazars=SPECIAL.get(bn) or near)
    assert (bn, union) not in by, bn; by[(bn, union)] = row; out.append(row)
rows = list(wb['Pourashava Moholla'].iter_rows(min_row=5, max_row=49, values_only=True)); rows.sort(key=lambda r: 'বাসা' in s(r[2]))
for r in rows:
    k = s(r[4]); add(s(r[2]), s(r[3]), 'bazar' if 'বাজার' in k else 'para', P, s(r[1]), 'বেড়া', s(r[5]), s(r[7]), WARD[s(r[1])[:2]])
for r in wb['Union Gram List'].iter_rows(min_row=5, max_row=131, values_only=True):
    u = split(s(r[1]))[0]; w = s(r[4]); add(s(r[5]), s(r[6]), 'village', u, '' if w == 'উল্লেখ নেই' else w, s(r[3]), s(r[7]).replace('*', ''), '' if s(r[8]) == 'নিশ্চিতকৃত গ্রাম' else s(r[8]), UNION[u])
names = {p['name'] for p in out if p['kind'] == 'bazar'}; assert all(b in names for p in out for b in p['bazars'])
json.dump(out, open('shared/places.json', 'w'), ensure_ascii=False, indent=0)
q = lambda v: "'" + v.replace("'", "''") + "'"
with open('supabase/migrations/08_bera_places.sql', 'w') as f:
    f.write('-- Made by tools/make-places.py from shared/Bera_Upazila_Gram_List.xlsx. Nearest bazars are a draft: verified = false.\n'
      '-- The two places that already exist keep their id, so accounts and orders stay as they are.\n'
      "update public.areas set union_name = 'বেড়া পৌরসভা' where name in ('বেড়া বাজার', 'দক্ষিণ বনগ্রাম') and union_name = '';\n"
      'insert into public.areas (name, name_en, aliases, kind, union_name, ward, thana, post_code, note, fare) values\n')
    f.write(',\n'.join('(' + ', '.join([q(p['name']), q(p['name_en']), 'array[' + ', '.join(map(q, p['aliases'])) + ']::text[]', q(p['kind']), q(p['union_name']), q(p['ward']), q(p['thana']), q(p['post_code']), q(p['note']), '20' if p['union_name'] == P else 'null']) + ')' for p in out))
    f.write('\non conflict (name, union_name) do update set name_en = excluded.name_en, aliases = excluded.aliases, kind = excluded.kind, ward = excluded.ward, thana = excluded.thana, post_code = excluded.post_code, note = excluded.note;\n')
    f.write('insert into public.area_bazars (area_id, bazar_id, rank)\nselect a.id, b.id, x.rank from (values\n' + ',\n'.join(f"({q(p['name'])}, {q(p['union_name'])}, {q(b)}, {i + 1})" for p in out for i, b in enumerate(p['bazars'])) + '\n) x(area, un, bazar, rank) join public.areas a on a.name = x.area and a.union_name = x.un join public.areas b on b.name = x.bazar and b.kind = \'bazar\';\n')
from collections import Counter
assert len(out) == 45 + 127 + sum(not p['post_code'] for p in out if p['kind'] == 'bazar')
print(len(out), Counter(p['kind'] for p in out), 'links', sum(len(p['bazars']) for p in out), 'no bazar', [p['name'] for p in out if not p['bazars'] and p['kind'] != 'bazar'])

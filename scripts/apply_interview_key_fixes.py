"""Applies four clinical key fixes to public/interview/bank.json.

The bank at this tip is a single minified line, so a text patch against it would be
several megabytes of one-line replacement. This script carries the same four edits as
data, asserts the pre-fix state of each item before changing anything, and writes the
file back byte-for-byte in the format it arrived in (minified, single line, trailing
newline as found).

Run from the repo root:  python3 scripts/apply_interview_key_fixes.py [--dry]
Idempotent: an item already carrying the new text is reported and left alone. An item
matching neither the old nor the new state stops the run with exit 1, changing nothing.

Manifest - what changed and why:

daf-11 (dar-al-fouad): stem volume 250 mL -> 450 mL, why reworded.
  The item quoted re-exploration criteria (400 mL in one hour, or 200 mL an hour for
  four hours) that 250 mL in one hour does not meet, so a candidate who knew the
  criteria was marked wrong for knowing them. At 450 mL the stem meets the criterion
  the why quotes and escalation is right for the stated reason.

daf-14 (dar-al-fouad): key moved from option 1 to option 0, options rewritten, why
and source replaced.
  The key said there is no weight limit after a sternotomy, following two hospitals'
  patient-education leaflets - not what candidates are taught or what unit protocols
  say. The key is now the precaution as taught: nothing heavier than 10 lb (4.5 kg)
  for six to eight weeks, normal lifting from about twelve weeks. Sourced to two NHS
  leaflets that carry the limit.

taiba-a12 (taiba-hospital): same change as daf-14, at six weeks.
  Same rule, same problem, same sources. At six weeks the patient is at the end of the
  window rather than past it, and the decision belongs to his review.

g13 (general): keyed option rewritten to its source's own wording.
  The source names gloves and a gown, with mask and eye protection if contact with
  secretions is possible; the key said "gloves and apron", excluding the gown the
  source names and contradicting hadi-a10 in the same bank, which keys gloves and a
  gown for the same fact.
"""

import json
import sys

PATH = 'public/interview/bank.json'
DRY = '--dry' in sys.argv

STERNAL_LABEL = (
    'Royal Brompton and Harefield hospitals, After your heart operation (March 2025), p9-10: "Do not lift, push or hold '
    'anything heavier than 10lbs / 4.5kg (such as babies or pets) for 6 to 8 weeks after your operation", and "You should '
    'be able to start normal lifting 12 weeks after your operation"; Leicester\'s Hospitals, After your cardiac surgery '
    '(reviewed August 2024), p2: "Do not lift anything heavier than 10lbs/4.5kg when using both hands and 5lbs/2.2kg when '
    'using 1 hand", "Do not carry bags of shopping or push shopping trolleys", with "lifting a full kettle" among the '
    'things to avoid in the first 6 to 8 weeks; read 11 Dec 2026 (NHS patient information, no reuse terms stated)'
)
STERNAL_URL = ('https://www.rbht.nhs.uk/sites/default/files/PILs/After%20your%20heart%20operation%20-%20Royal%20Brompton'
               '%20Hospital%20-%20March%202025.pdf')

EDITS = [
    {
        'id': 'daf-11', 'collection': 'dar-al-fouad',
        'why': 'stem volume 250 mL -> 450 mL, why reworded so the stem meets the criterion the item cites',
        'old_prompt': 'After coronary artery bypass, the chest drain drains 250 mL in one hour. What do you do?',
        'new_prompt': 'After coronary artery bypass, the chest drain drains 450 mL in one hour. What do you do?',
        'new_why': ('Chest tube output of 400 mL in one hour, or 200 mL an hour for four hours running, is the published '
                    'criterion for re-exploration after cardiac surgery, and 450 mL in one hour meets it. Drain output is a '
                    'vital sign after cardiac surgery: the surgeon is called now, and blood products are prepared while the '
                    'patient is assessed.'),
    },
    {
        'id': 'daf-14', 'collection': 'dar-al-fouad',
        'why': 'key moved to option 0, the sternal precaution with the weight limit; options, why and source replaced',
        'old_keyed_contains': 'no set weight limit',
        'new_options': [
            'No: nothing heavier than about 4.5 kg, and no pushing or pulling with the arms, for six to eight weeks, and '
            'normal lifting only from about twelve weeks once the surgeon has reviewed him',
            'Yes, there is no set weight limit, but use both arms together and stop if it hurts',
            'Yes, and he can go back to the gym as soon as he feels ready, since the bone is already stable',
            'Only if someone else is in the house, because the sternum cannot take any load at all in the first month',
        ],
        'new_correct': 0,
        'new_why': ('Sternal precautions are what a patient is taught after a sternotomy: lifting, pushing and holding are '
                    'limited to 10 lb (4.5 kg) for six to eight weeks, which excludes a full kettle and a bag of shopping, '
                    'with normal lifting from about twelve weeks. Some units have moved to technique-based advice without a '
                    'fixed weight limit, but the precaution with the limit is what candidates are taught and marked against, '
                    'and the reason for it is that the sternum is still healing.'),
        'new_source': {'label': STERNAL_LABEL, 'url': STERNAL_URL},
    },
    {
        'id': 'taiba-a12', 'collection': 'taiba-hospital',
        'why': 'key moved to option 0, the sternal precaution with the weight limit; options, why and source replaced',
        'old_keyed_contains': 'weight limit',
        'new_options': [
            'Not yet: for six to eight weeks the limit is about 4.5 kg with both hands, with no bags of shopping and no '
            'pushing up through the arms, and he should ask at his review before going back to heavy lifting',
            'It is fine now that the wound has healed, because there is no set weight limit after a sternotomy',
            'He should test it to see whether it hurts',
            'Only avoid lifting on the days he feels tired',
        ],
        'new_correct': 0,
        'new_why': ('The advice given after a sternotomy is that lifting, pushing and holding are limited to 10 lb (4.5 kg) '
                    'for six to eight weeks, that bags of shopping are carried by someone else, and that pushing up through '
                    'the arms waits until about twelve weeks once the surgeon has reviewed him. At six weeks he is at the end '
                    'of that window, and the decision to go back to heavy lifting belongs to his review.'),
        'new_source': {'label': STERNAL_LABEL, 'url': STERNAL_URL},
    },
    {
        'id': 'g13', 'collection': 'general',
        'why': 'keyed option rewritten to its source wording: gloves and a gown, with mask and eye protection where '
               'secretions are possible',
        'old_option0_starts': 'Gloves and apron',
        'new_option0': ('Gloves and a gown before entering the room, with mask and eye protection if contact with secretions '
                        'is possible, hand hygiene before and after, and shared equipment cleaned between patients'),
        'new_why': ('The PPE required before entering a contact precaution room is gloves and a gown, with mask and eye '
                    'protection if contact with secretions is possible; hand hygiene before and after and cleaning of shared '
                    'equipment complete the precaution. An apron is not a gown, because it leaves the arms uncovered, and the '
                    'other item in the bank on contact precautions keys the same wording, so the two now agree.'),
    },
]


def main():
    with open(PATH, encoding='utf-8') as f:
        raw = f.read()
    bank = json.loads(raw)
    trailing = '\n' if raw.endswith('\n') else ''

    applied, skipped = 0, 0
    for e in EDITS:
        coll = next((c for c in bank['collections'] if c['id'] == e['collection']), None)
        if coll is None:
            sys.exit(f"STOP: collection {e['collection']} not found")
        it = next((i for i in (coll.get('items') or []) if i['id'] == e['id']), None)
        if it is None:
            sys.exit(f"STOP: item {e['id']} not found in {e['collection']}")

        already = (
            ('new_prompt' in e and it.get('prompt') == e['new_prompt'])
            or ('new_options' in e and it.get('options') == e['new_options'])
            or ('new_option0' in e and (it.get('options') or [None])[0] == e['new_option0'])
        )
        if already:
            print(f"already applied  {e['id']}")
            skipped += 1
            continue

        if 'old_prompt' in e and it.get('prompt') != e['old_prompt']:
            sys.exit(f"STOP: {e['id']} prompt is not the expected pre-fix text:\n  found: {it.get('prompt')}")
        if 'old_keyed_contains' in e:
            keyed = (it.get('options') or [''])[it['correct']]
            if e['old_keyed_contains'] not in keyed:
                sys.exit(f"STOP: {e['id']} keyed option does not contain {e['old_keyed_contains']!r}:\n  found: {keyed}")
        if 'old_option0_starts' in e and not (it.get('options') or [''])[0].startswith(e['old_option0_starts']):
            sys.exit(f"STOP: {e['id']} option 0 does not start with {e['old_option0_starts']!r}:\n  found: {it['options'][0]}")

        if 'new_prompt' in e:
            it['prompt'] = e['new_prompt']
        if 'new_options' in e:
            it['options'] = e['new_options']
        if 'new_option0' in e:
            it['options'][0] = e['new_option0']
        if 'new_correct' in e:
            it['correct'] = e['new_correct']
        if 'new_why' in e:
            it['why'] = e['new_why']
        if 'new_source' in e:
            it['source'] = e['new_source']
        print(f"applied          {e['id']}  - {e['why']}")
        applied += 1

    out = json.dumps(bank, ensure_ascii=False, separators=(',', ':')) + trailing
    if DRY:
        print(f"\ndry run: {applied} would change, {skipped} already applied; nothing written")
        return
    if out != raw:
        with open(PATH, 'w', encoding='utf-8') as f:
            f.write(out)
    print(f"\n{applied} applied, {skipped} already applied; {PATH} written ({len(out.encode())} bytes)")


if __name__ == '__main__':
    main()

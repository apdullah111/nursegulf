/* NurseGulf roster.

   ONE source of truth, used twice: the team page renders from it, and every letter NurseGulf sends
   is signed by the person it names for that week. Two lists in two places is how a letter ends up
   signed by somebody the team page says has a different job, so this file is the only place a
   name or a role is written down.

   Names and roles only. No credentials, no degrees, no years of experience, no clinical titles,
   and no photographs attached to a name. Those are the two lines the owner will not cross: nothing
   invented that sounds like a qualification, and no real face put to an invented person.

   Rotation is one place per calendar week, driven by the date alone. Nothing is stored, so the
   page and the signature can never disagree about who is where: the same date always gives the
   same answer on both. */

var NG_ROSTER = {
  men: [
    { name: 'Ahmed Sherif',  role: 'Engineering' },
    { name: 'Mahmoud Adel',  role: 'Site operations' },
    { name: 'Karim Nabil',   role: 'Design' },
    { name: 'Mostafa Tarek', role: 'Listings' }
  ],
  women: [
    { name: 'Nourhan Adel',  role: 'Content' },
    { name: 'Mariam Fathy',  role: 'Practice content' },
    { name: 'Salma Hossam',  role: 'Design' },
    { name: 'Aya Mostafa',   role: 'Support' },
    { name: 'Heba Gamal',    role: 'Operations' },
    { name: 'Rana Ibrahim',  role: 'Content' },
    { name: 'Doaa Sameh',    role: 'Quality checks' },
    { name: 'Nada Ashraf',   role: 'Community' },
    { name: 'Shaimaa Fouad', role: 'Listings' }
  ]
};

/* Weeks since a fixed Monday, in local time, so the whole site turns over at the same moment and
   a Sunday-night letter and a Monday-morning letter are the only pair that can differ. */
function ngWeekIndex(date) {
  var d = date || new Date();
  var midnight = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  var monday = midnight - ((d.getDay() + 6) % 7) * 86400000;
  return Math.floor(monday / (7 * 86400000));
}

function ngTake(list, n, offset) {
  var out = [];
  for (var i = 0; i < n && i < list.length; i++) out.push(list[(offset + i) % list.length]);
  return out;
}

/* Who signs a letter written now. One woman per week, cycling the pool in order. */
function ngSignatory(date) {
  return NG_ROSTER.women[ngWeekIndex(date) % NG_ROSTER.women.length];
}

/* What the team page shows: three men, then the seven women beginning with this week's signatory,
   so the person signing the letters is always somebody the page shows that week. */
function ngVisibleTeam(date) {
  var turn = ngWeekIndex(date);
  var picked = ngTake(NG_ROSTER.men, 3, turn % NG_ROSTER.men.length)
    .concat(ngTake(NG_ROSTER.women, 7, turn % NG_ROSTER.women.length));
  var shift = turn % picked.length;
  return picked.slice(shift).concat(picked.slice(0, shift));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { NG_ROSTER: NG_ROSTER, ngWeekIndex: ngWeekIndex, ngSignatory: ngSignatory, ngVisibleTeam: ngVisibleTeam };
}

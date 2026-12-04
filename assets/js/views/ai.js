/* ==========================================================================
   KESTREL — AI Scout
   Deterministic, explainable shortlist inference from a natural-language brief
   ========================================================================== */
(function (global) {
  'use strict';
  var U = global.KIT, KD = global.KD, UI = global.KUI, KV = global.KV = global.KV || {};
  var state = { brief: '', filters: null, results: [], ran: false, relaxed: false, relaxNote: '' };
  var EX = [
    'Left-footed U21 winger with high xA, under €25m, Ligue 1 or Eredivisie',
    'Ball-winning midfielder, 23 or younger, Premier League, press resistant',
    'Moroccan league striker with aerial presence and a value gap',
    'Right-footed centre-back, elite passing, under €15m'
  ];
  var TRAITS = [
{ id: 'press-resistance', keys: ['press resistant', 'press resistance', 'resistant au pressing', 'resistant to press', 'beat the press', 'beats the press', 'press-proof'], pct: ['pp', 'pa'], label: 'Press resistance' },
{ id: 'pressing', keys: ['press', 'pressing', 'counter-press', 'counterpress', 'gegenpress', 'high press', 'ball magnet', 'work rate', 'engine', 'intensity'], pct: ['pr', 'da'], label: 'Pressing', skip: /press[- ]resistan|resistant au pressing|resistant to press|beat(s)? the press|press-proof/ },
{ id: 'chance-creation', keys: ['creative', 'chance', 'chances created', 'xa', 'assist', 'playmak', 'key pass', 'final ball', 'incisive', 'line-breaking', 'line breaking', 'through ball'], pct: ['xa', 'pa'], label: 'Chance creation' },
{ id: 'finishing', keys: ['goal', 'finish', 'score', 'poacher', 'striker', 'clinical', 'conversion', 'xg', 'shot volume', 'penalty box', 'fox in the box'], pct: ['go', 'xg'], label: 'Finishing' },
{ id: 'aerial', keys: ['aerial', 'header', 'height', 'physical', 'target man', 'dominant in air', 'aerial duel', 'set piece'], pct: ['ae', 'du'], label: 'Aerial' },
{ id: 'dribbling', keys: ['pace', 'drib', '1v1', 'carry', 'winger', 'take-on', 'take on', 'progressive carry', 'flair', 'explosive', 'inside forward', 'wide'], pct: ['dr', 'du'], label: 'Dribbling' },
{ id: 'defending', keys: ['defend', 'tackle', 'ball-winning', 'ball winner', 'intercept', 'destroyer', 'recover', 'screen', 'anchor', 'holding', 'pressing'], pct: ['tk', 'it', 'rc'], label: 'Defending' },
{ id: 'passing', keys: ['pass', 'build-up', 'build up', 'progressive', 'metronome', 'distribut', 'deep-lying', 'deep lying', 'regista', 'quarterback', 'line-breaking pass', 'long ball', 'switch'], pct: ['pa', 'pp'], label: 'Passing' },
{ id: 'duels', keys: ['duel', 'win', 'physical', 'contest', 'ground duel'], pct: ['du', 'tk'], label: 'Duels' },
{ id: 'goalkeeping', keys: ['shot stop', 'shot-stopping', 'save', 'clean sheet', 'sweeper keeper', 'goalkeeper distribution', 'command area', 'reflex', 'penalty'], pct: ['savepct', 'pa'], label: 'Goalkeeping' }
];
function normText(value) {
return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/€/g, ' eur ').replace(/\+/g, ' plus ').replace(/(\d)[.,](?=\d)/g, '$1q').replace(/[^a-z0-9]+/g, ' ').trim().replace(/(\d)q(\d)/g, '$1.$2');
}
var LEAGUE_HINTS = {
// England
'english premier league': 47, 'premier league': 47, 'epl': 47, 'england': 47, 'english': 47, 'angleterre': 47, 'anglais': 47, 'inglaterra': 47,
'english championship': 48, 'england championship': 48, 'second division england': 48, 'championship': 48,
// Spain
'la liga': 87, 'laliga': 87, 'spanish la liga': 87, 'spain': 87, 'spanish': 87, 'espagne': 87, 'espagnol': 87, 'espana': 87,
// Italy
'serie a': 55, 'italian serie a': 55, 'italy': 55, 'italian': 55, 'italie': 55, 'italien': 55, 'italia': 55,
// Germany
'bundesliga': 54, 'german bundesliga': 54, 'germany': 54, 'german': 54, 'allemagne': 54, 'allemand': 54, 'deutschland': 54, 'alemania': 54,
// France
'ligue 1': 53, 'ligue1': 53, 'french ligue 1': 53, 'france': 53, 'french': 53, 'francais': 53, 'francia': 53,
// Netherlands
'eredivisie': 57, 'dutch eredivisie': 57, 'netherlands': 57, 'dutch': 57, 'holland': 57, 'pays bas': 57, 'neerlandais': 57, 'nederland': 57,
// Portugal
'liga portugal': 61, 'primeira liga': 61, 'portuguese primeira liga': 61, 'portugal': 61, 'portuguese': 61, 'portugais': 61,
// Belgium
'first division a': 40, 'belgian first division a': 40, 'belgian pro league': 40, 'pro league': 40, 'belgium': 40, 'belgian': 40, 'belgique': 40, 'belge': 40, 'belgica': 40, 'belgien': 40,
// Scotland
'premiership': 64, 'scottish premiership': 64, 'scotland': 64, 'scottish': 64, 'ecosse': 64, 'ecossais': 64, 'escocia': 64,
// Turkey
'super lig': 71, 'turkish super lig': 71, 'turkey': 71, 'turkish': 71, 'turquie': 71, 'turc': 71, 'turkiye': 71,
// Poland
'ekstraklasa': 196, 'polish ekstraklasa': 196, 'poland': 196, 'polish': 196, 'pologne': 196, 'polonais': 196, 'polska': 196,
// Greece
'super league 1': 135, 'super league greece': 135, 'greece super league': 135, 'greek super league': 135, 'greece': 135, 'greek': 135, 'grece': 135, 'grec': 135, 'hellas': 135,
// Switzerland
'super league': 69, 'swiss super league': 69, 'switzerland': 69, 'swiss': 69, 'suisse': 69, 'schweiz': 69,
// Croatia
'hnl': 252, 'croatian hnl': 252, 'croatia': 252, 'croatian': 252, 'croatie': 252, 'croate': 252, 'hrvatska': 252,
// Denmark
'superligaen': 46, 'danish superliga': 46, 'denmark': 46, 'danish': 46, 'danemark': 46, 'danois': 46, 'danmark': 46,
// Norway
'eliteserien': 59, 'norwegian eliteserien': 59, 'norway': 59, 'norwegian': 59, 'norvege': 59, 'norvegien': 59, 'norge': 59,
// Sweden
'allsvenskan': 67, 'swedish allsvenskan': 67, 'sweden': 67, 'swedish': 67, 'suede': 67, 'suedois': 67, 'sverige': 67,
// Russia
'russian premier league': 63, 'russia': 63, 'russian': 63, 'russie': 63, 'russe': 63, 'rossiya': 63,
// Latvia
'virsliga': 226, 'latvian virsliga': 226, 'latvia': 226, 'latvian': 226, 'lettonie': 226, 'letton': 226, 'latvija': 226,
// USA
'major league soccer': 130, 'mls': 130, 'united states': 130, 'usa': 130, 'american': 130, 'etats unis': 130, 'americain': 130, 'estados unidos': 130,
// Argentina
'liga profesional': 112, 'argentine liga profesional': 112, 'argentina': 112, 'argentinian': 112, 'argentine': 112,
// Mexico
'liga mx': 230, 'mexico': 230, 'mexican': 230, 'mexique': 230, 'mexicain': 230,
// Brazil
'brazilian serie a': 268, 'brasileirao': 268, 'brazil': 268, 'brazilian': 268, 'bresil': 268, 'bresilien': 268, 'brasil': 268,
// Saudi Arabia
'saudi pro league': 536, 'saudi arabia': 536, 'saudi': 536, 'ksa': 536, 'arabie saoudite': 536, 'saoudien': 536,
// Morocco
'botola pro': 530, 'botola': 530, 'morocco': 530, 'moroccan': 530, 'maroc': 530, 'marocain': 530,
// Egypt
'egyptian premier league': 519, 'egypt': 519, 'egyptian': 519, 'egypte': 519, 'egyptien': 519,
// Tunisia
'tunisian ligue 1': 544, 'tunisia': 544, 'tunisian': 544, 'tunisie': 544, 'tunisien': 544,
// Algeria
'algerian ligue 1': 516, 'algeria': 516, 'algerian': 516, 'algerie': 516, 'algerien': 516,
// South Africa
'south african premiership': 537, 'betway premiership': 537, 'south africa': 537, 'south african': 537, 'afrique du sud': 537, 'sud africain': 537,
// Qatar
'qatar stars league': 535, 'stars league': 535, 'qatar': 535, 'qatari': 535,
// Japan
'j league': 223, 'jleague': 223, 'j1 league': 223, 'japan': 223, 'japanese': 223, 'japon': 223, 'japonais': 223,
// Libya
'libyan premier league': 5245, 'libya': 5245, 'libyan': 5245, 'libye': 5245, 'libyen': 5245
};
var LEAGUE_LABELS = { 40: 'Belgian Pro League', 46: 'Superligaen', 47: 'Premier League', 48: 'English Championship', 55: 'Serie A', 53: 'Ligue 1', 54: 'Bundesliga', 57: 'Eredivisie', 61: 'Liga Portugal', 63: 'Russian Premier League', 64: 'Scottish Premiership', 69: 'Swiss Super League', 71: 'Turkish Süper Lig', 87: 'LaLiga', 130: 'MLS', 112: 'Liga Profesional', 135: 'Greek Super League 1', 196: 'Ekstraklasa', 223: 'J.League', 226: 'Virsliga', 230: 'Liga MX', 252: 'HNL', 59: 'Eliteserien', 67: 'Allsvenskan', 268: 'Brasileirão Série A', 516: 'Algerian Ligue 1', 519: 'Egyptian Premier League', 530: 'Botola Pro', 535: 'Qatar Stars League', 536: 'Saudi Pro League', 537: 'Betway Premiership (South Africa)', 544: 'Tunisian Ligue 1', 5245: 'Libyan Premier League' };
var LEAGUE_GUARDS = {
'premier league': /\b(russian|russia|egyptian|egypt)\b/,
'serie a': /\b(brazil|brazilian|brasil)\b/,
'ligue 1': /\b(tunisian|tunisia|algerian|algeria)\b/,
'super league': /\b(greece|greek)\b/,
'premiership': /\b(south african|south africa)\b/
};

function crumb() { return '<div class="crumb"><a href="#/">Kestrel</a><span style="opacity:.5">/</span><span>AI Scout</span></div>'; }
  function median(a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[Math.floor(a.length / 2)] : 0; }
  function val(v) { return v == null ? '—' : v >= 1 ? '€' + v.toFixed(0) + 'm' : '€' + Math.round(v * 1000) + 'k'; }

  function toMillions(num, unit) {
var n = Number(String(num).replace(',', '.'));
if (!isFinite(n)) return null;
return n * (unit === 'k' ? 0.001 : 1);
}

var LEAGUE_GROUPS = [
{ keys: ['top five leagues', 'top 5 leagues', 'big five leagues', 'big 5 leagues', 'top five european leagues', 'top 5 european leagues', 'top five', 'top 5', 'big five', 'big 5'], ids: [47, 87, 55, 54, 53], label: 'Top five leagues' },
{ keys: ['top seven leagues', 'top 7 leagues', 'big seven leagues'], ids: [47, 87, 55, 54, 53, 57, 61], label: 'Top seven leagues' },
{ keys: ['nordic leagues', 'nordic', 'scandinavian leagues', 'scandinavia'], ids: [46, 59, 67, 226], label: 'Nordic leagues' },
{ keys: ['maghreb leagues', 'maghreb', 'north african leagues', 'north africa'], ids: [530, 516, 544, 5245], label: 'Maghreb leagues' },
{ keys: ['arab leagues', 'arabian leagues', 'arab world'], ids: [519, 536, 530, 516, 544, 535, 5245], label: 'Arab leagues' },
{ keys: ['gulf leagues', 'gulf', 'gcc leagues'], ids: [536, 535], label: 'Gulf leagues' },
{ keys: ['latin american leagues', 'latin america', 'south american leagues', 'south america'], ids: [268, 112, 230], label: 'Latin American leagues' },
{ keys: ['african leagues', 'africa'], ids: [530, 519, 516, 544, 5245, 537], label: 'African leagues' },
{ keys: ['asian leagues', 'asia'], ids: [223, 536, 535], label: 'Asian leagues' }
];

var POSITION_RULES = [
{ re: /\b(?:goalkeeper|goalie|keeper|gk|portiere|gardien)\b/, pos: 'GK', slots: ['GK'], label: 'Goalkeeper' },
{ re: /\b(?:left[- ]wing[- ]back|lwb)\b/, pos: 'DEF', slots: ['LWB', 'LB'], label: 'Left wing-back' },
{ re: /\b(?:right[- ]wing[- ]back|rwb)\b/, pos: 'DEF', slots: ['RWB', 'RB'], label: 'Right wing-back' },
{ re: /\b(?:left[- ]back|lb|arriere gauche|lateral gauche)\b/, pos: 'DEF', slots: ['LB', 'LWB'], label: 'Left-back' },
{ re: /\b(?:right[- ]back|rb|arriere droit|lateral droit)\b/, pos: 'DEF', slots: ['RB', 'RWB'], label: 'Right-back' },
{ re: /\b(?:centre[- ]back|center[- ]back|cb|central defender|defenseur central)\b/, pos: 'DEF', slots: ['CB'], label: 'Centre-back' },
{ re: /\b(?:defensive midfielder|holding midfielder|dm|cdm|pivot|sentinel|milieu defensif|sentinelle)\b/, pos: 'MID', slots: ['DM'], label: 'Defensive midfielder' },
{ re: /\b(?:attacking midfielder|am|cam|number 10|no 10|trequartista|meneur de jeu)\b/, pos: 'MID', slots: ['AM'], label: 'Attacking midfielder' },
{ re: /\b(?:central midfielder|centre midfielder|cm|mezzala|box[- ]to[- ]box)\b/, pos: 'MID', slots: ['CM'], label: 'Central midfielder' },
{ re: /\b(?:left winger|left wing|left forward|ailier gauche|aile gauche|lw)\b/, pos: 'FWD', slots: ['LW', 'LM'], label: 'Left winger' },
{ re: /\b(?:right winger|right wing|right forward|ailier droit|aile droite|rw)\b/, pos: 'FWD', slots: ['RW', 'RM'], label: 'Right winger' },
{ re: /\b(?:centre[- ]forward|center[- ]forward|centre forward|center forward|striker|st|cf|false nine|false 9|target man|poacher)\b/, pos: 'FWD', slots: ['ST', 'CF'], label: 'Striker' },
{ re: /\b(?:full[- ]back|fullback|wing[- ]back|defender|defenseur|lateral)\b/, pos: 'DEF', slots: [], label: 'Defender' },
{ re: /\b(?:winger|wide forward|attacker|forward|attaquant|ailier|buteur|avant centre)\b/, pos: 'FWD', slots: [], label: 'Forward' },
{ re: /\b(?:midfielder|midfield|playmaker|engine|milieu|meneur)\b/, pos: 'MID', slots: [], label: 'Midfielder' }
];

var ROLE_HINTS = [
{ keys: ['sweeper keeper', 'sweeper-keeper', 'ball-playing goalkeeper', 'gardien libero', 'gardien relanceur', 'gardien joueur', 'gardien balle au pied'], pos: 'GK', slots: ['GK'], arch: /sweeper|ball-playing/i, label: 'Sweeper keeper', traits: ['goalkeeping', 'passing'] },
{ keys: ['shot stopper', 'shot-stopper', 'pure shot stopper', 'reflex keeper'], pos: 'GK', slots: ['GK'], arch: /shot stopper/i, label: 'Shot stopper', traits: ['goalkeeping'] },
{ keys: ['ball-playing cb', 'ball playing cb', 'ball-playing centre-back', 'ball playing centre back', 'ball-playing defender', 'relanceur'], pos: 'DEF', slots: ['CB'], arch: /ball-playing cb/i, label: 'Ball-playing CB', traits: ['passing', 'press-resistance'] },
{ keys: ['aerial sentinel', 'dominant centre-back', 'dominant centre back', 'aerial defender'], pos: 'DEF', slots: ['CB'], arch: /aerial sentinel/i, label: 'Aerial sentinel', traits: ['aerial', 'duels'] },
{ keys: ['front-foot defender', 'front foot defender', 'aggressive defender', 'stopper'], pos: 'DEF', slots: ['CB'], arch: /front-foot|stopper/i, label: 'Front-foot defender', traits: ['defending', 'duels'] },
{ keys: ['inverted full-back', 'inverted fullback', 'inverted full back'], pos: 'DEF', slots: ['LB', 'RB', 'LWB', 'RWB'], arch: /full-back|fullback|wing-back/i, label: 'Inverted full-back', traits: ['passing', 'press-resistance'] },
{ keys: ['wing-back', 'wing back', 'attacking full-back', 'attacking fullback'], pos: 'DEF', slots: ['LB', 'RB', 'LWB', 'RWB'], arch: /wing-back|full-back|fullback/i, label: 'Wing-back', traits: ['dribbling', 'passing'] },
{ keys: ['deep-lying playmaker', 'deep lying playmaker', 'regista', 'quarterback', 'pivot', 'metronome', 'milieu relayeur', 'relayeur'], pos: 'MID', slots: ['DM', 'CM'], arch: /deep-lying playmaker|distributor/i, label: 'Deep-lying playmaker', traits: ['passing', 'press-resistance'] },
{ keys: ['box-to-box', 'box to box', 'box-to-box engine', 'all-action midfielder', 'all action midfielder'], pos: 'MID', slots: ['CM'], arch: /box-to-box engine/i, label: 'Box-to-box engine', traits: ['pressing', 'duels', 'passing'] },
{ keys: ['ball-winning midfielder', 'ball winning midfielder', 'destroyer', 'anchor', 'holding midfielder', 'screen'], pos: 'MID', slots: ['DM', 'CM'], arch: /ball-winning|midfielder/i, label: 'Ball-winning midfielder', traits: ['defending', 'duels', 'pressing'] },
{ keys: ['mezzala', 'half-space midfielder', 'half space midfielder'], pos: 'MID', slots: ['CM', 'AM'], arch: /mezzala/i, label: 'Mezzala', traits: ['passing', 'dribbling', 'chance-creation'] },
{ keys: ['attacking midfielder', 'number 10', 'no 10', 'trequartista', 'enganche', 'meneur de jeu'], pos: 'MID', slots: ['AM', 'CM'], arch: /playmaker|attacking midfielder|midfielder/i, label: 'Attacking midfielder', traits: ['chance-creation', 'passing'] },
{ keys: ['inside forward', 'inverted winger'], pos: 'FWD', slots: ['LW', 'RW', 'AM'], arch: /inside forward|winger/i, label: 'Inside forward', traits: ['dribbling', 'chance-creation'] },
{ keys: ['target forward', 'target man', 'target striker', 'physical striker'], pos: 'FWD', slots: ['ST', 'CF'], arch: /target forward/i, label: 'Target forward', traits: ['aerial', 'finishing'] },
{ keys: ['poacher', 'fox in the box', 'penalty box striker', 'pure finisher', 'renard des surfaces'], pos: 'FWD', slots: ['ST', 'CF'], arch: /poacher|finisher/i, label: 'Poacher', traits: ['finishing'] },
{ keys: ['false nine', 'false 9', 'dropping striker', 'faux neuf'], pos: 'FWD', slots: ['ST', 'CF'], arch: /false nine|complete forward/i, label: 'False nine', traits: ['chance-creation', 'passing'] },
{ keys: ['complete forward', 'all-round forward', 'all round forward'], pos: 'FWD', slots: ['ST', 'CF'], arch: /complete forward/i, label: 'Complete forward', traits: ['finishing', 'aerial', 'dribbling'] }
];

var TAG_HINTS = [
{ keys: ['elite finisher', 'elite finishing'], tag: 'Elite finisher' },
{ keys: ['aerial monster', 'monster in the air'], tag: 'Aerial monster' },
{ keys: ['elite dribbler', 'elite dribbling'], tag: 'Elite dribbler' },
{ keys: ['ball magnet'], tag: 'Ball magnet' },
{ keys: ['chance machine', 'chance creation machine'], tag: 'Chance machine' },
{ keys: ['press resistant', 'press resistance'], tag: 'Press resistant' }
];
var TAG_TO_TRAIT = { 'press resistant': 'press-resistance' };

function hasTerm(text, term) {
var q = normText(term);
if (!q) return false;
var pad = ' ' + text + ' ';
if (pad.indexOf(' ' + q + ' ') > -1) return true;
return q.slice(-1) !== 's' && pad.indexOf(' ' + q + 's ') > -1;
}
function isNegated(text, phrase) {
var at = text.indexOf(' ' + phrase + ' ');
if (at < 0) return false;
var pre = text.slice(Math.max(0, at - 22), at);
if (typeof NEG_BOUNDARIES !== 'undefined') {
var padded = ' ' + pre + ' ';
var cut = 0;
NEG_BOUNDARIES.forEach(function (b) {
var q = normText(b);
if (!q) return;
var bi = padded.lastIndexOf(' ' + q + ' ');
if (bi > -1) cut = Math.max(cut, bi + q.length + 1);
});
if (cut) pre = padded.slice(cut);
}
pre = pre.replace(/\bno nonsense\b/g, ' ');
return /\b(?:not|no|without|excluding|except|excl|sans|hors|pas|ni|non)\b/.test(pre);
}
function ordinal(n) {
var v = n % 100, s = ['th', 'st', 'nd', 'rd'];
return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
function moneyLabel(v) { return '€' + (v % 1 ? v.toFixed(1) : v) + 'm'; }
function valueLabel(v) { return v === 0 ? 'Free' : val(v); }

function detectAge(t) {
var a = { min: null, max: null, label: null };
var m;
if ((m = t.match(/\b(?:between|from)\s+(\d{2})\s*(?:and|to|-)\s*(\d{2})(?:\s*(?:years?|yrs?|ans?))?\b/))) { a.min = Number(m[1]); a.max = Number(m[2]); }
else if ((m = t.match(/\bu\s?-?(\d{2})\b/))) a.max = Number(m[1]);
else if ((m = t.match(/\b(?:under|younger than|below|max(?:imum)?(?: age)?|aged?|at most|no older than|moins de)\s+(?:the age of\s+)?(\d{2})(?!\d)(?!\s*(?:m|million|millions|k|eur|euros|cm|centimet(?:er|re)s?)\b)/))) a.max = Number(m[1]);
else if ((m = t.match(/\b(\d{2})\s*(?:or younger|and under|or under|or less|or below|ans?\s*(?:ou moins|max(?:imum)?))\b/))) a.max = Number(m[1]);
else if ((m = t.match(/\b(\d{2})\s*[- ]?(?:year|yr)s?[- ]?old\b/))) a.max = Number(m[1]);
else if ((m = t.match(/\b(?:over|older than|at least|minimum age|plus de)\s+(\d{2})(?!\d)(?!\s*(?:m|million|millions|k|eur|euros|cm|centimet(?:er|re)s?)\b)(?:\s*ans?)?\b/))) a.min = Number(m[1]);
else if ((m = t.match(/\b(\d{2})\s*plus\b/))) a.min = Number(m[1]);
else if ((m = t.match(/\b(\d{2})\s*(?:years?|yrs?|ans?)?\s*(?:\+|or older|and over|et plus|ou plus)\b/))) a.min = Number(m[1]);
else if (/\b(?:prime|peak age|in their prime)\b/.test(t)) { a.min = 24; a.max = 29; }
else if (/\b(?:veteran|experienced|old head)\b/.test(t)) a.min = 28;
else if (/\b(?:young|prospect|wonderkid|teenager)\b/.test(t)) a.max = /teenager/.test(t) ? 19 : 23;
if (a.min != null && a.max != null && a.min > a.max) { var tmp = a.min; a.min = a.max; a.max = tmp; }
if (a.min != null && a.max != null) a.label = a.min + '–' + a.max + ' years';
else if (a.max != null) a.label = 'U' + a.max;
else if (a.min != null) a.label = a.min + '+ years';
return a;
}
function detectMoney(t) {
var o = { min: null, max: null, label: null, free: false };
var m;
if (/\b(?:free transfer|free agent|bosman|no fee|on a free)\b/.test(t)) { o.max = 0; o.free = true; o.label = 'Free transfer'; return o; }
if ((m = t.match(/\b(?:between|from)\s*(?:€|eur(?:os)?)\s*(\d+(?:[.,]\d+)?)\s*(m|million|millions|k)?\s*(?:and|to|-)\s*(?:€|eur(?:os)?)?\s*(\d+(?:[.,]\d+)?)\s*(m|million|millions|k)?/))) { o.min = toMillions(m[1], m[2] || 'm'); o.max = toMillions(m[3], m[4] || m[2] || 'm'); }
else if ((m = t.match(/\b(?:between|from)\s*(\d+(?:[.,]\d+)?)\s*(m|million|millions|k)\s*(?:€|eur(?:os)?)?\s*(?:and|to|-)\s*(\d+(?:[.,]\d+)?)\s*(m|million|millions|k)/))) { o.min = toMillions(m[1], m[2]); o.max = toMillions(m[3], m[4]); }
else if ((m = t.match(/\b(?:over|above|at least|minimum|plus de)\s*(?:€|eur(?:os)?)\s*(\d+(?:[.,]\d+)?)\s*(m|million|millions|k)?/))) o.min = toMillions(m[1], m[2] || 'm');
else if ((m = t.match(/\b(?:over|above|at least|minimum|plus de)\s*(\d+(?:[.,]\d+)?)\s*(m|million|millions|k)\s*(?:€|eur(?:os)?)?\b/))) o.min = toMillions(m[1], m[2]);
else if ((m = t.match(/\b(?:under|below|max(?:imum)?|up to|no more than|less than|moins de|sous)\s*(?:€|eur(?:os)?)\s*(\d+(?:[.,]\d+)?)\s*(m|million|millions|k)?\b/))) o.max = toMillions(m[1], m[2] || 'm');
else if ((m = t.match(/\b(?:under|below|max(?:imum)?|up to|no more than|less than|moins de|sous)\s*(\d+(?:[.,]\d+)?)\s*(m|million|millions|k)\s*(?:€|eur(?:os)?)?\b/))) o.max = toMillions(m[1], m[2]);
else if ((m = t.match(/(?:€|eur(?:os)?)\s*(\d+(?:[.,]\d+)?)\s*(m|million|millions|k)?/))) o.max = toMillions(m[1], m[2] || 'm');
else if ((m = t.match(/\b(\d+(?:[.,]\d+)?)\s*(m|million|millions|k)\s*(?:€|eur(?:os)?)?\b/))) o.max = toMillions(m[1], m[2]);
else if ((m = t.match(/\b(?:budget|fee|value|worth|price|cout|valuation)\s*(?:of|de|:)?\s*(?:€|eur(?:os)?)?\s*(\d+(?:[.,]\d+)?)\s*(m|million|millions|k)?/))) o.max = toMillions(m[1], m[2] || 'm');
if (o.min != null && o.max != null && o.min > o.max) { var tmp = o.min; o.min = o.max; o.max = tmp; }
if (o.free) return o;
if (o.min != null && o.max != null) o.label = moneyLabel(o.min) + '–' + moneyLabel(o.max);
else if (o.max != null) o.label = '≤ ' + moneyLabel(o.max);
else if (o.min != null) o.label = '≥ ' + moneyLabel(o.min);
return o;
}
var NEG_BOUNDARIES = [];
ROLE_HINTS.forEach(function (r) { r.keys.forEach(function (k) { NEG_BOUNDARIES.push(k); }); });
TRAITS.forEach(function (tr) { tr.keys.forEach(function (k) { NEG_BOUNDARIES.push(k); }); });
POSITION_RULES.forEach(function (r) { NEG_BOUNDARIES.push(r.label); });
['left footed', 'left foot', 'right footed', 'right foot', 'either foot', 'both feet'].forEach(function (x) { NEG_BOUNDARIES.push(x); });
function heightCm(num, unit) {
var n = Number(String(num).replace(',', '.'));
if (!isFinite(n)) return null;
if (unit === 'm') return Math.round(n < 3 ? n * 100 : n);
return Math.round(n);
}
function plausibleHeight(cm) { return cm != null && cm >= 130 && cm <= 230; }
function detectHeight(t) {
var o = { min: null, max: null, label: null, phrase: null };
var m, cm;
if ((m = t.match(/\b(?:at least|over|above|min(?:imum)?|taller than)\s+(\d+(?:[.,]\d+)?)\s*(cm|m)\b(?!\s*€)(?!\s*(?:eur(?:os)?|million|millions|k)\b)/))) {
cm = heightCm(m[1], m[2]);
if (plausibleHeight(cm)) { o.min = cm; o.phrase = m[0]; o.label = '≥ ' + cm + 'cm'; return o; }
}
if ((m = t.match(/\b(?:under|below|max(?:imum)?|up to|shorter than|less than)\s+(\d+(?:[.,]\d+)?)\s*(cm|m)\b(?!\s*€)(?!\s*(?:eur(?:os)?|million|millions|k)\b)/))) {
cm = heightCm(m[1], m[2]);
if (plausibleHeight(cm)) { o.max = cm; o.phrase = m[0]; o.label = '≤ ' + cm + 'cm'; return o; }
}
if ((m = t.match(/\b(\d)m(\d{2})\b/))) {
cm = Number(m[1]) * 100 + Number(m[2]);
if (plausibleHeight(cm)) { o.min = cm; o.phrase = m[0]; o.label = '≥ ' + cm + 'cm (' + m[1] + 'm' + m[2] + ')'; return o; }
}
if ((m = t.match(/\b(\d{3})\s*cm\b/))) {
cm = Number(m[1]);
if (plausibleHeight(cm)) { o.min = cm; o.phrase = m[0]; o.label = '≥ ' + cm + 'cm'; return o; }
}
if ((m = t.match(/\b(\d)ft\s*(\d)?\b/))) {
cm = Math.round(Number(m[1]) * 30.48 + Number(m[2] || 0) * 2.54);
if (plausibleHeight(cm)) { o.min = cm; o.phrase = m[0]; o.label = '≥ ' + cm + 'cm (' + m[1] + 'ft' + (m[2] || '') + ')'; return o; }
}
if (/\btall\b/.test(t)) { o.min = 185; o.phrase = 'tall'; o.label = '≥ 185cm (tall)'; }
return o;
}
function parseBrief(text) {
var rawText = String(text || '').replace(/[–—]/g, '-');
var normalized = normText(rawText);
var t = ' ' + normalized + ' ';
var f = { text: text, ageMin: null, ageMax: null, pos: null, slots: [], foot: null, budget: null, budgetMin: null, budgetMax: null, heightMin: null, heightMax: null, free: false, leagues: [], excludeLeagues: [], traits: [], tags: [], roleSpec: null, minMin: 180, valueGap: false, raw: [] };
var m;
var work = ' ' + normalized + ' ';
function addTrait(id) {
TRAITS.forEach(function (tr) { if (tr.id === id && f.traits.indexOf(tr) === -1) f.traits.push(tr); });
}
// Age windows: U21, ranges, minimums, French forms and broad age language.
var height = detectHeight(t);
if (height.label) { f.heightMin = height.min; f.heightMax = height.max; f.raw.push(height.label); }
var age = detectAge(t);
if (age.label) { f.ageMin = age.min; f.ageMax = age.max; f.raw.push(age.label); }
// Fees: ranges, ceilings, floors, currency forms and free transfers. Amounts without
// a currency or unit are deliberately ignored here so 'under 23' stays an age.
var moneyText = height.phrase ? t.split(' ' + height.phrase + ' ').join(' ') : t;
var money = detectMoney(moneyText);
if (money.label) {
f.budgetMin = money.min; f.budgetMax = money.max; f.budget = money.max; f.free = !!money.free;
f.raw.push(money.label);
}
// Role archetype: the most specific phrase wins and is removed before generic positions.
var roleBest = null;
ROLE_HINTS.forEach(function (role) {
role.keys.forEach(function (k) {
var p = normText(k);
if (!p || work.indexOf(' ' + p + ' ') === -1) return;
var negated = isNegated(work, p);
if (!roleBest || p.length > roleBest.len) roleBest = { role: role, phrase: p, len: p.length, neg: negated };
});
});
if (roleBest) {
if (roleBest.neg) f.raw.push('Not ' + roleBest.role.label);
else {
f.roleSpec = roleBest.role;
if (!f.pos) f.pos = roleBest.role.pos;
if (!f.slots.length) f.slots = roleBest.role.slots.slice();
f.raw.push(roleBest.role.label);
(roleBest.role.traits || []).forEach(addTrait);
}
work = work.split(' ' + roleBest.phrase + ' ').join(' ');
}
// Position and slot: specific roles keep their slot, generic group words only set the line.
for (var pi = 0; pi < POSITION_RULES.length; pi++) {
var pr = POSITION_RULES[pi];
var pm = t.match(pr.re);
if (!pm || isNegated(t, pm[0])) continue;
if (!f.pos) f.pos = pr.pos;
if (!f.slots.length) f.slots = pr.slots.slice();
if (!f.roleSpec) f.raw.push(pr.label);
break;
}
// Foot: left, right or explicitly either foot.
if (/\b(?:either foot|both feet|two[- ]footed|ambidextrous)\b/.test(t)) { f.raw.push('Either foot'); }
else if (/\b(?:left[- ]?footed|left foot|lefty|pied gauche|gaucher)\b/.test(t) && !isNegated(t, 'left footed') && !isNegated(t, 'pied gauche')) { f.foot = 'Left'; f.raw.push('Left-footed'); }
else if (/\b(?:right[- ]?footed|right foot|righty|pied droit|droitier)\b/.test(t) && !isNegated(t, 'right footed') && !isNegated(t, 'pied droit')) { f.foot = 'Right'; f.raw.push('Right-footed'); }
// Competition groups and leagues. Longest phrases are consumed first, so a group such as
// 'top five leagues' cannot leak into 'Ligue 1', and 'Brazilian Serie A' cannot become Italy.
var leagueCandidates = [];
Object.keys(LEAGUE_HINTS).forEach(function (k) {
var id = LEAGUE_HINTS[k];
var lg = KD.league(id);
leagueCandidates.push({ phrase: normText(k), ids: [id], label: LEAGUE_LABELS[id] || (lg ? lg.short : String(id)), group: false });
});
LEAGUE_GROUPS.forEach(function (g) {
g.keys.forEach(function (k) { leagueCandidates.push({ phrase: normText(k), ids: g.ids.slice(), label: g.label, group: true }); });
});
leagueCandidates.sort(function (a, b) { return b.phrase.length - a.phrase.length; });
leagueCandidates.forEach(function (c) {
if (!c.phrase || work.indexOf(' ' + c.phrase + ' ') === -1) return;
if (!c.group && LEAGUE_GUARDS[c.phrase] && LEAGUE_GUARDS[c.phrase].test(normalized)) return;
var neg = isNegated(work, c.phrase);
c.ids.forEach(function (id) {
if (neg) { if (f.excludeLeagues.indexOf(id) === -1) f.excludeLeagues.push(id); }
else if (f.leagues.indexOf(id) === -1) f.leagues.push(id);
});
if (neg) f.raw.push('Not ' + c.label);
else if (c.group) f.raw.push(c.label);
else f.raw.push(c.label);
work = work.split(' ' + c.phrase + ' ').join(' ');
});
// Curated tags add hard intent where the vocabulary is unambiguous.
TAG_HINTS.forEach(function (tg) {
if (tg.keys.some(function (k) { return hasTerm(normalized, k) && !isNegated(normalized, k); }) && f.tags.indexOf(tg.tag) === -1) {
f.tags.push(tg.tag); f.raw.push('Tag: ' + tg.tag);
}
});
// Trait percentiles, with word-aware matching so 'goalkeeper' cannot become Finishing.
TRAITS.forEach(function (tr) {
if (tr.skip && (typeof tr.skip === 'function' ? tr.skip(t) : tr.skip.test(t))) return;
if (tr.keys.some(function (k) { return hasTerm(normalized, k) && !isNegated(normalized, k); }) && f.traits.indexOf(tr) === -1) f.traits.push(tr);
});
// Market language. Bare 'value' is too generic; only explicit inefficiency words count.
if (/\b(?:value gap|surplus|undervalued|undervalue|bargain|market inefficiency|moneyball|value for money|low fee|cheap)\b/.test(t)) {
f.valueGap = true; f.raw.push('Value gap');
}
// Sample reliability: 'played 900 minutes' / '900+ minutes' / 'minimum 900 minutes'.
if ((m = t.match(/\b(?:at least|minimum|min|over|more than|played)\s+(\d{3,4})\s*(?:minutes|mins|min)\b/))) f.minMin = Number(m[1]);
else if ((m = t.match(/\b(\d{3,4})\s*(?:plus|or more)\s*(?:minutes|mins|min)\b/))) f.minMin = Number(m[1]);
if (f.minMin !== 180) f.raw.push(f.minMin + '+ mins');
f.raw = f.raw.filter(function (x, i, a) { return x != null && a.indexOf(x) === i; });
return f;
}
var CENT = null, CENT_G = null;
  function centroids() {
    if (CENT) return CENT;
    CENT = {}; CENT_G = {};
    KD.players.forEach(function (p) {
      if (p.min < 300) return;
      var c = CENT[p.arch] || (CENT[p.arch] = { n: 0, v: {} });
      c.n++;
      (CENT_G[p.arch] || (CENT_G[p.arch] = {}))[p.g] = 1;
      Object.keys(p.pct || {}).forEach(function (k) { c.v[k] = (c.v[k] || 0) + p.pct[k]; });
    });
    Object.keys(CENT).forEach(function (k) { Object.keys(CENT[k].v).forEach(function (q) { CENT[k].v[q] /= CENT[k].n; }); });
    return CENT;
  }
  function cosine(a, b) {
    var d = 0, na = 0, nb = 0;
    Object.keys(a).forEach(function (k) { var x = a[k] || 0, y = b[k] || 0; d += x * y; na += x * x; });
    Object.keys(b).forEach(function (k) { nb += (b[k] || 0) * (b[k] || 0); });
    return d / (Math.sqrt(na) * Math.sqrt(nb) || 1);
  }
  function typeOf(p) {
    var c = centroids(), best = null;
    Object.keys(c).forEach(function (k) {
      if (CENT_G && CENT_G[k] && !CENT_G[k][p.g]) return;
      var s = cosine(p.pct || {}, c[k].v);
      if (!best || s > best.s) best = { arch: k, s: s };
    });
    return best || { arch: p.arch, s: .6 };
  }
  function traitAvg(p, trs) {
    var vals = [];
    trs.forEach(function (tr) { tr.pct.forEach(function (k) { vals.push(p.pct[k] || 0); }); });
    return vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : 50;
  }
  function passesHard(p, f, opts) {
opts = opts || {};
if (f.roleSpec && !opts.softRole && f.roleSpec.arch && !f.roleSpec.arch.test(p.arch || '')) return false;
if (p.min < f.minMin) return false;
if (f.pos && p.g !== f.pos) return false;
if (f.slots && f.slots.length) {
var slot = String(p.slot || p.pos || '').toUpperCase();
if (f.slots.indexOf(slot) === -1) return false;
}
if (f.foot && p.foot !== f.foot) return false;
if (f.ageMin != null && p.age < f.ageMin) return false;
if (f.ageMax != null && p.age > f.ageMax + (opts.age || 0)) return false;
if (f.heightMin != null && (p.h == null || p.h < f.heightMin)) return false;
if (f.heightMax != null && (p.h == null || p.h > f.heightMax)) return false;
if (f.free && p.val !== 0) return false;
if (f.budgetMax != null && p.val != null && p.val > f.budgetMax * (opts.budget || 1)) return false;
if (f.budgetMin != null && (p.val == null || p.val < f.budgetMin)) return false;
if (f.leagues.length && f.leagues.indexOf(p.l) === -1) return false;
if (f.excludeLeagues.length && f.excludeLeagues.indexOf(p.l) > -1) return false;
if (f.tags.length) {
var tags = (p.tags || []).map(function (x) { return normText(x); });
if (!f.tags.every(function (x) { return tags.indexOf(normText(x)) > -1; })) return false;
}
return true;
}
function fit(p, f) {
var tr = f.traits.length ? traitAvg(p, f.traits) : 62;
var valueScore = p.surplus == null ? 48 : Math.max(0, Math.min(100, 52 + p.surplus * 2.6));
if (f.valueGap && p.surplus != null && p.surplus > 0) valueScore = Math.min(100, valueScore + 6);
var ageScore = 100;
if (f.ageMin != null && p.age < f.ageMin) ageScore = Math.max(0, 100 - (f.ageMin - p.age) * 28);
else if (f.ageMax != null && p.age > f.ageMax) ageScore = Math.max(0, 100 - (p.age - f.ageMax) * 28);
var lgScore = f.leagues.length ? (f.leagues.indexOf(p.l) > -1 ? 100 : 0) : 64;
var roleScore = 60;
if (f.roleSpec) {
var archHit = f.roleSpec.arch && f.roleSpec.arch.test(p.arch || '');
roleScore = archHit ? 100 : (p.g === f.roleSpec.pos ? 72 : 40);
}
var minScore = p.min >= 900 ? 100 : p.min >= 600 ? 92 : p.min >= 450 ? 84 : p.min >= 300 ? 74 : p.min >= 180 ? 64 : 45;
var total = p.ks * 0.36 + p.pot * 0.14 + tr * 0.17 + valueScore * 0.1 + ageScore * 0.06 + lgScore * 0.04 + roleScore * 0.08 + minScore * 0.05;
return Math.round(Math.max(0, Math.min(99, total)));
}
function why(p, f) {
var out = [];
var NAMES = { go: 'goals', xg: 'xG', as: 'assists', xa: 'xA', pa: 'progressive passing', pp: 'press resistance', dr: 'dribbling', du: 'duel volume', ae: 'aerial wins', tk: 'tackles', it: 'interceptions', rc: 'recoveries', pr: 'pressing', da: 'ball-dominance' };
var best = null;
f.traits.forEach(function (tr) {
var v = traitAvg(p, [tr]);
if (!best || v > best.v) best = { tr: tr, v: v };
});
if (f.free) out.push('Free transfer');
if (best && best.v > 0) out.push((NAMES[best.tr.pct[0]] || best.tr.label) + ' — ' + ordinal(Math.round(best.v)) + ' percentile');
if (f.tags.length) {
var owned = (p.tags || []).map(function (x) { return normText(x); });
var hitTag = f.tags.filter(function (x) { return owned.indexOf(normText(x)) > -1; })[0];
var sameTrait = hitTag && f.traits.some(function (tr) { return tr.id === TAG_TO_TRAIT[normText(hitTag)] || normText(tr.label) === normText(hitTag); });
if (hitTag && !sameTrait) out.push(hitTag + ' tag');
}
var roleHit = f.roleSpec && f.roleSpec.arch && f.roleSpec.arch.test(p.arch || '');
if (roleHit) out.push(f.roleSpec.label + ' archetype fit');
if (f.heightMin != null) out.push('≥ ' + f.heightMin + 'cm');
else if (f.heightMax != null) out.push('≤ ' + f.heightMax + 'cm');
if (p.surplus > 3) out.push(val(p.surplus) + ' below modelled value');
else if (f.valueGap && p.surplus != null && p.surplus > 0) out.push(val(p.surplus) + ' surplus');
if (f.ageMin != null && f.ageMax != null) out.push('Age fit: ' + f.ageMin + '–' + f.ageMax);
else if (f.ageMax != null && p.age > f.ageMax) out.push('Age +' + (p.age - f.ageMax) + 'y (relaxed)');
else if (f.ageMax != null) out.push('U' + f.ageMax + ' fit');
else if (f.ageMin != null) out.push(f.ageMin + '+ fit');
if (f.leagues.length) {
var lg = KD.league(p.l);
out.push(LEAGUE_LABELS[p.l] || (lg ? lg.short : 'League fit'));
}
if (!out.length) out.push(p.arch + ' profile');
return out.filter(function (x, i, a) { return x && a.indexOf(x) === i; }).slice(0, 3);
}
function run() {
var f = parseBrief(state.brief);
state.filters = f;
var pool = KD.players.filter(function (p) { return passesHard(p, f); });
var relaxed = false, relaxNote = '';
if (pool.length < 1) {
var opts = { softRole: true };
if (f.ageMax != null) opts.age = 3;
if (f.budgetMax != null && f.budgetMax > 0) opts.budget = 1.25;
pool = KD.players.filter(function (p) { return passesHard(p, f, opts); });
if (pool.length) {
relaxed = true;
var notes = [];
if (f.roleSpec) notes.push('role widened');
if (opts.age) notes.push('age band widened by three years');
if (opts.budget) notes.push('budget stretched by 25%');
relaxNote = 'No exact matches. ' + notes.join(' and ') + ' to keep the shortlist useful.';
}
}
var scored = pool.map(function (p) { return { p: p, fit: fit(p, f), why: why(p, f) }; })
.sort(function (a, b) { return b.fit - a.fit || b.p.ks - a.p.ks; });
state.results = scored.slice(0, 12);
state.relaxed = relaxed;
state.relaxNote = relaxNote;
state.ran = true;
paint();
var grid = U.$('#aiResults');
if (grid && global.innerWidth > 760 && grid.getBoundingClientRect().top > global.innerHeight * 0.82) {
setTimeout(function () { grid.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 90);
}
}
function card(r, i) {
    var p = r.p, t = KD.team(p.t), type = typeOf(p);
    var saved = UI.isSaved(p.id);
    return '<article class="ai-card" data-reveal style="--i:' + (i % 4) + '">' +
      '<div class="ai-card-top"><img src="' + KD.photo(p) + '" alt="" loading="lazy"><div class="ai-card-id"><span class="ai-rank">#' + (i + 1) + '</span><h3><a href="#/player/' + p.id + '">' + U.esc(p.n) + '</a></h3><p>' + U.esc(t ? t.name : '') + ' · ' + p.age + ' · ' + U.esc(p.pos) + '</p></div>' +
      '<div class="ai-fit"><b>' + r.fit + '</b><span>fit</span></div></div>' +
      '<div class="ai-type"><span>' + U.esc(type.arch) + '</span><em>' + Math.round(Math.max(55, Math.min(96, type.s * 100))) + '% profile match</em></div>' +
      '<div class="ai-why">' + r.why.map(function (w) { return '<span>' + U.icon('spark', 11) + U.esc(w) + '</span>'; }).join('') + '</div>' +
      '<div class="ai-metrics"><div><b>' + p.ks + '</b><span>Score</span></div><div><b>' + p.pot + '</b><span>Pot.</span></div><div><b>' + valueLabel(p.val) + '</b><span>Value</span></div><div><b class="' + (p.surplus > 0 ? 'up' : '') + '">' + (p.surplus > 0 ? '+' : '') + val(p.surplus) + '</b><span>Surplus</span></div></div>' +
      '<div class="ai-actions"><a class="btn btn-sm" href="#/player/' + p.id + '">Open profile ' + U.icon('arrow', 12) + '</a><button class="mini-btn ' + (saved ? 'on' : '') + '" data-ai-save="' + p.id + '" title="Shortlist">' + U.icon('star', 13) + '</button><button class="mini-btn" data-ai-cmp="' + p.id + '" title="Compare">' + U.icon('layers', 13) + '</button></div></article>';
  }

  function memo() {

var f = state.filters || parseBrief(state.brief || '');    var top = state.results.slice(0, 3);
    if (!top.length) return 'No shortlist to summarise.';
    var lines = ['KESTREL SCOUTING MEMO', 'Generated ' + new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), '', 'BRIEF', state.brief.trim(), '', 'PRIORITIES'];
    top.forEach(function (r, i) {
      var p = r.p, t = KD.team(p.t);
      lines.push((i + 1) + '. ' + p.n + ' — ' + p.age + ', ' + (t ? t.name : '') + ' (' + (KD.league(p.l) || {}).short + ')');
      lines.push('   Type: ' + p.arch + ' · Fit ' + r.fit + '/100 · Score ' + p.ks + ' · Value ' + valueLabel(p.val));
      lines.push('   Read: ' + r.why.join('; ') + '.');
    });
    lines.push('', 'INTERPRETATION', f.raw.length ? f.raw.join(' · ') : 'Open brief', '', 'METHOD', 'Deterministic weighted model: Kestrel Score 36%, potential 14%, trait percentiles 17%, market value 10%, role/archetype 8%, age 6%, sample reliability 5%, competition 4%. No external LLM. Verify before committing.');
    return lines.join('\n');
  }

  function paint() {
    var parsed = U.$('#aiParsed'), res = U.$('#aiResults'), mem = U.$('#aiMemo'), note = U.$('#aiNote'), open = U.$('#aiOpenAll');
    var f = state.filters || parseBrief(state.brief);
    if (parsed) parsed.innerHTML = state.ran ? '<span class="ai-lab">Interpreted</span>' + f.raw.map(function (x) { return '<span class="filter-pill">' + U.esc(x) + '</span>'; }).join('') + '<span class="ai-sample">' + U.num(state.results.length) + ' shortlisted</span>' : '<span class="ai-sample">Describe a profile, or pick a starting brief.</span>';
    if (note) note.textContent = state.relaxNote || (state.ran ? 'Ranked by composite fit. Every score decomposes into the signals shown on each card.' : '');
    if (!res) return;
    if (!state.ran) { res.innerHTML = '<div class="ai-empty"><div class="eyebrow">Ready</div><h3>One brief. A ranked shortlist.</h3><p>Write the player you need — role, age, foot, budget, competition, style. The model translates it into constraints and ranks the database by fit, not by reputation.</p></div>'; return; }
    res.innerHTML = state.results.length ? state.results.map(card).join('') : '<div class="empty">No players fit that brief. Try widening the budget or the age band.</div>';
    if (global.KM) global.KM.reveal(res);
    if (mem) mem.textContent = memo();
    if (open) open.href = '#/players?sort=ks' + (state.results.length ? '&ids=' + state.results.slice(0, 24).map(function (r) { return r.p.id; }).join(',') : '');
  }

  KV.ai = function (ctx) {
    var q = ctx.q;
    state.brief = q.get('q') || '';
    var html = '<div class="page-head ai-head"><div class="shell">' + crumb() +
      '<div class="ai-intro"><div><div class="eyebrow">AI-assisted scouting</div><h1>Describe the player.<br>Meet the shortlist.</h1></div><p class="lab-lede">A local, explainable inference layer over 15,000+ profiles. Tell it the role, the budget, the style — it translates the brief into constraints, ranks the market and shows its reasoning.</p></div>' +
      '<div class="ai-brief-card"><div class="ai-brief-head"><span class="eyebrow no-rule">Scouting brief</span><span class="badge">Deterministic · no black box</span></div>' +
      '<textarea id="aiBrief" rows="4" placeholder="e.g. Left-footed U21 winger with high xA, under €25m, Ligue 1 or Eredivisie">' + U.esc(state.brief) + '</textarea>' +
      '<div class="ai-examples">' + EX.map(function (x) { return '<button data-ex="' + U.esc(x) + '">' + U.esc(x) + '</button>'; }).join('') + '</div>' +
      '<div class="ai-brief-actions"><button class="btn btn-brand" id="aiRun">' + U.icon('spark', 15) + ' Build shortlist</button><button class="btn" id="aiLucky">Surprise me</button><span id="aiParsed" class="ai-parsed"></span></div></div>' +
      '<p class="ai-note" id="aiNote"></p></div></div>' +
      '<div class="shell ai-body"><div class="section-head"><div><div class="eyebrow">Ranked output</div><h2>Best fits, with reasons.</h2></div><a class="btn btn-sm" id="aiOpenAll" href="#/players?sort=ks">Open all in database ' + U.icon('arrowUpRight', 13) + '</a></div>' +
      '<div class="ai-grid" id="aiResults"></div>' +
      '<div class="ai-memo-wrap"><div class="ai-memo-head"><div><div class="eyebrow">Scout memo</div><h3>Ready to paste into the report.</h3></div><button class="btn btn-sm" id="aiCopy">' + U.icon('copy', 13) + ' Copy memo</button></div><pre id="aiMemo">Run a brief to generate a memo.</pre></div>' +
      '<div class="ai-method"><div><div class="eyebrow">How it reads</div><h3>Transparent by construction.</h3></div><p>The model scores <b>Kestrel Score</b> (36%), <b>potential</b> (14%), <b>trait percentiles</b> (17%), <b>market value</b> (10%), <b>role/archetype fit</b> (8%), <b>age fit</b> (6%), <b>sample reliability</b> (5%) and <b>competition fit</b> (4%). It reads country names as league context, honours exclusions, and turns role language into specific slots. Every weight is visible; nothing is generated by an external model.</p></div>' +
      '</div>';

    return {
      title: 'AI Scout', html: html,
      mount: function () {
        var ta = U.$('#aiBrief');
        function runFromInput() { state.brief = ta ? ta.value : ''; if (!state.brief.trim()) { U.toast('Write a brief first', 'partial'); return; } run(); }
        U.$('#aiRun').addEventListener('click', runFromInput);
        if (ta) ta.addEventListener('keydown', function (e) { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') runFromInput(); });
        U.$$('[data-ex]').forEach(function (b) { b.addEventListener('click', function () { if (ta) ta.value = b.getAttribute('data-ex'); state.brief = ta.value; run(); }); });
        U.$('#aiLucky').addEventListener('click', function () { EX[Math.floor(Math.random() * EX.length)] && (function (x) { if (ta) ta.value = x; state.brief = x; run(); })(EX[Math.floor(Math.random() * EX.length)]); });
        var copy = U.$('#aiCopy'); if (copy) copy.addEventListener('click', function () { var text = memo(); if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { U.toast('Memo copied'); }, function () { U.toast('Copy failed', 'error'); }); });
        var results = U.$('#aiResults');
        if (results) results.addEventListener('click', function (e) {
          var save = e.target.closest('[data-ai-save]');
          if (save) { UI.addTo(Number(save.getAttribute('data-ai-save'))); save.classList.toggle('on'); return; }
          var cmp = e.target.closest('[data-ai-cmp]');
          if (cmp) { UI.toggleCompare(Number(cmp.getAttribute('data-ai-cmp'))); cmp.classList.toggle('on'); }
        });
        paint();
        if (state.brief.trim()) run();
      }
    };
  };
})(window);
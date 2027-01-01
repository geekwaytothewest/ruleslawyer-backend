// Simulates a convention's traffic against the backend. See README.md here.
import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';

const { API, AUTH } = __ENV;

// Everything here but the attendance is a guess to adjust.
const CONVENTIONS = {
  mini: { attendees: 477, stations: 2 },
  prime: { attendees: 4000, stations: 8 },
};
const TEST = __ENV.TEST || 'capacity';
const KIND = __ENV.CONVENTION || 'prime';
if (!CONVENTIONS[KIND]) throw new Error('CONVENTION must be mini or prime');

const number = (name, fallback) => Number(__ENV[name] || fallback);
const ATTENDEES = number('ATTENDEES', CONVENTIONS[KIND].attendees);
const STATIONS = number('STATIONS', CONVENTIONS[KIND].stations);
// The share of attendees with the site open, and how many more open it within
// a minute of an announcement.
const OPEN_SHARE = number('OPEN_SHARE', 0.25);
const RUSH_SHARE = number('RUSH_SHARE', 0.5);
const MINUTES = number('MINUTES', 5);
const STEPS = (__ENV.STEPS || '5,10,15,20,30,40,60,80,120,160')
  .split(',')
  .map(Number);
const STEP_SECONDS = number('STEP_SECONDS', 30);
// A task that just started is several times slower until its code has run a bit.
const WARM_UP_SECONDS = number('WARM_UP_SECONDS', 30);

const PHONES = Math.round(ATTENDEES * OPEN_SHARE);
const LIBRARY_SHARE = 0.7; // The rest have Your Plays open.
const VISIT_MINUTES = 5; // How long a phone stays on the site.
const SLOW_MS = 1000;

// The backend allows a user 300 requests a minute on each route, so requests
// are spread over many accounts.
const ACCOUNTS = Math.min(CONVENTIONS[KIND].attendees, 400);

/** Requests a minute from this many open phones, by what they ask for. */
function phoneTraffic(phones) {
  const library = phones * LIBRARY_SHARE;
  const plays = phones - library;
  return {
    games: library + library / VISIT_MINUTES,
    search: library * 0.5,
    plays: plays + plays / VISIT_MINUTES,
    permissions: phones / VISIT_MINUTES,
    collection: library / VISIT_MINUTES,
  };
}

// A desk refreshes its recent list every 3 seconds and its longest every 30.
const TRAFFIC = {
  ...phoneTraffic(PHONES),
  recent: STATIONS * 20,
  longest: STATIONS * 2,
};

const total = (traffic) => Object.values(traffic).reduce((a, b) => a + b, 0);

function pick(traffic) {
  let left = Math.random() * total(traffic);
  for (const [name, rate] of Object.entries(traffic)) {
    left -= rate;
    if (left < 0) return name;
  }
  return 'games';
}

const scenarios = {};
const phases = []; // The rows of the summary.

/** Starts `perMinute` iterations whether or not earlier ones have finished. */
function phase(name, label, run, perMinute, startAt, seconds) {
  phases.push({ name, label });
  addScenario(name, run, perMinute, WARM_UP_SECONDS + startAt, seconds);
}

function addScenario(name, run, perMinute, startAt, seconds) {
  scenarios[name] = {
    executor: 'constant-arrival-rate',
    exec: run,
    rate: Math.max(1, Math.round(perMinute)),
    timeUnit: '1m',
    startTime: `${startAt}s`,
    duration: `${seconds}s`,
    preAllocatedVUs: 50,
    maxVUs: 500,
    gracefulStop: '10s',
    tags: { phase: name, warm: name === 'warm_up' ? 'yes' : 'no' },
  };
}

// Not a phase, so it isn't judged or reported.
if (WARM_UP_SECONDS > 0) {
  addScenario('warm_up', 'mixed', 5 * 60, 0, WARM_UP_SECONDS);
}

if (TEST === 'capacity') {
  // Raises the request rate until the backend can't keep up.
  STEPS.forEach((rate, i) =>
    phase(
      `step_${rate}`,
      `${rate}/s`,
      'mixed',
      rate * 60,
      i * STEP_SECONDS,
      STEP_SECONDS,
    ),
  );
} else if (TEST === 'steady' || TEST === 'rush') {
  const seconds = MINUTES * 60;
  const usual = `${PHONES} phones, ${STATIONS} desks`;
  phase('usual', usual, 'mixed', total(TRAFFIC), 0, seconds);
  phase('desk', 'checkouts and check-ins', 'desk', STATIONS, 0, seconds);
  if (TEST === 'rush') {
    const more = Math.round(ATTENDEES * RUSH_SHARE);
    phase('rush', `${more} more phones open it`, 'visit', more, 60, 60);
    phase(
      'after_rush',
      `${more} more phones stay`,
      'stay',
      total(phoneTraffic(more)),
      120,
      Math.max(60, seconds - 120),
    );
  }
} else {
  throw new Error('TEST must be capacity, steady or rush');
}

// k6 only reports a phase or kind of request on its own if it has a threshold.
const thresholds = {};
const stop =
  TEST === 'capacity' ? { abortOnFail: true, delayAbortEval: '10s' } : {};
for (const { name } of phases) {
  thresholds[`http_req_duration{phase:${name}}`] = [
    { threshold: `p(95)<${SLOW_MS}`, ...stop },
  ];
  thresholds[`http_req_failed{phase:${name}}`] = [
    { threshold: 'rate<0.01', ...stop },
  ];
  thresholds[`http_reqs{phase:${name}}`] = ['count>=0'];
}
const REQUESTS = [...Object.keys(TRAFFIC), 'checkOut', 'checkIn'];
for (const name of REQUESTS) {
  thresholds[`http_req_duration{name:${name},warm:no}`] = ['max>=0'];
}

export const options = {
  scenarios,
  thresholds,
  setupTimeout: '2m',
  summaryTrendStats: ['med', 'p(95)', 'max'],
  // Spreads connections over the backend's tasks when there are several.
  dns: { ttl: '0', select: 'roundRobin', policy: 'any' },
};

export function setup() {
  const tokens = (prefix, count) => {
    const signed = [];
    for (let first = 1; first <= count; first += 100) {
      const names = [];
      for (let n = first; n < first + 100 && n <= count; n++) {
        names.push(`name=${prefix}-${n}`);
      }
      signed.push(...http.get(`${AUTH}/tokens?${names.join('&')}`).json());
    }
    return signed;
  };
  const attendees = tokens(KIND, ACCOUNTS);
  const librarians = tokens(`${KIND}-librarian`, Math.min(STATIONS, 20));

  const get = (path) => {
    const res = http.get(API + path, params(librarians[0], 'setup'));
    if (res.status !== 200) {
      throw new Error(`${path}: HTTP ${res.status} ${res.body}`);
    }
    return res.json();
  };
  // Librarians are only on this year's convention.
  const convention = get('/con').find((c) => c.name.startsWith(KIND)).id;
  const [copy] = get(`/librarian/con/${convention}/copies?search=90001`);

  return { attendees, librarians, convention, library: copy.collection.id };
}

const random = (items) => items[Math.floor(Math.random() * items.length)];

const params = (token, name) => ({
  headers: { Authorization: `Bearer ${token}` },
  tags: { name },
  timeout: '30s',
});

const withJson = ({ headers, ...rest }) => ({
  headers: { ...headers, 'Content-Type': 'application/json' },
  ...rest,
});

const succeeded = (res) =>
  check(res, { succeeded: (r) => r.status >= 200 && r.status < 300 });

// Most people only look at the first page.
const page = () =>
  Math.random() < 0.7 ? 1 : 2 + Math.floor(Math.random() * 10);
const SEARCHES = ['cat', 'castles', 'dragons', 'burg', 'robots of', 'islands'];

function path(name, { library, convention }) {
  const games = `/collection/${library}/copiesByGames?limit=50`;
  return {
    games: `${games}&page=${page()}&filter=`,
    search: `${games}&page=1&filter=${encodeURIComponent(random(SEARCHES))}`,
    plays: '/user/me/checkOutsAndPlays',
    permissions: '/permissions/me',
    collection: `/collection/${library}`,
    recent: `/librarian/con/${convention}/checkOuts/recent`,
    longest: `/librarian/con/${convention}/checkOuts/longest`,
  }[name];
}

function request(name, data) {
  const isDesk = name === 'recent' || name === 'longest';
  const token = random(isDesk ? data.librarians : data.attendees);
  succeeded(http.get(API + path(name, data), params(token, name)));
}

/** One request, each kind as often as the whole convention makes it. */
export function mixed(data) {
  request(pick(TRAFFIC), data);
}

/** One request from a phone. */
export function stay(data) {
  request(pick(phoneTraffic(1)), data);
}

/** Someone opening the site. */
export function visit(data) {
  const token = random(data.attendees);
  const names =
    Math.random() < LIBRARY_SHARE
      ? ['permissions', 'collection', 'games']
      : ['permissions', 'plays'];
  http
    .batch(
      names.map((name) => [
        'GET',
        API + path(name, data),
        null,
        params(token, name),
      ]),
    )
    .forEach(succeeded);
}

/** A game going out, and back in seconds later so the next run can use it. */
export function desk(data) {
  // The seed keeps these copies and badges free. Taken in turn, so that no two
  // checkouts use the same one.
  const n = 1 + (exec.scenario.iterationInTest % 200);
  const token = data.librarians[n % data.librarians.length];
  const copy = `${API}/librarian/con/${data.convention}/copy/${90000 + n}`;
  const out = http.post(
    `${copy}/checkOut`,
    JSON.stringify({ badge: `B${n}` }),
    // Only here: the backend refuses a JSON request without a body.
    withJson(params(token, 'checkOut')),
  );
  if (succeeded(out)) {
    sleep(5);
    succeeded(http.post(`${copy}/checkIn`, null, params(token, 'checkIn')));
  }
}

export function handleSummary({ metrics }) {
  const row = (first, ...rest) =>
    String(first).padEnd(30) + rest.map((c) => String(c).padStart(11)).join('');
  const ms = (value) => `${Math.round(value)} ms`;
  const times = (v) => [ms(v.med), ms(v['p(95)']), ms(v.max)];
  const expected = (total(TRAFFIC) / 60).toFixed(1);

  const lines = [
    '',
    `${KIND}, ${TEST}. Expected normal load: ${PHONES} phones and ${STATIONS} desks, ${expected} requests/s.`,
    '',
    row('', 'requests', 'median', '95%', 'slowest', 'failed', ''),
  ];
  let best;
  for (const { name, label } of phases) {
    const count = metrics[`http_reqs{phase:${name}}`]?.values.count;
    if (!count) continue;
    const time = metrics[`http_req_duration{phase:${name}}`].values;
    const failed = metrics[`http_req_failed{phase:${name}}`].values.rate;
    const passed = time['p(95)'] < SLOW_MS && failed < 0.01;
    if (passed) best = label;
    const percent = `${(failed * 100).toFixed(1)}%`;
    lines.push(
      row(label, count, ...times(time), percent, passed ? 'ok' : 'FAILED'),
    );
  }

  lines.push('', row('by request', '', 'median', '95%', 'slowest'));
  for (const name of REQUESTS) {
    const time = metrics[`http_req_duration{name:${name},warm:no}`]?.values;
    if (time?.max) lines.push(row(name, '', ...times(time)));
  }

  const unsent = metrics.dropped_iterations?.values.count;
  if (unsent) {
    lines.push('', `${unsent} requests weren't sent: too many were waiting.`);
  }
  if (TEST === 'capacity') {
    lines.push('', best ? `Kept up at ${best}.` : 'Kept up at no step.');
  }
  return { stdout: `${lines.join('\n')}\n\n` };
}

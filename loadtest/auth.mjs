// Stands in for Auth0 during load tests: signs tokens for the seeded accounts
// and publishes the key the backend checks them with. Anyone who can reach it
// can sign in as any user of a backend that trusts it, so only ever point the
// load test's own backend at it. docker-compose.yml doesn't publish its port.
import { createSign, generateKeyPairSync, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

const PORT = 8080;
const { ISSUER, AUDIENCE } = process.env;

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const kid = randomUUID();
const jwks = {
  keys: [
    { ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' },
  ],
};

const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** A 12-hour token for an account made by seed.sql, such as "prime-12". */
function sign(name) {
  const now = Math.floor(Date.now() / 1000);
  const body = [
    { alg: 'RS256', typ: 'JWT', kid },
    {
      iss: ISSUER,
      aud: AUDIENCE,
      sub: `loadtest|${name}`,
      user_email: `${name}@loadtest.invalid`,
      iat: now,
      exp: now + 12 * 60 * 60,
    },
  ]
    .map(encode)
    .join('.');
  const signature = createSign('RSA-SHA256')
    .update(body)
    .sign(privateKey, 'base64url');
  return `${body}.${signature}`;
}

createServer((req, res) => {
  const url = new URL(req.url, ISSUER);
  let body;
  if (url.pathname === '/.well-known/jwks.json') {
    body = jwks;
  } else if (url.pathname === '/tokens') {
    // ?name=prime-1&name=prime-2...
    body = url.searchParams.getAll('name').map(sign);
  } else {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}).listen(PORT, () => console.log(`load test sign-in on port ${PORT}`));

process.on('SIGTERM', () => process.exit());

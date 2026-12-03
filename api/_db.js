// Acceso a Upstash Redis por su API REST (sin dependencias).
// Vercel carga estas variables solas al conectar Upstash desde "Storage".
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

async function redis(...cmd) {
  if (!URL_ || !TOKEN) throw new Error('Base de datos no configurada (falta conectar Upstash en Vercel)');
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd)
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

const KEYS = {
  datos: 'delicado:datos',            // inventario, categorías y ajustes
  presupuestos: 'delicado:presupuestos', // lista de presupuestos (JSON), el más nuevo primero
  counter: 'delicado:counter'          // numeración P-AAAA-0001
};

function adminOk(req) {
  const user = process.env.ADMIN_USER || 'delicado';
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass) return false;
  return req.headers['x-admin-user'] === user && req.headers['x-admin-pass'] === pass;
}

function body(req) {
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  return req.body || {};
}

module.exports = { redis, KEYS, adminOk, body };

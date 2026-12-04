/**
 * Delicado Rental · conexión entre la planilla y la app de presupuestos.
 *
 * Se pega en la planilla "Delicado Rental - Inventario y Precios"
 * (Extensiones → Apps Script) y se implementa como aplicación web.
 * La app de Vercel lo usa para leer el inventario y para guardar los cambios del admin.
 * Cada cambio queda anotado en la pestaña "Historial".
 *
 * Seguridad: solo responde si recibe la clave guardada en
 * Configuración del proyecto → Propiedades de la secuencia de comandos → CLAVE.
 */

const HOJA_EQUIPOS = 'Equipos';
const HOJA_AJUSTES = 'Ajustes';
const HOJA_CATEGORIAS = 'Categorías';
const HOJA_HISTORIAL = 'Historial';

// Columnas de "Equipos", buscadas por el comienzo del encabezado (se pueden mover de lugar).
const COLUMNAS = {
  id: 'ID',
  categoria: 'Categoría',
  nombre: 'Equipo',
  stock: 'Stock',
  precio_base: 'Precio base',
  precio_final: 'Precio final',      // fórmula de la planilla: nunca se escribe
  reposicion_usd: 'Reposición',
  series: 'Series',
  complementos: 'Complementos',
  activo: 'Activo',
  notas: 'Notas'
};
const CAMPOS_EDITABLES = ['categoria', 'nombre', 'stock', 'precio_base', 'reposicion_usd', 'series', 'complementos', 'activo'];
const NOMBRE_CAMPO = {
  categoria: 'Categoría', nombre: 'Nombre', stock: 'Stock', precio_base: 'Precio base (ARS)',
  reposicion_usd: 'Reposición (USD)', series: 'Series', complementos: 'Complementos', activo: 'Activo'
};

// Filas de "Ajustes", buscadas por el texto de la columna A.
const AJUSTES = [
  { etiqueta: 'Aumento general (%)', ruta: ['aumento'], tipo: 'pct' },
  { etiqueta: 'Redondeo de precios (ARS)', ruta: ['redondeo'], tipo: 'num' },
  { etiqueta: 'WhatsApp', ruta: ['whatsapp'], tipo: 'texto' },
  { etiqueta: 'Descuento de 4 a 6 jornadas (%)', ruta: ['reglas', 'desc46'], tipo: 'pct' },
  { etiqueta: 'Descuento de 7 a 14 días (%)', ruta: ['reglas', 'desc714'], tipo: 'pct' },
  { etiqueta: 'Jornadas cobradas por semana (15 días o más)', ruta: ['reglas', 'jsem'], tipo: 'num' },
  { etiqueta: 'Descuento por pago adelantado (%)', ruta: ['pago', 'adelantado'], tipo: 'pct' },
  { etiqueta: 'Recargo por pago a 30 días (%)', ruta: ['pago', 'recargo30'], tipo: 'pct' }
];

/* ================= ENTRADA WEB ================= */

function doGet(e) {
  if (!claveOk((e && e.parameter && e.parameter.key) || '')) return salida({ error: 'No autorizado' });
  try {
    return salida({ datos: leerTodo().datos });
  } catch (err) {
    return salida({ error: String(err && err.message || err) });
  }
}

function doPost(e) {
  let b = {};
  try { b = JSON.parse(e.postData.contents); } catch (err) { return salida({ error: 'Pedido inválido' }); }
  if (!claveOk(b.key || '')) return salida({ error: 'No autorizado' });
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const r = guardarCambios(b, String(b.usuario || 'admin'));
    SpreadsheetApp.flush();
    return salida({ ok: true, cambios: r.cambios, idsReasignados: r.idsReasignados, guardado: new Date().toISOString(), datos: leerTodo().datos });
  } catch (err) {
    return salida({ error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function claveOk(k) {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  return !!clave && k === clave;
}
function salida(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ================= LECTURA ================= */

function hojaEquipos() {
  const h = SpreadsheetApp.getActive().getSheetByName(HOJA_EQUIPOS);
  if (!h) throw new Error('No encuentro la pestaña "' + HOJA_EQUIPOS + '"');
  return h;
}

function mapaColumnas(encabezados) {
  const m = {};
  for (const k in COLUMNAS) {
    const i = encabezados.findIndex(t => String(t).trim().toLowerCase().indexOf(COLUMNAS[k].toLowerCase()) === 0);
    m[k] = i; // -1 si no está
  }
  for (const k of ['id', 'nombre', 'precio_base']) if (m[k] < 0) throw new Error('Falta la columna "' + COLUMNAS[k] + '" en Equipos');
  return m;
}

function numOrNull(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/\./g, '').replace(',', '.'));
  return isNaN(n) ? null : n;
}
function bool(v) {
  if (v === true) return true;
  const s = String(v).trim().toUpperCase();
  return s === 'TRUE' || s === 'VERDADERO' || s === 'SI' || s === 'SÍ' || s === '1';
}
function parseSeries(v) {
  return String(v || '').split(/[\n,]/).map(s => s.trim()).filter(Boolean);
}
function parseComplementos(v) {
  const out = [];
  String(v || '').split(/[,;\n]/).map(s => s.trim()).filter(Boolean).forEach(p => {
    const [id, cant] = p.split('*').map(s => s.trim());
    const n = parseInt(id, 10);
    if (!isNaN(n)) out.push({ id: n, cantidad: Math.max(1, parseInt(cant, 10) || 1) });
  });
  return out;
}
function textoComplementos(lista) {
  return (lista || []).map(c => (c.cantidad > 1 ? c.id + '*' + c.cantidad : String(c.id))).join(',');
}

/** Lee la planilla. Devuelve los datos para la app y las filas (para escribir). */
function leerTodo() {
  const h = hojaEquipos();
  const valores = h.getDataRange().getValues();
  const col = mapaColumnas(valores[0]);
  const equipos = [];
  const filas = {}; // id -> número de fila (1 = encabezado)
  let maxId = 0;
  for (let r = 1; r < valores.length; r++) {
    const id = numOrNull(valores[r][col.id]);
    if (id) maxId = Math.max(maxId, id);
  }
  for (let r = 1; r < valores.length; r++) {
    const v = valores[r];
    const nombre = String(v[col.nombre] || '').trim();
    if (!nombre) continue;
    let id = numOrNull(v[col.id]);
    if (!id || filas[id]) { // equipo cargado a mano sin ID (o con ID repetido): le asigno uno
      id = ++maxId;
      h.getRange(r + 1, col.id + 1).setValue(id);
    }
    filas[id] = r + 1;
    const g = k => (col[k] >= 0 ? v[col[k]] : '');
    equipos.push({
      id: id,
      categoria: String(g('categoria') || 'ACCESORIOS').trim().toUpperCase(),
      nombre: nombre,
      stock: Math.max(0, Math.floor(numOrNull(g('stock')) || 0)),
      precio_base: numOrNull(g('precio_base')),
      reposicion_usd: numOrNull(g('reposicion_usd')),
      series: parseSeries(g('series')),
      complementos: parseComplementos(g('complementos')),
      activo: col.activo >= 0 ? bool(g('activo')) : true,
      notas: String(g('notas') || '')
    });
  }
  return { datos: { equipos: equipos, categorias: leerCategorias(), settings: leerAjustes().settings }, filas: filas, col: col, hoja: h };
}

function leerCategorias() {
  const h = SpreadsheetApp.getActive().getSheetByName(HOJA_CATEGORIAS);
  if (!h || h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, 1).getValues()
    .map(r => String(r[0] || '').trim().toUpperCase()).filter(Boolean);
}

function leerAjustes() {
  const h = SpreadsheetApp.getActive().getSheetByName(HOJA_AJUSTES);
  const settings = { reglas: {}, pago: {} };
  const filas = {};
  if (!h) return { settings: settings, filas: filas, hoja: null };
  const vals = h.getRange(1, 1, Math.max(1, h.getLastRow()), 2).getValues();
  for (const a of AJUSTES) {
    const r = vals.findIndex(x => String(x[0]).trim() === a.etiqueta);
    if (r < 0) continue;
    filas[a.etiqueta] = r + 1;
    const raw = vals[r][1];
    let val;
    if (a.tipo === 'texto') val = String(raw || '');
    else if (a.tipo === 'pct') val = redondear((numOrNull(raw) || 0) * 100);
    else val = numOrNull(raw);
    if (val === null || val === undefined) continue;
    if (a.ruta.length === 1) settings[a.ruta[0]] = val; else settings[a.ruta[0]][a.ruta[1]] = val;
  }
  return { settings: settings, filas: filas, hoja: h };
}
function redondear(n) { return Math.round(n * 10000) / 10000; }

/* ================= ESCRITURA ================= */

/**
 * b.cambios = { equipos: [ids modificados o nuevos], eliminados: [ids], settings: true/false }
 * b.equipos = lista de equipos de la app (se usan solo los que figuran en cambios.equipos)
 */
function guardarCambios(b, usuario) {
  const log = [];
  const ahora = new Date();
  const anotar = (accion, id, nombre, campo, antes, despues) =>
    log.push([ahora, usuario, accion, id === null ? '' : id, nombre, campo, mostrar(antes), mostrar(despues)]);

  const cambios = b.cambios || {};
  const porId = {};
  (b.equipos || []).forEach(e => { porId[e.id] = e; });

  // 1) eliminados (de abajo hacia arriba para no correr filas)
  let estado = leerTodo();
  const borrar = (cambios.eliminados || [])
    .map(id => ({ id: id, fila: estado.filas[id], eq: estado.datos.equipos.find(e => e.id === id) }))
    .filter(x => x.fila)
    .sort((a, b2) => b2.fila - a.fila);
  borrar.forEach(x => {
    estado.hoja.deleteRow(x.fila);
    anotar('Eliminó', x.id, x.eq.nombre, '', '', '');
  });
  if (borrar.length) estado = leerTodo();

  // 2) modificados y nuevos
  const h = estado.hoja, col = estado.col;
  const actuales = {};
  estado.datos.equipos.forEach(e => { actuales[e.id] = e; });
  let maxId = Math.max(0, ...estado.datos.equipos.map(e => e.id));
  let ultimaFila = Math.max(1, ...Object.values(estado.filas));
  const idsReasignados = {};
  const catsNuevas = [];

  (cambios.equipos || []).forEach(id => {
    const app = porId[id];
    if (!app) return;
    const nuevo = normalizar(app);
    if (nuevo.categoria && catsNuevas.indexOf(nuevo.categoria) < 0) catsNuevas.push(nuevo.categoria);
    const fila = estado.filas[id];
    const viejo = actuales[id];
    if ((cambios.eliminados || []).indexOf(id) >= 0) return;
    if (fila && viejo && !app._nuevo) {
      // existente: escribir solo los campos que cambiaron
      const v = normalizar(viejo);
      CAMPOS_EDITABLES.forEach(k => {
        if (col[k] < 0) return;
        if (igual(v[k], nuevo[k])) return;
        escribirCelda(h, fila, col[k], k, nuevo[k]);
        anotar('Modificó', id, nuevo.nombre, NOMBRE_CAMPO[k], v[k], nuevo[k]);
      });
    } else {
      // nuevo (o el ID ya lo usa otro equipo cargado en la planilla: le doy uno nuevo)
      let nid = id;
      if (fila) { nid = ++maxId; idsReasignados[id] = nid; }
      maxId = Math.max(maxId, nid);
      ultimaFila++;
      escribirCelda(h, ultimaFila, col.id, 'id', nid);
      CAMPOS_EDITABLES.forEach(k => { if (col[k] >= 0) escribirCelda(h, ultimaFila, col[k], k, nuevo[k]); });
      anotar('Agregó', nid, nuevo.nombre, '', '', resumen(nuevo));
    }
  });

  // 3) categorías nuevas
  const hc = SpreadsheetApp.getActive().getSheetByName(HOJA_CATEGORIAS);
  if (hc) {
    const existentes = leerCategorias();
    const todas = (b.categorias || []).map(c => String(c).trim().toUpperCase()).concat(catsNuevas);
    todas.filter((c, i) => c && todas.indexOf(c) === i && existentes.indexOf(c) < 0).forEach(c => {
      hc.appendRow([c]);
      anotar('Agregó', null, c, 'Categoría', '', c);
    });
  }

  // 4) ajustes
  if (cambios.settings && b.settings) {
    const aj = leerAjustes();
    if (aj.hoja) AJUSTES.forEach(a => {
      const fila = aj.filas[a.etiqueta];
      if (!fila) return;
      let nuevo = a.ruta.length === 1 ? b.settings[a.ruta[0]] : (b.settings[a.ruta[0]] || {})[a.ruta[1]];
      if (nuevo === undefined || nuevo === null) return;
      let viejo = a.ruta.length === 1 ? aj.settings[a.ruta[0]] : aj.settings[a.ruta[0]][a.ruta[1]];
      if (a.tipo !== 'texto') { nuevo = Number(nuevo); if (isNaN(nuevo)) return; }
      if (igual(viejo, nuevo)) return;
      const celda = aj.hoja.getRange(fila, 2);
      if (a.tipo === 'pct') celda.setValue(redondear(nuevo / 100));
      else if (a.tipo === 'texto') celda.setNumberFormat('@').setValue(String(nuevo));
      else celda.setValue(nuevo);
      anotar('Modificó ajuste', null, a.etiqueta, '', a.tipo === 'pct' ? viejo + '%' : viejo, a.tipo === 'pct' ? nuevo + '%' : nuevo);
    });
  }

  escribirHistorial(log);
  return { cambios: log.length, idsReasignados: idsReasignados };
}

function normalizar(e) {
  return {
    categoria: String(e.categoria || '').trim().toUpperCase(),
    nombre: String(e.nombre || '').trim(),
    stock: Math.max(0, Math.floor(Number(e.stock) || 0)),
    precio_base: e.precio_base === null || e.precio_base === undefined || e.precio_base === '' ? null : Number(e.precio_base),
    reposicion_usd: e.reposicion_usd === null || e.reposicion_usd === undefined || e.reposicion_usd === '' ? null : Number(e.reposicion_usd),
    series: (e.series || []).map(String).join(', '),
    complementos: textoComplementos(e.complementos),
    activo: e.activo !== false
  };
}
function igual(a, b) {
  if ((a === null || a === undefined || a === '') && (b === null || b === undefined || b === '')) return true;
  return String(a) === String(b);
}
function mostrar(v) {
  if (v === null || v === undefined) return '';
  if (v === true) return 'Sí';
  if (v === false) return 'No';
  return v;
}
function resumen(e) {
  return [e.categoria, e.precio_base === null ? 'sin precio' : '$ ' + e.precio_base, 'stock ' + e.stock].join(' · ');
}
function escribirCelda(h, fila, c, campo, valor) {
  const celda = h.getRange(fila, c + 1);
  if (campo === 'series' || campo === 'complementos' || campo === 'nombre') {
    celda.setNumberFormat('@').setValue(valor === null ? '' : String(valor));
  } else if (campo === 'activo') {
    celda.setValue(!!valor);
  } else {
    celda.setValue(valor === null ? '' : valor);
  }
}

function hojaHistorial() {
  const ss = SpreadsheetApp.getActive();
  let h = ss.getSheetByName(HOJA_HISTORIAL);
  if (!h) {
    h = ss.insertSheet(HOJA_HISTORIAL);
    h.appendRow(['Fecha', 'Usuario', 'Acción', 'ID', 'Equipo / ajuste', 'Campo', 'Antes', 'Después']);
    h.setFrozenRows(1);
  }
  return h;
}
function escribirHistorial(filas) {
  if (!filas.length) return;
  const h = hojaHistorial();
  const inicio = h.getLastRow() + 1;
  const rango = h.getRange(inicio, 1, filas.length, 8);
  h.getRange(inicio, 7, filas.length, 2).setNumberFormat('@');
  rango.setValues(filas.map(f => f.map((x, i) => (i >= 6 ? String(x) : x))));
  h.getRange(inicio, 1, filas.length, 1).setNumberFormat('dd/mm/yyyy hh:mm');
}

/* ================= CAMBIOS HECHOS A MANO EN LA PLANILLA =================
   onEdit corre solo cuando alguien edita la planilla directamente
   (no cuando escribe la app), y anota el cambio en Historial. */
function onEdit(e) {
  try {
    const h = e.range.getSheet();
    const nombre = h.getName();
    if ([HOJA_EQUIPOS, HOJA_AJUSTES, HOJA_CATEGORIAS].indexOf(nombre) < 0) return;
    if (e.range.getRow() === 1 && nombre === HOJA_EQUIPOS) return;
    let usuario = 'Planilla';
    try { const m = e.user && e.user.getEmail && e.user.getEmail(); if (m) usuario = 'Planilla (' + m + ')'; } catch (x) {}
    const varias = e.range.getNumRows() > 1 || e.range.getNumColumns() > 1;
    let id = '', equipo = '', campo = '';
    if (nombre === HOJA_EQUIPOS) {
      const enc = h.getRange(1, 1, 1, h.getLastColumn()).getValues()[0];
      const col = mapaColumnas(enc);
      const fila = h.getRange(e.range.getRow(), 1, 1, h.getLastColumn()).getValues()[0];
      id = fila[col.id] || '';
      equipo = fila[col.nombre] || '';
      campo = varias ? 'Varias celdas (' + e.range.getA1Notation() + ')' : enc[e.range.getColumn() - 1];
    } else if (nombre === HOJA_AJUSTES) {
      equipo = h.getRange(e.range.getRow(), 1).getValue();
      campo = varias ? 'Varias celdas (' + e.range.getA1Notation() + ')' : 'Ajuste';
    } else {
      equipo = 'Categorías';
      campo = e.range.getA1Notation();
    }
    escribirHistorial([[new Date(), usuario, 'Editó en la planilla', id, equipo, campo,
      varias ? '' : (e.oldValue === undefined ? '' : e.oldValue),
      varias ? '' : (e.value === undefined ? '' : e.value)]]);
  } catch (err) {
    // si falla el registro no se interrumpe la edición
  }
}

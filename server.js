const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 8777);
const HOST = process.env.HOST || "127.0.0.1";
const PIN_PRESENTADOR = String(process.env.BINGO_PIN_PRESENTADOR || "7391");
const PIN_TV = String(process.env.BINGO_PIN_TV || "4826");

const DIR = __dirname;
const DATA_PATH = path.join(DIR, "data.json");
const STATE_PATH = path.join(DIR, "estado.json");

const DATA = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));

function defaultState() {
  return {
    canciones: DATA.canciones.slice(),
    cartones: DATA.cartones.slice(),
    orden: DATA.orden.slice(),
    idx: -1,
    roundSeq: 0,
    audioTarget: "tv",
    tvShowTitle: false,
    tvVolume: 1,
    tvSfx: true,
    tvShowcase: false,
    playback: { playing: false, seq: 0, action: "pause", ts: 0 },
    jugadores: {},
    extraCartones: {},
    reclamacion: null,
    anuncios: [],
  };
}

let state = defaultState();
if (fs.existsSync(STATE_PATH)) {
  try {
    const saved = JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
    if (saved && Array.isArray(saved.orden) && saved.orden.length >= 25) {
      state = Object.assign(defaultState(), saved);
    }
  } catch (e) {
    console.error("Error leyendo estado.json, usando estado por defecto:", e.message);
  }
}

function activeSongs() {
  return Array.isArray(state.canciones) && state.canciones.length >= 25 ? state.canciones : DATA.canciones;
}
function activeCartones() {
  return Array.isArray(state.cartones) && state.cartones.length > 0 ? state.cartones : DATA.cartones;
}
function activeSongMap() {
  return new Map(activeSongs().map((c) => [c.id, c]));
}
function activeTotal() {
  return activeSongs().length;
}

let saveTimer = null;
function saveState() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const tmp = STATE_PATH + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(state));
      fs.renameSync(tmp, STATE_PATH);
    } catch (e) {
      console.error("Error guardando estado.json:", e.message);
    }
  }, 150);
}

// SSE clients: { res, role, token }
const clients = new Set();

function tvCount() {
  let n = 0;
  for (const c of clients) {
    if (c.role === "tv") n++;
  }
  return n;
}

function getCardByNumero(num) {
  const official = activeCartones().find((c) => c.numero === num);
  if (official) return official;
  return state.extraCartones[String(num)] || null;
}

function generateExtraCard(num) {
  const pool = activeSongs().map((c) => c.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const card = {
    numero: num,
    codigo: "EXT-" + String(num).padStart(3, "0"),
    ids: pool.slice(0, DATA.filas * DATA.columnas),
  };
  state.extraCartones[String(num)] = card;
  return card;
}

function assignFreeCard() {
  const used = new Set(Object.values(state.jugadores).map((j) => j.cartonNumero));
  const cartones = activeCartones();
  const free = cartones.filter((c) => !used.has(c.numero));
  if (free.length > 0) {
    return free[Math.floor(Math.random() * free.length)];
  }
  let n = cartones.length + 1;
  while (used.has(n)) n++;
  return getCardByNumero(n) || generateExtraCard(n);
}

function shuffleArr(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function regenerateCardsAndOrder(songs) {
  const perCard = DATA.filas * DATA.columnas;
  const ids = songs.map((s) => s.id);
  const newCartones = [];
  for (let n = 1; n <= 30; n++) {
    newCartones.push({
      numero: n,
      codigo: "PAB-" + String(n).padStart(3, "0"),
      ids: shuffleArr(ids).slice(0, perCard),
    });
  }
  state.cartones = newCartones;
  state.extraCartones = {};
  state.orden = shuffleArr(ids);
  for (const j of Object.values(state.jugadores)) {
    j.marcadas = [];
    if (j.cartonNumero > 30) {
      const ex = generateExtraCard(j.cartonNumero);
      j.cartonCodigo = ex.codigo;
    }
  }
}

function listPlayersSummary() {
  return Object.values(state.jugadores)
    .sort((a, b) => a.cartonNumero - b.cartonNumero)
    .map((j) => ({
      token: j.token,
      nombre: j.nombre,
      cartonNumero: j.cartonNumero,
      cartonCodigo: j.cartonCodigo,
      marcadasCount: Array.isArray(j.marcadas) ? j.marcadas.length : 0,
      joinedAt: j.joinedAt,
    }));
}

function computeNextPrizeRadar() {
  const wonLinea = state.anuncios.some((a) => a.tipo === "linea");
  const wonX = state.anuncios.some((a) => a.tipo === "x");
  const wonBingo = state.anuncios.some((a) => a.tipo === "bingo");
  const nextTipo = !wonLinea ? "linea" : !wonX ? "x" : !wonBingo ? "bingo" : null;
  if (!nextTipo) return null;

  const players = Object.values(state.jugadores);
  if (players.length === 0) return { tipo: nextTipo, minFaltan: null, lideres: [] };

  let minFaltan = Infinity;
  let lideres = [];
  for (const j of players) {
    const card = getCardByNumero(j.cartonNumero);
    if (!card) continue;
    const ev = checkCardWin(card.ids, nextTipo);
    if (ev.faltan < minFaltan) {
      minFaltan = ev.faltan;
      lideres = [{ nombre: j.nombre, cartonCodigo: j.cartonCodigo }];
    } else if (ev.faltan === minFaltan) {
      lideres.push({ nombre: j.nombre, cartonCodigo: j.cartonCodigo });
    }
  }
  return {
    tipo: nextTipo,
    minFaltan: minFaltan === Infinity ? null : minFaltan,
    lideres: lideres.slice(0, 3),
    totalLideres: lideres.length,
  };
}

function buildPayload(role) {
  const tvs = tvCount();
  const publicClaim = state.reclamacion
    ? {
        id: state.reclamacion.id,
        tipo: state.reclamacion.tipo,
        nombre: state.reclamacion.nombre,
        cartonNumero: state.reclamacion.cartonNumero,
        cartonCodigo: state.reclamacion.cartonCodigo,
      }
    : null;
  const songMap = activeSongMap();
  const base = {
    idx: state.idx,
    roundSeq: state.roundSeq || 0,
    total: activeTotal(),
    tvCount: tvs,
    jugadoresCount: Object.keys(state.jugadores).length,
    reclamacion: publicClaim,
    anuncios: state.anuncios,
  };
  if (role === "player") {
    return base;
  }
  if (role === "tv") {
    const curId = state.idx >= 0 ? state.orden[state.idx] : null;
    const curSong = curId ? songMap.get(curId) : null;
    const recent = [];
    if (state.tvShowTitle) {
      const start = state.idx;
      for (let i = start; i >= Math.max(0, start - 5); i--) {
        const s = songMap.get(state.orden[i]);
        if (s) {
          recent.push({
            n: i + 1,
            titulo: s.titulo,
            artista: s.artista_corto || s.artista,
          });
        }
      }
    }
    return {
      ...base,
      audioTarget: state.audioTarget,
      tvShowTitle: state.tvShowTitle,
      tvVolume: state.tvVolume,
      tvSfx: state.tvSfx,
      tvShowcase: state.tvShowcase || false,
      playback: state.playback,
      currentSong: curSong
        ? {
            n: state.idx + 1,
            preview: curSong.preview || null,
            titulo: state.tvShowTitle ? curSong.titulo : null,
            artista: state.tvShowTitle ? curSong.artista : null,
          }
        : null,
      recentSongs: recent,
      jugadores: Object.values(state.jugadores)
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((j) => ({ nombre: j.nombre, cartonCodigo: j.cartonCodigo })),
    };
  }
  if (role === "presentador") {
    return {
      ...base,
      reclamacion: state.reclamacion,
      orden: state.orden,
      audioTarget: state.audioTarget,
      tvShowTitle: state.tvShowTitle,
      tvVolume: state.tvVolume,
      tvSfx: state.tvSfx,
      tvShowcase: state.tvShowcase || false,
      playback: state.playback,
      extraCartones: Object.values(state.extraCartones),
      nextPrizeRadar: computeNextPrizeRadar(),
      jugadores: listPlayersSummary(),
    };
  }
  return base;
}

function broadcast(eventName, customDataFn) {
  for (const c of clients) {
    try {
      const payload = customDataFn ? customDataFn(c.role) : buildPayload(c.role);
      c.res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      clients.delete(c);
    }
  }
}

function checkCardWin(cardIds, tipo) {
  const called = new Set(state.idx >= 0 ? state.orden.slice(0, state.idx + 1) : []);
  const hit = cardIds.map((id) => called.has(id));

  const NFIL = DATA.filas;
  const NCOL = DATA.columnas;
  const lines = [];
  for (let f = 0; f < NFIL; f++) {
    const row = [];
    for (let c = 0; c < NCOL; c++) row.push(f * NCOL + c);
    lines.push(row);
  }
  for (let c = 0; c < NCOL; c++) {
    const col = [];
    for (let f = 0; f < NFIL; f++) col.push(f * NCOL + c);
    lines.push(col);
  }
  const d1 = [], d2 = [];
  for (let i = 0; i < NFIL; i++) {
    d1.push(i * NCOL + i);
    d2.push(i * NCOL + (NCOL - 1 - i));
  }
  lines.push(d1, d2);

  if (tipo === "bingo") {
    const faltan = hit.filter((x) => !x).length;
    return { ok: faltan === 0, faltan, marcadasReales: hit.filter(Boolean).length };
  }
  if (tipo === "x") {
    const xIdxs = Array.from(new Set([...d1, ...d2]));
    const faltan = xIdxs.filter((idx) => !hit[idx]).length;
    return { ok: faltan === 0, faltan, marcadasReales: hit.filter(Boolean).length };
  }
  let minFaltan = NCOL;
  for (const idxs of lines) {
    const f = idxs.filter((idx) => !hit[idx]).length;
    if (f < minFaltan) minFaltan = f;
  }
  return { ok: minFaltan === 0, faltan: minFaltan, marcadasReales: hit.filter(Boolean).length };
}

function countFalseMarks(cardIds, marcadasArr) {
  const called = new Set(state.idx >= 0 ? state.orden.slice(0, state.idx + 1) : []);
  const marked = new Set(Array.isArray(marcadasArr) ? marcadasArr : []);
  return cardIds.filter((id) => marked.has(id) && !called.has(id)).length;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1e6) {
        req.destroy();
        reject(new Error("Body too large"));
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (e) {
        reject(e);
      }
    });
  });
}

function sendJson(res, status, obj) {
  const txt = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(txt);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".pdf": "application/pdf",
  ".css": "text/css; charset=utf-8",
};

function serveFile(res, filename) {
  const p = path.join(DIR, filename);
  if (!fs.existsSync(p)) {
    res.writeHead(404);
    return res.end("Not found");
  }
  const ext = path.extname(filename);
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": ext === ".pdf" ? "public, max-age=3600" : "no-store",
  });
  fs.createReadStream(p).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const p = url.pathname;

  try {
    if (req.method === "GET") {
      if (p === "/" || p === "/jugar") return serveFile(res, "jugador.html");
      if (p === "/presentador") return serveFile(res, "index.html");
      if (p === "/tv") return serveFile(res, "tv.html");
      if (p === "/qr.js") return serveFile(res, "qr.js");
      if (p === "/three.min.js") return serveFile(res, "three.min.js");
      if (p === "/dyson3d.js") return serveFile(res, "dyson3d.js");
      if (p === "/data.json") return serveFile(res, "data.json");
      if (p === "/api/datos") {
        return sendJson(res, 200, {
          playlist: DATA.playlist,
          titulo: DATA.titulo,
          filas: DATA.filas,
          columnas: DATA.columnas,
          centroLibre: DATA.centroLibre,
          canciones: activeSongs(),
          cartones: activeCartones(),
          orden: state.orden,
        });
      }
      if (p === "/data.js") {
        res.writeHead(200, {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "no-store",
        });
        const active = {
          playlist: DATA.playlist,
          titulo: DATA.titulo,
          filas: DATA.filas,
          columnas: DATA.columnas,
          centroLibre: DATA.centroLibre,
          canciones: activeSongs(),
          cartones: activeCartones(),
          orden: state.orden,
        };
        return res.end("window.D = " + JSON.stringify(active) + ";");
      }
      if (p === "/api/admin/buscar") {
        const pin = String(req.headers["x-pin"] || url.searchParams.get("pin") || "").trim();
        if (pin !== PIN_PRESENTADOR) return sendJson(res, 401, { error: "PIN incorrecto" });
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return sendJson(res, 200, { results: [] });
        const r = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=12&country=ES`);
        const d = await r.json();
        const results = (d.results || [])
          .filter((x) => x.previewUrl && x.trackName && x.artistName)
          .map((x) => ({
            titulo: x.trackName,
            artista: x.artistName,
            preview: x.previewUrl,
          }));
        return sendJson(res, 200, { results });
      }
      if (p === "/cartones.pdf" || p === "/hoja-de-control.pdf" || p === "/instrucciones.pdf") {
        return serveFile(res, p.slice(1));
      }

      if (p === "/api/eventos") {
        const role = url.searchParams.get("role") || "player";
        const pin = url.searchParams.get("pin") || "";
        if (role === "presentador" && pin !== PIN_PRESENTADOR) {
          return sendJson(res, 401, { error: "PIN incorrecto" });
        }
        if (role === "tv" && pin !== PIN_TV) {
          return sendJson(res, 401, { error: "PIN de TV incorrecto" });
        }
        const safeRole = role === "presentador" || role === "tv" ? role : "player";

        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        });
        res.write(": connected\n\n");

        const client = { res, role: safeRole };
        clients.add(client);
        res.write(`event: state\ndata: ${JSON.stringify(buildPayload(safeRole))}\n\n`);

        if (safeRole === "tv") {
          broadcast("state");
        }

        const hb = setInterval(() => {
          try {
            res.write(": ping\n\n");
          } catch {
            clearInterval(hb);
          }
        }, 25000);

        req.on("close", () => {
          clearInterval(hb);
          clients.delete(client);
          if (safeRole === "tv") {
            broadcast("state");
          }
        });
        return;
      }

      if (p === "/api/health") {
        return sendJson(res, 200, { ok: true, tvCount: tvCount(), jugadores: Object.keys(state.jugadores).length });
      }
    }

    if (req.method === "POST") {
      const body = await readJsonBody(req);

      if (p === "/api/auth") {
        const role = body.role;
        const pin = String(body.pin || "").trim();
        if (role === "presentador" && pin === PIN_PRESENTADOR) return sendJson(res, 200, { ok: true });
        if (role === "tv" && pin === PIN_TV) return sendJson(res, 200, { ok: true });
        return sendJson(res, 401, { ok: false, error: "PIN incorrecto" });
      }

      if (p === "/api/unirse") {
        const nombre = String(body.nombre || "").trim().slice(0, 28);
        const tokenIn = String(body.token || "").trim();

        if (tokenIn && state.jugadores[tokenIn]) {
          const j = state.jugadores[tokenIn];
          if (nombre) j.nombre = nombre;
          j.lastSeen = Date.now();
          const card = getCardByNumero(j.cartonNumero);
          saveState();
          broadcast("state");
          return sendJson(res, 200, { token: j.token, jugador: j, card });
        }

        if (!nombre) {
          return sendJson(res, 400, { error: "Escribe tu nombre para entrar" });
        }

        const card = assignFreeCard();
        const token = crypto.randomBytes(12).toString("hex");
        const jugador = {
          token,
          nombre,
          cartonNumero: card.numero,
          cartonCodigo: card.codigo,
          marcadas: [],
          joinedAt: Date.now(),
          lastSeen: Date.now(),
        };
        state.jugadores[token] = jugador;
        saveState();
        broadcast("state");
        return sendJson(res, 200, { token, jugador, card });
      }

      if (p === "/api/marcar") {
        const token = String(body.token || "");
        const j = state.jugadores[token];
        if (!j) return sendJson(res, 404, { error: "Jugador no encontrado" });
        const marcadas = Array.isArray(body.marcadas)
          ? body.marcadas.filter((x) => Number.isInteger(x))
          : [];
        j.marcadas = marcadas;
        j.lastSeen = Date.now();
        saveState();
        broadcast("state");
        return sendJson(res, 200, { ok: true });
      }

      if (p === "/api/cantar") {
        const token = String(body.token || "");
        const tipo = body.tipo === "bingo" ? "bingo" : body.tipo === "x" ? "x" : "linea";
        const j = state.jugadores[token];
        if (!j) return sendJson(res, 404, { error: "Jugador no encontrado" });
        const card = getCardByNumero(j.cartonNumero);
        if (!card) return sendJson(res, 404, { error: "Cartón no encontrado" });

        if (state.idx < 0) {
          return sendJson(res, 200, { ok: false, error: "La partida aún no ha empezado." });
        }
        if (state.anuncios.some((a) => a.tipo === tipo)) {
          const label = tipo === "bingo" ? "el BINGO" : tipo === "x" ? "LA X" : "la LÍNEA";
          return sendJson(res, 200, { ok: false, error: `Ya se ha ganado ${label} en esta partida.` });
        }
        if (Array.isArray(body.marcadas)) {
          j.marcadas = body.marcadas.filter((x) => Number.isInteger(x));
        }
        if (state.reclamacion && (state.reclamacion.token !== j.token || state.reclamacion.tipo !== tipo)) {
          return sendJson(res, 200, {
            ok: false,
            error: `Ya hay un cartón en comprobación (${state.reclamacion.cartonCodigo}). Espera un segundo.`,
          });
        }

        const evalRes = checkCardWin(card.ids, tipo);
        const playerFalseMarks = countFalseMarks(card.ids, j.marcadas);
        if (!state.reclamacion) {
          state.reclamacion = {
            id: crypto.randomBytes(6).toString("hex"),
            token: j.token,
            nombre: j.nombre,
            cartonNumero: j.cartonNumero,
            cartonCodigo: j.cartonCodigo,
            tipo,
            autoValido: evalRes.ok,
            faltan: evalRes.faltan,
            playerFalseMarks,
            ts: Date.now(),
          };
          state.playback = { playing: false, seq: state.playback.seq + 1, action: "pause", ts: Date.now() };
          saveState();
          broadcast("reclamacion", () => ({
            id: state.reclamacion.id,
            tipo: state.reclamacion.tipo,
            nombre: state.reclamacion.nombre,
            cartonNumero: state.reclamacion.cartonNumero,
            cartonCodigo: state.reclamacion.cartonCodigo,
          }));
          broadcast("state");
        }
        return sendJson(res, 200, { ok: true, pending: true, cartonCodigo: j.cartonCodigo });
      }

      if (p === "/api/admin/importar-spotify") {
        const pin = String(req.headers["x-pin"] || body.pin || "").trim();
        if (pin !== PIN_PRESENTADOR) return sendJson(res, 401, { error: "PIN incorrecto" });
        const rawUrl = String(body.url || "").trim();
        const m = rawUrl.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|track)\/([A-Za-z0-9]+)/i);
        if (!m) return sendJson(res, 400, { error: "Pega un enlace válido de playlist o canción de Spotify" });
        const kind = m[1].toLowerCase();
        const id = m[2];
        const resp = await fetch(`https://open.spotify.com/embed/${kind}/${id}`, {
          headers: { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36" },
        });
        if (!resp.ok) return sendJson(res, 400, { error: "No se pudo leer esa URL de Spotify" });
        const html = await resp.text();
        const nm = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
        if (!nm) return sendJson(res, 400, { error: "Spotify no devolvió pistas legibles (¿es privada?)" });
        const nextData = JSON.parse(nm[1]);
        const entity = nextData?.props?.pageProps?.state?.data?.entity || {};
        const rawTracks = kind === "playlist" ? (entity.trackList || []) : [entity];
        const tracks = [];
        for (const t of rawTracks) {
          const preview = t?.audioPreview?.url;
          const titulo = t?.title || t?.name;
          const artista = t?.subtitle || (Array.isArray(t?.artists) ? t.artists.map((a) => a.name).join(", ") : "");
          if (preview && titulo) {
            tracks.push({ titulo: String(titulo), artista: String(artista || "Varios"), preview: String(preview) });
          }
        }
        if (tracks.length === 0) {
          return sendJson(res, 400, { error: "No se encontraron canciones con preview de audio en ese enlace" });
        }
        return sendJson(res, 200, { tracks, totalRaw: rawTracks.length });
      }

      if (p === "/api/admin/canciones") {
        const pin = String(req.headers["x-pin"] || body.pin || "").trim();
        if (pin !== PIN_PRESENTADOR) return sendJson(res, 401, { error: "PIN incorrecto" });
        if (state.idx >= 0) {
          return sendJson(res, 400, { error: "Solo se pueden cambiar las canciones antes de iniciar la partida" });
        }
        if (body.restore) {
          state.canciones = DATA.canciones.slice();
          state.cartones = DATA.cartones.slice();
          state.orden = DATA.orden.slice();
          state.extraCartones = {};
          for (const j of Object.values(state.jugadores)) j.marcadas = [];
        } else {
          const list = Array.isArray(body.canciones) ? body.canciones : [];
          const clean = [];
          const seen = new Set();
          for (const item of list) {
            const titulo = String(item.titulo || "").trim();
            const artista = String(item.artista || "").trim() || "Varios";
            const preview = String(item.preview || "").trim();
            if (!titulo || !preview) continue;
            const key = (titulo + "|" + artista).toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            clean.push({
              id: clean.length + 1,
              titulo,
              titulo_corto: String(item.titulo_corto || titulo).slice(0, 32),
              artista,
              artista_corto: String(item.artista_corto || artista.split(",")[0]).slice(0, 26),
              preview,
            });
          }
          if (clean.length < 25) {
            return sendJson(res, 400, { error: "Se necesitan al menos 25 canciones para generar los cartones 5×5" });
          }
          state.canciones = clean;
          regenerateCardsAndOrder(clean);
        }
        state.roundSeq = (state.roundSeq || 0) + 1;
        state.reclamacion = null;
        state.anuncios = [];
        state.playback = { playing: false, seq: state.playback.seq + 1, action: "pause", ts: Date.now() };
        saveState();
        broadcast("reload_data", () => ({ roundSeq: state.roundSeq }));
        broadcast("state");
        return sendJson(res, 200, { ok: true, total: activeTotal(), state: buildPayload("presentador") });
      }

      if (p === "/api/admin/accion") {
        const pin = String(req.headers["x-pin"] || body.pin || "").trim();
        if (pin !== PIN_PRESENTADOR) {
          return sendJson(res, 401, { error: "PIN de presentador incorrecto" });
        }
        const tipo = body.tipo;
        const TOTAL = activeTotal();
        if (tipo === "siguiente") {
          if (state.idx + 1 < TOTAL) {
            state.idx++;
            state.playback = { playing: true, seq: state.playback.seq + 1, action: "play", ts: Date.now() };
          }
        } else if (tipo === "anterior") {
          if (state.idx >= 0) {
            state.idx--;
            state.playback = { playing: false, seq: state.playback.seq + 1, action: "pause", ts: Date.now() };
          }
        } else if (tipo === "saltar_a") {
          const songId = Number(body.songId);
          const pos = state.orden.indexOf(songId);
          if (pos === -1) return sendJson(res, 404, { error: "Canción no encontrada" });
          if (pos > state.idx) {
            state.orden.splice(pos, 1);
            state.orden.splice(state.idx + 1, 0, songId);
            state.idx++;
            state.playback = { playing: true, seq: state.playback.seq + 1, action: "play", ts: Date.now() };
          } else {
            state.orden.splice(pos, 1);
            state.orden.splice(state.idx, 0, songId);
            state.playback = { playing: true, seq: state.playback.seq + 1, action: "replay", ts: Date.now() };
          }
        } else if (tipo === "reiniciar") {
          state.idx = -1;
          state.roundSeq = (state.roundSeq || 0) + 1;
          state.reclamacion = null;
          state.anuncios = [];
          state.playback = { playing: false, seq: state.playback.seq + 1, action: "pause", ts: Date.now() };
          for (const j of Object.values(state.jugadores)) j.marcadas = [];
        } else if (tipo === "nueva_partida") {
          const arr = state.orden.slice();
          for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
          }
          state.orden = arr;
          state.idx = -1;
          state.roundSeq = (state.roundSeq || 0) + 1;
          state.reclamacion = null;
          state.anuncios = [];
          state.playback = { playing: false, seq: state.playback.seq + 1, action: "pause", ts: Date.now() };
          for (const j of Object.values(state.jugadores)) j.marcadas = [];
        } else if (tipo === "iniciar_comprobacion") {
          const num = Number(body.cartonNumero);
          const card = getCardByNumero(num);
          if (!card) return sendJson(res, 404, { error: "Cartón no encontrado" });
          const winTipo = body.winTipo === "bingo" ? "bingo" : body.winTipo === "x" ? "x" : "linea";
          const j = Object.values(state.jugadores).find((x) => x.cartonNumero === card.numero);
          const evalRes = checkCardWin(card.ids, winTipo);
          const playerFalseMarks = j ? countFalseMarks(card.ids, j.marcadas) : 0;
          state.reclamacion = {
            id: crypto.randomBytes(6).toString("hex"),
            token: j ? j.token : null,
            nombre: j ? j.nombre : null,
            cartonNumero: card.numero,
            cartonCodigo: card.codigo,
            tipo: winTipo,
            autoValido: evalRes.ok,
            faltan: evalRes.faltan,
            playerFalseMarks,
            ts: Date.now(),
          };
          state.playback = { playing: false, seq: state.playback.seq + 1, action: "pause", ts: Date.now() };
          saveState();
          broadcast("reclamacion", () => ({
            id: state.reclamacion.id,
            tipo: state.reclamacion.tipo,
            nombre: state.reclamacion.nombre,
            cartonNumero: state.reclamacion.cartonNumero,
            cartonCodigo: state.reclamacion.cartonCodigo,
          }));
          broadcast("state");
          return sendJson(res, 200, { ok: true, state: buildPayload("presentador") });
        } else if (tipo === "aprobar_reclamacion") {
          if (!state.reclamacion) return sendJson(res, 400, { error: "No hay reclamación en comprobación" });
          const rec = state.reclamacion;
          state.reclamacion = null;
          const already = state.anuncios.find(
            (a) => a.cartonNumero === rec.cartonNumero && a.tipo === rec.tipo
          );
          const anuncio = already || {
            id: crypto.randomBytes(6).toString("hex"),
            token: rec.token,
            tipo: rec.tipo,
            nombre: rec.nombre || `Cartón ${String(rec.cartonNumero).padStart(2, "0")}`,
            cartonNumero: rec.cartonNumero,
            cartonCodigo: rec.cartonCodigo,
            ts: Date.now(),
          };
          if (!already) {
            state.anuncios.unshift(anuncio);
            state.anuncios = state.anuncios.slice(0, 20);
          }
          saveState();
          broadcast("anuncio", () => anuncio);
          broadcast("state");
          return sendJson(res, 200, { ok: true, state: buildPayload("presentador") });
        } else if (tipo === "rechazar_reclamacion") {
          if (!state.reclamacion) return sendJson(res, 400, { error: "No hay reclamación en comprobación" });
          const rechazo = {
            id: state.reclamacion.id,
            tipo: state.reclamacion.tipo,
            nombre: state.reclamacion.nombre,
            cartonNumero: state.reclamacion.cartonNumero,
            cartonCodigo: state.reclamacion.cartonCodigo,
            ts: Date.now(),
          };
          state.reclamacion = null;
          saveState();
          broadcast("rechazo", () => rechazo);
          broadcast("state");
          return sendJson(res, 200, { ok: true, state: buildPayload("presentador") });
        } else if (tipo === "audio_target") {
          state.audioTarget = body.target === "presentador" ? "presentador" : "tv";
        } else if (tipo === "tv_show_title") {
          state.tvShowTitle = Boolean(body.show);
        } else if (tipo === "tv_volume") {
          const v = Number(body.volume);
          if (Number.isFinite(v)) state.tvVolume = Math.min(1, Math.max(0, v));
        } else if (tipo === "tv_sfx") {
          state.tvSfx = Boolean(body.sfx);
        } else if (tipo === "tv_showcase") {
          state.tvShowcase = body.show === "dyson" || body.show === "puzzle" ? body.show : false;
        } else if (tipo === "playback") {
          const act = body.action; // play | pause | replay
          state.playback = {
            playing: act === "play" || act === "replay",
            seq: state.playback.seq + 1,
            action: act,
            ts: Date.now(),
          };
        } else if (tipo === "expulsar") {
          if (body.token && state.jugadores[body.token]) {
            delete state.jugadores[body.token];
          }
        } else {
          return sendJson(res, 400, { error: "Acción desconocida" });
        }

        saveState();
        broadcast("state");
        return sendJson(res, 200, { ok: true, state: buildPayload("presentador") });
      }
    }

    res.writeHead(404);
    res.end("Not found");
  } catch (err) {
    console.error("Error:", err);
    sendJson(res, 500, { error: "Error interno" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Bingo Musical escuchando en http://${HOST}:${PORT}`);
});

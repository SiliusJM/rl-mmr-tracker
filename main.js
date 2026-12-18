'use strict';

const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');

if (process.platform === 'win32') app.setAppUserModelId('com.siliusxix.rl-mmr-tracker');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); process.exit(0); }
app.on('second-instance', () => { if (mainWin) { if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); } });

const { updateCommand, testStreamElementsConnection } = require('./streamElements');
const { updateSession, recordMatchResult } = require('./sessionTracker');
const { scrapeProfile, closeBrowser, resetPrevSeasonCache } = require('./scraper');
const rlStatsApi = require('./rlStatsApi');
const obsServer = require('./obs-server');
const { createNormalMmrConfirmationState, reconcileTrackerMmr } = require('./mmrConfirmation');
const { createMatchLifecycleState, observeMatch, consumePostMatch, destroyMatch } = require('./matchLifecycle');

process.onUpdateSeasons = (seasons) => {
  if (lastData) {
    lastData.prevSeason1 = seasons.prev1;
    lastData.prevSeason2 = seasons.prev2;
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('data-update', lastData);
    obsServer.setData(lastData);
  }
};

const MODES_CACHE_PATH = path.join(__dirname, 'modes-cache.json');
function loadModesCache() {
  try {
    if (fs.existsSync(MODES_CACHE_PATH)) return JSON.parse(fs.readFileSync(MODES_CACHE_PATH, 'utf8'));
  } catch {}
  return null;
}
function saveModesCache(modes) {
  try { fs.writeFileSync(MODES_CACHE_PATH, JSON.stringify(stripRuntimeModeFields(modes), null, 2), 'utf8'); } catch {}
}
function stripRuntimeModeFields(modes) {
  return (Array.isArray(modes) ? modes : []).map(({ mmrDelta, ...mode }) => mode);
}
function withMmrChanges(modes, previousModes) {
  const previousById = new Map((Array.isArray(previousModes) ? previousModes : []).map(mode => [String(mode.id), Number(mode.mmr)]));
  return (Array.isArray(modes) ? modes : []).map(mode => {
    const current = Number(mode.mmr);
    const previous = previousById.get(String(mode.id));
    const mmrDelta = Number.isFinite(current) && Number.isFinite(previous) ? current - previous : null;
    return { ...mode, mmrDelta };
  });
}

function buildResponse(modes, selectedIds, showRecord, session, careerStats, cfg) {
  const selected = modes.filter(m => selectedIds.includes(m.id));
  const format = cfg.twitchCommandFormat || 'modes';
  const showStats = cfg.twitchShowStats || false;
  const statsToShow = cfg.twitchStatsToShow || [];
  const parts = ['🚀'];
  if (format === 'modes' || format === 'both') parts.push(...selected.map(m => `${m.name}: ${m.rank} (${m.mmr})`));
  if ((format === 'stats' || format === 'both') && careerStats && showStats && statsToShow.length > 0) {
    const statsMap = {
      goals: `⚽ ${careerStats.goals} Goles`, shots: `🎯 ${careerStats.shots} Tiros`, saves: `🛡️ ${careerStats.saves} Salvadas`,
      assists: `🤝 ${careerStats.assists} Asistencias`, mvps: `⭐ ${careerStats.mvps} MVPs`, wins: `🏆 ${careerStats.wins} Ganados`,
    };
    parts.push(...statsToShow.filter(k => statsMap[k]).map(k => statsMap[k]));
  }
  if (showRecord) parts.push(`📊 Hoy: ${session.wins} Ganados - ${session.losses} Perdidos`);
  return parts.join(' | ');
}

const DEFAULT_CFG = {
  platform: 'epic', username: '', streamElementsToken: '', channelId: '', commandName: 'rango',
  // Normal tracking is deliberately moderate. Fast checks after a match are handled separately below.
  pollInterval: 30000, selectedModeIds: [10, 11, 13, 28], showRecord: true,
  trackerSyncMode: 'fast', trackerQuietInterval: 360000,
  obsPort: 3030, obsEnabled: true, showPrevSeason1: true, showPrevSeason2: false,
  twitchCommandFormat: 'modes', twitchShowStats: false, twitchStatsToShow: [],
  fastPollEnabled: true,
  // Post-match retry schedule: repeated checks at 2/2, 4/4, 7/7, 12/12, 20/20, 30/30, 45/45,
  // then progressively slower checks up to 5 minutes after the match.
  fastPollDelays: [2000, 2000, 4000, 4000, 7000, 7000, 12000, 12000, 20000, 20000, 30000, 30000, 45000, 45000, 60000, 90000, 120000, 180000, 240000, 300000],
  rlStatsApiHost: '127.0.0.1', rlStatsApiPort: 49123,
};

const TRACKER_HOME_URL = 'https://rocketleague.tracker.network/';
const TRACKER_RECOVERY_COOLDOWN_MS = 5 * 60 * 1000;

function configPath() { return path.join(__dirname, 'config.json'); }
function loadConfig() {
  try {
    const p = configPath();
    if (fs.existsSync(p)) return { ...DEFAULT_CFG, ...JSON.parse(fs.readFileSync(p, 'utf8')) };
  } catch {}
  return { ...DEFAULT_CFG };
}

function normalizeFastPollDelays(cfg) {
  const defaults = DEFAULT_CFG.fastPollDelays;
  const raw = Array.isArray(cfg.fastPollDelays) ? cfg.fastPollDelays : defaults;
  const delays = raw.map(Number).filter(n => Number.isFinite(n) && n >= 0);
  if (!delays.length) return defaults;
  if (delays.length <= 5 && delays.join(',') === '2000,4000,7000,12000,20000') return defaults;
  return delays;
}
function normalizePollInterval(value) {
  // Keep this aligned with the settings UI: 30 seconds to 10 minutes.
  return Math.min(Math.max(Number(value) || DEFAULT_CFG.pollInterval, 30000), 600000);
}
function mergeConfig(cfg) {
  return {
    ...DEFAULT_CFG, ...cfg,
    pollInterval: normalizePollInterval(cfg.pollInterval),
    trackerSyncMode: cfg.trackerSyncMode === 'quiet' ? 'quiet' : 'fast',
    trackerQuietInterval: Math.min(Math.max(Number(cfg.trackerQuietInterval) || DEFAULT_CFG.trackerQuietInterval, 300000), 600000),
    fastPollDelays: normalizeFastPollDelays(cfg),
  };
}
function getFastPollDelays() { return normalizeFastPollDelays(loadConfig()); }
function saveConfig(cfg) { fs.writeFileSync(configPath(), JSON.stringify(mergeConfig(cfg), null, 2), 'utf8'); }

async function applyLiveConfig(cfg) {
  cfg = mergeConfig(cfg);
  if (!lastData) return { applied: false };
  const selectedIds = cfg.selectedModeIds || [10, 11, 13, 28];
  const showRecord = cfg.showRecord !== false;
  lastData = { ...lastData, selectedModeIds: selectedIds, showRecord, showPrevSeason1: cfg.showPrevSeason1 !== false, showPrevSeason2: cfg.showPrevSeason2 === true };
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('data-update', lastData);
  obsServer.setData(lastData);
  if (isTracking && cfg.channelId && cfg.streamElementsToken && lastData.modes) {
    const response = buildResponse(lastData.modes, selectedIds, showRecord, lastData.session || { wins: 0, losses: 0 }, lastData.careerStats, cfg);
    const ok = await updateCommand(cfg.channelId, cfg.commandName, cfg.streamElementsToken, response);
    sendLog(ok ? 'Cambios aplicados al instante.' : 'Cambios aplicados localmente; no se pudo actualizar StreamElements.', ok ? 'success' : 'warn');
    if (ok) lastPublishedResponse = response;
  }
  return { applied: true };
}

let mainWin;
let isTracking = false;
let pollTimer = null;
let pollInProgress = false;
let pollGeneration = 0;
let statsApiConnected = false;
let statsApiEverConnected = false;
let pollImmediatelyAfterCurrent = false;
let manualPollPending = false;
let fastPollTimer = null;
let fastPollGeneration = 0;
let fastPollAttempt = 0;
let lastData = null;
let lastPublishedResponse = null;
let lastMatchEndAt = 0;
let fastPollInProgress = false;
let lastTrackerRecoveryBrowserAt = 0;
let trackerVerificationPending = false;
let quietTrackerInterval = 0;
let quietTrackerController = null;
let quietStartupAt = null;
let lastTrackerPollAt = null;
let trackerRetryAt = 0;
let rlLocalTeamNum = null;
let hasLiveMmrBaseline = false;
let normalMmrCandidates = createNormalMmrConfirmationState();
let matchLifecycle = createMatchLifecycleState();

(function initLastDataFromCache() {
  const cached = loadModesCache();
  if (cached && cached.length > 0) {
    const cachedCfg = mergeConfig(loadConfig());
    lastData = { modes: cached, prevSeason1: null, prevSeason2: null, session: { wins: 0, losses: 0 }, selectedModeIds: cachedCfg.selectedModeIds || [10, 11, 13, 28], showRecord: cachedCfg.showRecord !== false, showPrevSeason1: cachedCfg.showPrevSeason1 !== false, showPrevSeason2: cachedCfg.showPrevSeason2 === true };
  }
}());

function createWindow() {
  mainWin = new BrowserWindow({ width: 920, height: 680, minWidth: 700, minHeight: 540, icon: path.join(__dirname, 'assets', 'rocket.ico'), webPreferences: { preload: path.join(__dirname, 'preload.js'), nodeIntegration: false, contextIsolation: true }, title: '🚀 RL MMR Tracker', backgroundColor: '#0d0d1a', show: false });
  mainWin.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWin.setMenuBarVisibility(false);
  mainWin.once('ready-to-show', () => mainWin.show());
  mainWin.webContents.on('did-finish-load', () => {
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.webContents.send('tracker-state', { running: isTracking });
      if (isTracking && lastData) mainWin.webContents.send('data-update', lastData);
    }
  });
  mainWin.on('closed', () => { isTracking = false; statsApiConnected = false; pollGeneration++; quietTrackerController?.abort(); cancelFastPoll(); if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; } rlStatsApi.stop(); closeBrowser().catch(() => {}); mainWin = null; });
}

function isTrackerAccessError(err) {
  return /Tracker API respondio HTTP (?:403|429)\b/i.test(String(err?.message || err));
}

function openTrackerInDefaultBrowser(successMessage, failurePrefix, type = 'info') {
  shell.openExternal(TRACKER_HOME_URL)
    .then(() => sendLog(successMessage, type))
    .catch(error => sendLog(`${failurePrefix}: ${error.message}`, 'warn'));
}

function openTrackerRecoveryBrowser({ force = false, reason = 'verification' } = {}) {
  const now = Date.now();
  if (quietTrackerInterval || now < trackerRetryAt) return false;
  if (!force && now - lastTrackerRecoveryBrowserAt < TRACKER_RECOVERY_COOLDOWN_MS) return false;
  lastTrackerRecoveryBrowserAt = now;

  const successMessage = reason === 'startup'
    ? 'Tracker.gg se abrió en tu navegador predeterminado para sincronizar la información.'
    : 'Tracker.gg pidió verificación. Se abrió Tracker en tu navegador predeterminado.';
  const failurePrefix = reason === 'startup'
    ? 'No se pudo abrir Tracker para sincronizar la información'
    : 'No se pudo abrir Tracker para la verificación';

  openTrackerInDefaultBrowser(successMessage, failurePrefix, reason === 'startup' ? 'info' : 'warn');
  return true;
}

app.whenReady().then(async () => {
  const cfg = mergeConfig(loadConfig());
  if (cfg.obsEnabled !== false) {
    await obsServer.start(cfg.obsPort || 3030).catch(err => console.warn('[WARN] No se pudo iniciar el servidor OBS:', err.message));
    if (lastData) obsServer.setData(lastData);
  }
  createWindow();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

function sendLog(msg, type = 'info') {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('log', { msg, type, time: new Date().toLocaleTimeString() });
  console.log(`[${type.toUpperCase()}] ${msg}`);
}
global.sendLogToUI = sendLog;

function cancelFastPoll() {
  fastPollGeneration++;
  fastPollAttempt = 0;
  if (fastPollTimer) { clearTimeout(fastPollTimer); fastPollTimer = null; }
  fastPollInProgress = false;
}
function trackerPollWait() {
  const lastActivityAt = Math.max(quietStartupAt ?? -Infinity, lastTrackerPollAt ?? -Infinity);
  const quietNextPollAt = quietTrackerInterval ? lastActivityAt + quietTrackerInterval : 0;
  return Math.max(0, Math.max(trackerRetryAt, quietNextPollAt) - Date.now());
}

function pauseQuietTracker(err) {
  trackerRetryAt = Math.max(trackerRetryAt, Date.now() + quietTrackerInterval, err.retryAt || 0);
  const minutes = Math.ceil((trackerRetryAt - Date.now()) / 60000);
  let reason = 'Tracker.gg denegó la consulta';
  if (err.challenge) reason = 'Tracker.gg pidió una comprobación del navegador';
  else if (err.status === 429) reason = 'Tracker.gg limitó las consultas';
  const mmrStatus = lastData?.modes?.length ? 'Se conserva el último MMR disponible.' : 'Aún no hay MMR disponible.';
  sendLog(`${reason} (HTTP ${err.status}). ${mmrStatus} Próxima consulta en ${minutes} min como mínimo.`, 'warn');
}

function scheduleNormalPoll(delay = null) {
  if (!isTracking || fastPollInProgress || pollTimer) return;
  const interval = delay ?? (quietTrackerInterval ? trackerPollWait() : normalizePollInterval(loadConfig().pollInterval));
  pollTimer = setTimeout(() => {
    pollTimer = null;
    poll(loadConfig(), { reason: 'normal' });
  }, Math.min(interval, 2147483647));
}
function scheduleFastPoll(delayMs, generation, attempt) {
  if (!isTracking || generation !== fastPollGeneration) return;
  if (fastPollTimer) clearTimeout(fastPollTimer);
  fastPollTimer = setTimeout(async () => { fastPollTimer = null; if (!isTracking || generation !== fastPollGeneration) return; await poll(loadConfig(), { reason: 'match-end-fast', generation, attempt }); }, delayMs);
}
function startFastPoll(trigger = 'match-ended') {
  if (!isTracking || quietTrackerInterval || Date.now() < trackerRetryAt) return;
  const cfg = mergeConfig(loadConfig());
  if (cfg.fastPollEnabled === false) return;
  const now = Date.now();
  if (now - lastMatchEndAt < 15000) return;
  lastMatchEndAt = now;
  cancelFastPoll();
  fastPollInProgress = true;
  const generation = fastPollGeneration;
  fastPollAttempt = 0;
  const delays = getFastPollDelays();
  sendLog(
    trigger === 'match-left'
      ? '🚪 Salida de partida detectada. Esperando actualización de Tracker.gg…'
      : '🏁 Fin de partida detectado. Esperando actualización de Tracker.gg…',
    'success'
  );
  if (trackerVerificationPending) {
    trackerVerificationPending = false;
    sendLog('Tracker.gg pidió verificación pendiente. Abriendo Tracker ahora que terminó la partida.', 'warn');
    openTrackerRecoveryBrowser();
  }
  scheduleFastPoll(delays[0], generation, 0);
}

function normalizeName(value) { return String(value || '').trim().toLowerCase(); }
function handleStatsUpdate(data) {
  const cfg = mergeConfig(loadConfig());
  const username = normalizeName(cfg.username);
  if (!username || !data) return;
  const players = Array.isArray(data.Players) ? data.Players : [];
  const local = players.find(p => normalizeName(p.Name) === username || normalizeName(p.PlayerName) === username);
  if (local && Number.isInteger(local.TeamNum)) rlLocalTeamNum = local.TeamNum;
}

async function publishImmediateMatchResult(result) {
  if (!isTracking || !result) return;
  const cfg = mergeConfig(loadConfig());
  const sessionData = recordMatchResult(result);
  if (!lastData || !Array.isArray(lastData.modes)) {
    sendLog('Resultado detectado, pero todavía no hay datos de Tracker.gg para publicar el comando.', 'warn');
    return;
  }
  lastData = { ...lastData, session: sessionData };
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('data-update', lastData);
  obsServer.setData(lastData);
  const response = buildResponse(lastData.modes, cfg.selectedModeIds || [10, 11, 13, 28], cfg.showRecord !== false, sessionData, lastData.careerStats, cfg);
  if (response === lastPublishedResponse) return;
  sendLog('📡 Publicando resultado en StreamElements...', 'info');
  const ok = await updateCommand(cfg.channelId, cfg.commandName, cfg.streamElementsToken, response);
  sendLog(ok ? '✅ Resultado Ganado/Perdido actualizado en StreamElements.' : '⚠️ Resultado detectado, pero no se pudo actualizar StreamElements.', ok ? 'success' : 'warn');
  if (ok) lastPublishedResponse = response;
}

function onStatsApiEvent({ event, data }) {
  const normalized = String(event || '').toLowerCase();
  if (normalized === 'updatestate') { handleStatsUpdate(data); return; }
  if (normalized === 'matchcreated' || normalized === 'matchinitialized' || normalized === 'roundstarted') {
    observeMatch(matchLifecycle, data);
    return;
  }
  if (normalized === 'matchdestroyed') {
    if (destroyMatch(matchLifecycle, data)) startFastPoll('match-left');
    return;
  }
  if (normalized !== 'matchended') return;
  observeMatch(matchLifecycle, data);
  if (!consumePostMatch(matchLifecycle, data)) return;
  startFastPoll('match-ended');
  const winnerTeamNum = Number(data?.WinnerTeamNum);
  if (!Number.isInteger(winnerTeamNum) || !Number.isInteger(rlLocalTeamNum)) return;
  const result = winnerTeamNum === rlLocalTeamNum ? 'win' : 'loss';
  publishImmediateMatchResult(result).catch(err => sendLog(`Error publicando resultado inmediato: ${err.message}`, 'error'));
}

ipcMain.handle('load-config', () => mergeConfig(loadConfig()));
ipcMain.handle('save-config', async (_e, cfg) => {
  const oldCfg = mergeConfig(loadConfig());
  cfg = mergeConfig({ ...oldCfg, ...cfg });
  saveConfig(cfg);
  const newPort = cfg.obsPort || 3030;
  const oldPort = oldCfg.obsPort || 3030;
  if (cfg.obsEnabled !== false) {
    if (newPort !== oldPort || !obsServer.isRunning()) { await obsServer.stop(); await obsServer.start(newPort).catch(err => console.warn('[WARN] No se pudo reiniciar el servidor OBS:', err.message)); if (lastData) obsServer.setData(lastData); }
  } else if (obsServer.isRunning()) await obsServer.stop();
  await applyLiveConfig(cfg);
  return true;
});
ipcMain.handle('test-connection', async (_e, { channelId, streamElementsToken, commandName }) => testStreamElementsConnection(channelId, commandName, streamElementsToken));
ipcMain.handle('start-tracker', async () => {
  if (isTracking) return true;
  isTracking = true;
  const generation = ++pollGeneration;
  const cfg = mergeConfig(loadConfig());
  if (!cfg.username || !cfg.streamElementsToken || !cfg.channelId) { isTracking = false; sendLog('Completa la configuración antes de iniciar.', 'error'); if (mainWin) mainWin.webContents.send('tracker-state', { running: false }); return false; }
  sendLog('Probando conexión con StreamElements...', 'info');
  const ok = await testStreamElementsConnection(cfg.channelId, cfg.commandName, cfg.streamElementsToken);
  if (!isTracking || generation !== pollGeneration) return false;
  if (!ok) { isTracking = false; sendLog('No se pudo conectar con StreamElements. Verifica el token y el Channel ID.', 'error'); if (mainWin) mainWin.webContents.send('tracker-state', { running: false }); return false; }
  sendLog('Conexión con StreamElements verificada.', 'success');
  quietTrackerInterval = cfg.trackerSyncMode === 'quiet' ? cfg.trackerQuietInterval : 0;
  quietTrackerController = quietTrackerInterval ? new AbortController() : null;
  if (quietTrackerInterval) {
    if (quietStartupAt === null) {
      quietStartupAt = Date.now();
      openTrackerInDefaultBrowser(
        'Tracker.gg se abrió una vez. Si pide verificación, complétala en el navegador.',
        'No se pudo abrir Tracker.gg para la comprobación inicial'
      );
    }
    const minutes = new Intl.NumberFormat('es', { maximumFractionDigits: 2 }).format(quietTrackerInterval / 60000);
    sendLog(`Modo de apertura única. Intervalo del perfil de MMR en segundo plano: ${minutes} min.`, 'info');
  } else {
    openTrackerRecoveryBrowser({ force: true, reason: 'startup' });
  }
  if (mainWin) mainWin.webContents.send('tracker-state', { running: true });
  resetPrevSeasonCache(); lastPublishedResponse = null; matchLifecycle = createMatchLifecycleState(); normalMmrCandidates = createNormalMmrConfirmationState(); rlLocalTeamNum = null; trackerVerificationPending = false; cancelFastPoll();
  hasLiveMmrBaseline = false;
  statsApiConnected = false;
  statsApiEverConnected = false;
  pollImmediatelyAfterCurrent = false;
  manualPollPending = false;
  if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
  rlStatsApi.start({ host: cfg.rlStatsApiHost || '127.0.0.1', port: cfg.rlStatsApiPort || 49123 });
  sendLog('Detector de fin de partida iniciado.', 'info');
  poll(cfg, { reason: 'startup' });
  return true;
});
ipcMain.handle('get-status', () => ({ running: isTracking, data: lastData, fastPoll: fastPollInProgress, statsApiConnected: rlStatsApi.isConnected() }));
ipcMain.handle('get-modes-cache', () => loadModesCache());
ipcMain.handle('get-obs-info', () => ({ port: obsServer.getPort() || (loadConfig().obsPort || 3030), running: obsServer.isRunning() }));
ipcMain.handle('force-poll', () => { if (!isTracking || quietTrackerInterval) return false; if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; } if (pollInProgress) manualPollPending = true; else setImmediate(() => poll(loadConfig(), { reason: 'manual' })); return true; });
ipcMain.handle('stop-tracker', () => { isTracking = false; statsApiConnected = false; pollGeneration++; quietTrackerController?.abort(); pollImmediatelyAfterCurrent = false; manualPollPending = false; trackerVerificationPending = false; normalMmrCandidates = createNormalMmrConfirmationState(); matchLifecycle = createMatchLifecycleState(); cancelFastPoll(); if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; } rlStatsApi.stop(); closeBrowser().catch(() => {}); sendLog('Tracker detenido.', 'info'); if (mainWin) mainWin.webContents.send('tracker-state', { running: false }); return true; });

async function poll(cfg, meta = {}) {
  if (!isTracking) return null;
  if (pollInProgress) {
    if (meta.reason === 'match-end-fast' && meta.generation === fastPollGeneration) {
      scheduleFastPoll(250, meta.generation, meta.attempt);
    }
    return null;
  }
  const isFast = meta.reason === 'match-end-fast';
  if (!isFast && fastPollInProgress) return null;
  const wait = trackerPollWait();
  if (wait > 0) {
    if (isFast) cancelFastPoll();
    scheduleNormalPoll(wait);
    return null;
  }
  pollInProgress = true;
  const generation = pollGeneration;
  const quiet = quietTrackerInterval > 0;
  lastTrackerPollAt = Date.now();
  try {
    const scraped = await scrapeProfile(cfg.platform, cfg.username, {
      quiet,
      signal: quietTrackerController?.signal,
      onAccessError: err => {
        if (isTracking && generation === pollGeneration) pauseQuietTracker(err);
      },
    });
    if (!isTracking || generation !== pollGeneration) return null;
    const acceptedMmr = reconcileTrackerMmr(scraped.modes, lastData?.modes, {
      allowChanges: isFast || !hasLiveMmrBaseline,
      candidates: normalMmrCandidates,
    });
    const modes = withMmrChanges(acceptedMmr.modes, lastData?.modes);
    hasLiveMmrBaseline = true;
    const careerStats = scraped.careerStats;
    const sessionData = updateSession(modes, {
      countResults: quiet || isFast || !statsApiConnected || !matchLifecycle.activeMatchSeen,
      inferResults: !quiet,
    });
    if (sessionData.events?.length) for (const ev of sessionData.events) sendLog(ev.msg, ev.type);
    if (!isFast && acceptedMmr.confirmed.length) {
      const changes = acceptedMmr.confirmed.map(change => `${change.name}: ${change.from} → ${change.to}`).join(' | ');
      sendLog(`MMR sincronizado con Tracker.gg tras confirmar dos lecturas: ${changes}`, 'success');
    }
    const selectedIds = cfg.selectedModeIds || [10, 11, 13, 28];
    const showRecord = cfg.showRecord !== false;
    const response = buildResponse(modes, selectedIds, showRecord, sessionData, careerStats, cfg);
    saveModesCache(modes);
    lastData = { modes, careerStats, prevSeason1: scraped.prevSeason1, prevSeason2: scraped.prevSeason2, session: sessionData, selectedModeIds: selectedIds, showRecord, showPrevSeason1: cfg.showPrevSeason1 !== false, showPrevSeason2: cfg.showPrevSeason2 === true };
    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('data-update', lastData);
    obsServer.setData(lastData);
    const changed = response !== lastPublishedResponse;
    if (changed) {
      sendLog(response, 'update');
      const seOk = await updateCommand(cfg.channelId, cfg.commandName, cfg.streamElementsToken, response);
      sendLog(seOk ? 'Comando actualizado en StreamElements.' : 'No se pudo actualizar StreamElements.', seOk ? 'success' : 'warn');
      if (seOk) lastPublishedResponse = response;
      if (isFast) { fastPollInProgress = false; if (fastPollTimer) { clearTimeout(fastPollTimer); fastPollTimer = null; } sendLog('✅ MMR actualizado. Vigilancia post-partida completada.', 'success'); }
    } else if (isFast) {
      const delays = getFastPollDelays();
      const nextAttempt = Number(meta.attempt || 0) + 1;
      if (delays[nextAttempt] != null && meta.generation === fastPollGeneration) {
        fastPollAttempt = nextAttempt;
        sendLog(`⏳ Tracker.gg todavía no actualiza el MMR. Próximo intento en ${delays[nextAttempt] / 1000} s.`, 'info');
        scheduleFastPoll(delays[nextAttempt], meta.generation, nextAttempt);
      } else { fastPollInProgress = false; sendLog('Fin de vigilancia post-partida: Tracker.gg todavía no publicó un MMR nuevo antes de agotar los reintentos.', 'warn'); }
    }
  } catch (err) {
    if (!isTracking || generation !== pollGeneration) return null;
    if (quiet && (err.challenge || err.status === 403 || err.status === 429)) {
      pauseQuietTracker(err);
      return null;
    }
    const accessError = isTrackerAccessError(err);
    if (accessError) {
      if (isFast) openTrackerRecoveryBrowser();
      else if (!trackerVerificationPending) {
        trackerVerificationPending = true;
        sendLog('Tracker.gg pidió verificación. Se abrirá cuando termine la partida.', 'warn');
      }
    }
    if (isFast) {
      const delays = getFastPollDelays();
      const nextAttempt = Number(meta.attempt || 0) + 1;
      if (delays[nextAttempt] != null && meta.generation === fastPollGeneration) { fastPollAttempt = nextAttempt; sendLog(`⚠️ Error de Tracker.gg durante la vigilancia post-partida. Próximo intento en ${delays[nextAttempt] / 1000} s.`, 'warn'); scheduleFastPoll(delays[nextAttempt], meta.generation, nextAttempt); } else { fastPollInProgress = false; sendLog(`Finalizó la vigilancia post-partida por un error de Tracker.gg: ${err.message}`, 'error'); }
    } else if (!accessError) sendLog(err.message, 'error');
  } finally {
    pollInProgress = false;
    if (isTracking && !fastPollInProgress) {
      if (pollImmediatelyAfterCurrent) {
        pollImmediatelyAfterCurrent = false;
        manualPollPending = false;
        setImmediate(() => poll(loadConfig(), { reason: 'normal' }));
      } else if (manualPollPending) {
        manualPollPending = false;
        setImmediate(() => poll(loadConfig(), { reason: 'manual' }));
      } else scheduleNormalPoll();
    }
  }
}

rlStatsApi.on('connected', () => {
  statsApiConnected = true;
  if (!isTracking) return;
  sendLog(quietTrackerInterval ? '✅ Rocket League Stats API conectada. Detección local de resultados activa.' : statsApiEverConnected ? '✅ Rocket League Stats API conectada. Consultas reanudadas.' : 'Rocket League Stats API conectada. Polling de Tracker.gg iniciado.', 'success');
  statsApiEverConnected = true;
  if (quietTrackerInterval) return;
  if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
  if (pollInProgress) pollImmediatelyAfterCurrent = true;
  poll(loadConfig(), { reason: 'normal' });
});
rlStatsApi.on('disconnected', () => {
  const wasConnected = statsApiConnected;
  statsApiConnected = false;
  if (!isTracking || !wasConnected) return;
  sendLog('⚠ Rocket League desconectado. Tracker.gg seguirá sincronizando; los resultados inmediatos se reanudarán al volver al juego.', 'warn');
});
rlStatsApi.on('error', err => { if (err.code !== 'ECONNREFUSED' && err.code !== 'ECONNRESET') sendLog(`Stats API: ${err.message}`, 'warn'); });
rlStatsApi.on('*', onStatsApiEvent);

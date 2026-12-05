const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { app, BrowserWindow, session, shell } = require('electron');

const DEV_URL = process.env.ELECTRON_START_URL || '';
const RAW_BACKEND_URL = (process.env.AI_BACKEND_URL || 'http://localhost:5000').replace(/\/+$/, '');
const API_BASE_URL = RAW_BACKEND_URL.endsWith('/api')
  ? RAW_BACKEND_URL
  : `${RAW_BACKEND_URL}/api`;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

let staticServer = null;
let mainWindow = null;

function resolveRendererDir() {
  const packagedDir = path.join(__dirname, 'renderer');
  if (fs.existsSync(path.join(packagedDir, 'index.html'))) {
    return packagedDir;
  }
  return path.resolve(__dirname, '../client/dist');
}

function startLoopbackRendererServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        let relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');
        if (!relPath || relPath === 'app' || relPath.startsWith('app/')) {
          relPath = 'index.html';
        }
        const candidate = path.resolve(rootDir, relPath);
        const safePath = candidate.startsWith(rootDir) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
          ? candidate
          : path.join(rootDir, 'index.html');
        const ext = path.extname(safePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        fs.createReadStream(safePath).pipe(res);
      } catch {
        res.writeHead(500);
        res.end('Renderer asset error');
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/app` });
    });
  });
}

function isSafeHttpsUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function configurePermissions(allowedOrigin) {
  const allowedPermissions = new Set(['media', 'audioCapture', 'mediaKeySystem', 'notifications']);

  session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    if (!allowedPermissions.has(permission)) return false;
    return !requestingOrigin || requestingOrigin.startsWith(allowedOrigin);
  });

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const currentUrl = webContents?.getURL() || '';
    const isTrustedOrigin = currentUrl.startsWith(allowedOrigin);
    callback(isTrustedOrigin && allowedPermissions.has(permission));
  });
}

async function createWindow() {
  let loadUrl = DEV_URL;
  let allowedOrigin = '';

  if (loadUrl) {
    allowedOrigin = new URL(loadUrl).origin;
  } else {
    const rendererDir = resolveRendererDir();
    const started = await startLoopbackRendererServer(rendererDir);
    staticServer = started.server;
    loadUrl = started.url;
    allowedOrigin = new URL(loadUrl).origin;
  }

  configurePermissions(allowedOrigin);

  const iconPath = path.join(__dirname, 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 820,
    minWidth: 420,
    minHeight: 680,
    backgroundColor: '#000000',
    title: 'AI Anime Friend',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: [`--ai-api-base=${API_BASE_URL}`],
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeHttpsUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(allowedOrigin)) {
      event.preventDefault();
      if (isSafeHttpsUrl(targetUrl)) {
        shell.openExternal(targetUrl);
      }
    }
  });

  if (process.env.ELECTRON_SMOKE_TEST === '1') {
    mainWindow.webContents.once('did-finish-load', async () => {
      try {
        const check = await mainWindow.webContents.executeJavaScript(
          'JSON.stringify({ title: document.title, isElectron: !!window.desktopApp?.isElectron, rootChildren: document.getElementById("root")?.childElementCount || 0 })'
        );
        console.log('[Electron Smoke Test] Loaded:', check);
      } finally {
        app.quit();
      }
    });
  }

  await mainWindow.loadURL(loadUrl);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(createWindow);

  app.on('window-all-closed', () => {
    if (staticServer) {
      staticServer.close();
      staticServer = null;
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
}

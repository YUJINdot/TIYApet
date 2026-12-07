const { app, BrowserWindow, ipcMain, screen, Tray, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

// ===== 完全本地 + 不碰个人文件 =====
// 把 Electron 自身缓存/用户数据锁在程序所在文件夹内，绝不写入 %APPDATA% 等个人目录
const appDir = path.dirname(app.getPath('exe'));
app.setPath('userData', path.join(appDir, 'pet-runtime'));

// 彻底禁用磁盘缓存：本程序纯本地、无网络，不需要任何缓存文件。
// 这样既不产生缓存锁竞争（异常退出后也能再次启动），也进一步减少写盘。
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
// 启动时清掉上次异常退出残留的缓存锁文件（DIPS-wal 等），保证下次一定能启动
try {
  const rt = path.join(appDir, 'pet-runtime');
  if (fs.existsSync(rt)) {
    for (const name of fs.readdirSync(rt)) {
      if (/^(DIPS|Cache|Code Cache|GPUCache|DawnGraphiteCache|DawnWebGPUCache)/.test(name)) {
        const p = path.join(rt, name);
        fs.rmSync(p, { recursive: true, force: true });
      }
    }
  }
} catch (_) {}

// 禁止渲染进程导航到外部地址或打开新窗口（无外链，纯本地）
app.on('web-contents-created', (event, contents) => {
  contents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});

let win = null;
let tray = null;
let interactive = false;

function createWindow() {
  const wa = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    x: wa.x, y: wa.y, width: wa.width, height: wa.height,
    transparent: true, frame: false, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, hasShadow: false, show: false,
    webPreferences: {
      nodeIntegration: false,   // 渲染进程无 Node 权限，无法访问文件系统
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
      devTools: false,
      spellcheck: false
    }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });   // 默认全透明穿透
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => { win.show(); win.focus(); });

  // 页面报告鼠标是否落在人物上：落在上面才接收交互，否则穿透
  ipcMain.on('pet-interactive', (evt, on) => {
    if (!win || on === interactive) return;
    interactive = on;
    win.setIgnoreMouseEvents(!on, { forward: true });
  });
  ipcMain.on('pet-quit', () => app.quit());
}

function createTray() {
  // 图标放 asar 外（resources 目录），Tray 无法直接读 asar 内文件
  const iconPath = fs.existsSync(path.join(appDir, 'icon.ico'))
    ? path.join(appDir, 'icon.ico')
    : path.join(process.resourcesPath, 'icon.ico');
  tray = new Tray(iconPath);
  tray.setToolTip('缇雅桌宠 - 右键退出');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '显示缇雅', click: () => { if (win) { win.show(); win.focus(); } } },
    { type: 'separator' },
    { label: '退出', click: () => app.quit() }
  ]));
  tray.on('double-click', () => { if (win) { win.show(); win.focus(); } });
}

// 单实例锁：必须在 whenReady 之前
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
  app.whenReady().then(() => {
    createWindow();
    createTray();
  });
}

app.on('window-all-closed', () => app.quit());

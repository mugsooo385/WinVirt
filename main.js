const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');

const active = new Map();
const appRoot = app.isPackaged ? path.join(process.resourcesPath, 'app') : __dirname;
const engineRoot = path.join(appRoot, 'engine');
const dataRoot = path.join(app.getPath('userData'), 'machines');
const settingsFile = path.join(app.getPath('userData'), 'settings.json');
let mainWindow;

function ensureDataRoot() {
  fs.mkdirSync(dataRoot, { recursive: true });
}

function readSettings() {
  try { return JSON.parse(fs.readFileSync(settingsFile, 'utf8')); }
  catch (_) { return {}; }
}

function writeSettings(settings) {
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2));
}
function resolveEngineDir() {
  const settings = readSettings();
  const defaultSystem = settings.qemuSystem || path.join(engineRoot, 'qemu-system-x86_64.exe');
  const root = path.dirname(defaultSystem);
  const image = settings.qemuImg || path.join(root, 'qemu-img.exe');
  const shareNested = path.join(root, 'share', 'qemu');
  const shareFlat = path.join(root, 'share');
  const share = fs.existsSync(shareNested) ? shareNested : (fs.existsSync(shareFlat) ? shareFlat : root);
  return { root, defaultSystem, image, share };
}

function resolveVmBinary(vm) {
  const dir = resolveEngineDir();
  if (vm.qemuPath && fs.existsSync(vm.qemuPath)) {
    const customRoot = path.dirname(vm.qemuPath);
    const shareNested = path.join(customRoot, 'share', 'qemu');
    const shareFlat = path.join(customRoot, 'share');
    const share = fs.existsSync(shareNested) ? shareNested : (fs.existsSync(shareFlat) ? shareFlat : customRoot);
    return { system: vm.qemuPath, root: customRoot, share };
  }
  const binName = vm.qemuBin || 'qemu-system-x86_64.exe';
  const candidate = path.join(dir.root, binName);
  if (fs.existsSync(candidate)) {
    return { system: candidate, root: dir.root, share: dir.share };
  }
  return { system: dir.defaultSystem, root: dir.root, share: dir.share };
}

function vmDirectory(id) {
  if (!/^[a-z0-9-]{1,80}$/i.test(id)) throw new Error('Invalid machine ID.');
  const folder = path.resolve(dataRoot, id);
  if (!folder.startsWith(path.resolve(dataRoot) + path.sep)) throw new Error('Invalid machine path.');
  return folder;
}

function readMachine(id) {
  const folder = vmDirectory(id);
  return JSON.parse(fs.readFileSync(path.join(folder, 'machine.json'), 'utf8'));
}

function writeMachine(vm) {
  const folder = vmDirectory(vm.id);
  fs.writeFileSync(path.join(folder, 'machine.json'), JSON.stringify(vm, null, 2));
}
function listAvailableBinaries() {
  const dir = resolveEngineDir();
  if (!fs.existsSync(dir.root)) return [];
  return fs.readdirSync(dir.root)
    .filter((f) => /^qemu-system-.*\.exe$/i.test(f) && !/w\.exe$/i.test(f))
    .sort();
}

function getEngineStatus() {
  const dir = resolveEngineDir();
  return {
    ready: fs.existsSync(dir.defaultSystem) && fs.existsSync(dir.image),
    system: dir.defaultSystem,
    image: dir.image,
    bundled: dir.defaultSystem.indexOf(engineRoot) === 0,
    binaries: listAvailableBinaries()
  };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 940,
    minHeight: 640,
    backgroundColor: '#08111f',
    title: 'WinVirt',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(appRoot, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.loadFile(path.join(appRoot, 'index.html'));
}

app.whenReady().then(() => {
  ensureDataRoot();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('app-info', () => ({
  version: app.getVersion(),
  platform: process.platform,
  hostRamGb: Math.round(os.totalmem() / (1024 * 1024 * 1024)),
  cpuCount: os.cpus().length,
  engine: getEngineStatus()
}));

ipcMain.handle('list-machines', () => {
  ensureDataRoot();
  return fs.readdirSync(dataRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      try {
        const vm = readMachine(entry.name);
        const child = active.get(vm.id);
        return { ...vm, running: !!child && child.exitCode === null && child.signalCode === null };
      } catch (_) { return null; }
    })
    .filter(Boolean)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
});
ipcMain.handle('choose-iso', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose an installation ISO or disk image',
    properties: ['openFile'],
    filters: [{ name: 'Disc images', extensions: ['iso', 'img', 'raw', 'qcow2'] }, { name: 'All files', extensions: ['*'] }]
  });
  return result.canceled ? '' : result.filePaths;
});

ipcMain.handle('choose-qemu', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose default qemu-system-*.exe',
    properties: ['openFile'],
    filters: [{ name: 'QEMU system emulator', extensions: ['exe'] }]
  });
  if (result.canceled) return getEngineStatus();
  const system = result.filePaths;
  const image = path.join(path.dirname(system), 'qemu-img.exe');
  if (!/^qemu-system-.*\.exe$/i.test(path.basename(system)) || !fs.existsSync(image)) {
    throw new Error('Select a qemu-system-*.exe from a QEMU folder that also contains qemu-img.exe.');
  }
  writeSettings({ ...readSettings(), qemuSystem: system, qemuImg: image });
  return getEngineStatus();
});

ipcMain.handle('create-machine', async (_, input) => {
  const name = String(input.name || '').trim();
  const memoryMb = Number(input.memoryMb);
  const cpuCount = Number(input.cpuCount);
  const diskGb = Number(input.diskGb);
  const isoPath = String(input.isoPath || '').trim();
  const qemuBin = String(input.qemuBin || 'qemu-system-x86_64.exe').trim();
  const machineType = String(input.machineType || 'q35').trim();

  if (name.length < 1 || name.length > 48 || /[\\/:*?"<>|]/.test(name)) throw new Error('Use a name up to 48 characters without \\/:*?"<>|.');
  if (!Number.isInteger(memoryMb) || memoryMb < 16 || memoryMb > 65536) throw new Error('Memory must be between 16 MB and 65536 MB.');
  if (!Number.isInteger(cpuCount) || cpuCount < 1 || cpuCount > Math.min(64, os.cpus().length)) throw new Error('Choose a CPU count available on this computer.');
  if (!Number.isInteger(diskGb) || diskGb < 1 || diskGb > 2000) throw new Error('Disk size must be between 1 GB and 2000 GB.');
  if (isoPath && !fs.existsSync(isoPath)) throw new Error('The selected ISO could not be found.');
  const engine = getEngineStatus();
  if (!engine.ready) throw new Error('The QEMU engine is missing. Add the path to a QEMU installation in Settings.');

  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) + '-' + Date.now().toString(36);
  const folder = vmDirectory(id);
  fs.mkdirSync(folder, { recursive: true });
  const diskPath = path.join(folder, 'disk.qcow2');
  await new Promise((resolve, reject) => {
    execFile(engine.image, ['create', '-f', 'qcow2', diskPath, diskGb + 'G'], { windowsHide: true }, (error, stdout, stderr) => {
      if (error) reject(new Error('Could not create the virtual disk: ' + (stderr || error.message)));
      else resolve();
    });
  });
  const machine = {
    id,
    name,
    guest: String(input.guest || 'Other').slice(0, 32),
    memoryMb,
    cpuCount,
    diskGb,
    diskPath,
    isoPath,
    qemuBin,
    machineType,
    accel: String(input.accel || 'whpx:tcg').trim(),
    createdAt: new Date().toISOString()
  };
  writeMachine(machine);
  return machine;
});
function buildQemuArgs(vm, shareDir) {
  const binLower = (vm.qemuBin || 'qemu-system-x86_64.exe').toLowerCase();
  const machLower = (vm.machineType || 'q35').toLowerCase();
  const isPpc = binLower.includes('ppc') || machLower === 'mac99' || machLower === 'g3beige';
  const safeDisk = vm.diskPath.replace(/\\/g, '/').replace(/,/g, ',,');

  if (isPpc) {
    const args = [
      '-name', vm.name,
      '-M', machLower || 'mac99',
      '-m', String(Math.min(vm.memoryMb, 2048)),
      '-L', shareDir,
      '-drive', 'file=' + safeDisk + ',format=qcow2,media=disk',
      '-boot', 'd',
      '-g', '1024x768x32',
      '-usb',
      '-device', 'usb-mouse',
      '-device', 'usb-kbd',
      '-serial', 'none',
      '-monitor', 'stdio'
    ];
    if (vm.isoPath && fs.existsSync(vm.isoPath)) {
      args.push('-drive', 'file=' + vm.isoPath.replace(/\\/g, '/').replace(/,/g, ',,') + ',format=raw,media=cdrom');
    }
    return args;
  }

  // Hyper-V (whpx) with automatic fallback to hax and tcg
  const accelMode = vm.accel || 'whpx:hax:tcg';
  const board = machLower === 'mac99' || machLower === 'g3beige' ? 'q35' : (machLower || 'q35');
  const args = [
    '-name', vm.name,
    '-machine', board + ',accel=' + accelMode + ',kernel-irqchip=off',
    '-cpu', 'max',
    '-m', String(vm.memoryMb),
    '-smp', String(vm.cpuCount),
    '-L', shareDir,
    '-drive', 'file=' + safeDisk + ',if=ide,format=qcow2',
    '-boot', 'order=dc',
    '-vga', 'std',
    '-rtc', 'base=localtime',
    '-netdev', 'user,id=net0',
    '-device', 'e1000,netdev=net0',
    '-usb',
    '-device', 'usb-tablet',
    '-serial', 'none',
    '-monitor', 'stdio'
  ];
  if (vm.isoPath && fs.existsSync(vm.isoPath)) {
    if (vm.isoPath.toLowerCase().endsWith('.img')) {
      args.push('-fda', vm.isoPath);
    } else {
      args.push('-cdrom', vm.isoPath);
    }
  }
  return args;
}

ipcMain.handle('start-machine', async (_, id) => {
  const vm = readMachine(id);
  const current = active.get(id);
  if (current && current.exitCode === null && current.signalCode === null) return { started: true };
  const resolved = resolveVmBinary(vm);
  if (!fs.existsSync(resolved.system)) throw new Error('QEMU binary not found: ' + resolved.system);
  const logPath = path.join(vmDirectory(id), 'qemu.log');
  try { fs.writeFileSync(logPath, '[WinVirt] Starting ' + resolved.system + '\n'); } catch (_) {}

  const args = buildQemuArgs(vm, resolved.share);
  const child = spawn(resolved.system, args, { cwd: resolved.root, windowsHide: false, stdio: ['pipe', 'pipe', 'pipe'] });
  active.set(id, child);
  child.stdout.on('data', (data) => {
    try { fs.appendFileSync(logPath, data); } catch (_) {}
  });
  child.stderr.on('data', (data) => {
    try { fs.appendFileSync(logPath, data); } catch (_) {}
  });
  child.on('exit', (code) => {
    try { fs.appendFileSync(logPath, '\n[WinVirt] QEMU exited with code ' + code + '\n'); } catch (_) {}
    if (active.get(id) === child) active.delete(id);
  });
  child.on('error', () => { if (active.get(id) === child) active.delete(id); });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, 900);
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(new Error('QEMU failed to start: ' + error.message));
    });
    child.once('exit', (code) => {
      if (code !== null && code !== 0) {
        clearTimeout(timer);
        let detail = '';
        try { detail = fs.readFileSync(logPath, 'utf8').trim(); } catch (_) {}
        reject(new Error(detail || 'QEMU exited immediately with code ' + code));
      }
    });
  });
  return { started: true };
});

ipcMain.handle('stop-machine', async (_, id) => {
  const child = active.get(id);
  if (!child || child.exitCode !== null || child.signalCode !== null) return { stopped: true };
  try { child.stdin.write('system_powerdown\n'); }
  catch (_) { child.kill(); }
  return { stopped: true, message: 'Requested a guest shutdown. If the guest ignores it, stop QEMU from Task Manager.' };
});

ipcMain.handle('open-machine-folder', async (_, id) => {
  const folder = vmDirectory(id);
  await shell.openPath(folder);
  return true;
});

ipcMain.handle('update-machine-engine', async (_, id, updates) => {
  const vm = readMachine(id);
  if (updates.qemuBin !== undefined) vm.qemuBin = String(updates.qemuBin).trim();
  if (updates.machineType !== undefined) vm.machineType = String(updates.machineType).trim();
  if (updates.qemuPath !== undefined) vm.qemuPath = String(updates.qemuPath).trim();
  if (updates.accel !== undefined) vm.accel = String(updates.accel).trim();
  if (updates.memoryMb !== undefined && Number(updates.memoryMb) >= 16) {
    vm.memoryMb = Number(updates.memoryMb);
  }
  writeMachine(vm);
  return vm;
});

ipcMain.handle('choose-vm-qemu', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose QEMU executable for this VM',
    properties: ['openFile'],
    filters: [{ name: 'QEMU system emulator', extensions: ['exe'] }]
  });
  return result.canceled ? '' : result.filePaths;
});

ipcMain.handle('kol-command', async (_, id, cmd) => {
  const folder = vmDirectory(id);
  const logPath = path.join(folder, 'qemu.log');
  const vm = readMachine(id);
  const cleanCmd = String(cmd || '').trim();

  if (cleanCmd === 'clear') {
    fs.writeFileSync(logPath, '');
    return '';
  }
  if (cleanCmd.startsWith('set-accel ')) {
    vm.accel = cleanCmd.slice(10).trim();
    writeMachine(vm);
    fs.appendFileSync(logPath, '[Kol] Accelerator set to ' + vm.accel + '\n');
  } else if (cleanCmd.startsWith('set-board ')) {
    vm.machineType = cleanCmd.slice(10).trim();
    writeMachine(vm);
    fs.appendFileSync(logPath, '[Kol] Machine board set to ' + vm.machineType + '\n');
  } else if (cleanCmd === 'eject-iso') {
    vm.isoPath = '';
    writeMachine(vm);
    fs.appendFileSync(logPath, '[Kol] Ejected ISO/Floppy image.\n');
  } else if (cleanCmd) {
    const child = active.get(id);
    if (child && child.exitCode === null && child.stdin.writable) {
      fs.appendFileSync(logPath, '> ' + cleanCmd + '\n');
      child.stdin.write(cleanCmd + '\n');
    } else {
      fs.appendFileSync(logPath, '[Kol] VM is powered off. Commands: set-accel <whpx|tcg>, set-board <q35|pc|mac99>, eject-iso, clear\n');
    }
  }
  try { return fs.readFileSync(logPath, 'utf8'); }
  catch (_) { return '[Kol] No log output yet.'; }
});

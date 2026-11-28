const grid = document.getElementById('machine-grid');
const emptyState = document.getElementById('empty-state');
const createDialog = document.getElementById('create-dialog');
const settingsDialog = document.getElementById('settings-dialog');
const toast = document.getElementById('toast');
let hostInfo;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function iconFor(guest) {
  if (/windows/i.test(guest)) return '⊞';
  if (/linux/i.test(guest)) return '◈';
  if (/bsd/i.test(guest)) return '◉';
  return '▧';
}

function renderMachines(machines) {
  grid.innerHTML = machines.map((vm) => '<article class="vm-card"><div class="vm-card-top"><div class="guest-icon">' + iconFor(vm.guest) + '</div><span class="status ' + (vm.running ? 'running' : '') + '">' + (vm.running ? 'Running' : 'Powered off') + '</span></div><h4>' + escapeHtml(vm.name) + '</h4><div class="vm-meta"><span>' + escapeHtml(vm.guest) + '</span><span>' + vm.memoryMb + ' MB RAM</span><span>' + vm.cpuCount + ' CPU</span></div><div class="vm-card-actions"><button class="primary" data-action="' + (vm.running ? 'stop' : 'start') + '" data-id="' + escapeHtml(vm.id) + '">' + (vm.running ? 'Shut down' : 'Start VM') + '</button><button class="secondary" data-action="folder" data-id="' + escapeHtml(vm.id) + '">Open folder</button></div></article>').join('');
  document.getElementById('machine-count').textContent = machines.length + (machines.length === 1 ? ' machine' : ' machines');
  emptyState.hidden = machines.length > 0;
}

async function refresh() {
  try {
    hostInfo = await window.winvirt.info();
    const dot = document.getElementById('engine-dot');
    dot.classList.toggle('ready', hostInfo.engine.ready);
    document.getElementById('engine-label').textContent = hostInfo.engine.ready ? 'QEMU is ready' : 'QEMU not found';
    document.getElementById('engine-subtitle').textContent = hostInfo.engine.bundled ? 'Bundled software emulator' : 'Choose an engine in Settings';
    document.getElementById('app-version').textContent = 'v' + hostInfo.version;
    document.getElementById('vm-memory').max = String(Math.min(65536, Math.max(1024, hostInfo.hostRamGb * 1024)));
    document.getElementById('vm-memory').value = String(Math.min(4096, Math.max(1024, hostInfo.hostRamGb * 512)));
    document.getElementById('vm-cpus').max = String(Math.min(64, hostInfo.cpuCount));
    document.getElementById('vm-cpus').value = String(Math.min(4, hostInfo.cpuCount));
    document.getElementById('qemu-path').textContent = hostInfo.engine.ready ? hostInfo.engine.system : 'No bundled engine found';
    renderMachines(await window.winvirt.listMachines());
  } catch (error) { showToast(error.message || String(error)); }
}

function openCreate() {
  document.getElementById('create-error').textContent = '';
  createDialog.showModal();
}

document.getElementById('new-vm').addEventListener('click', openCreate);
document.getElementById('hero-new').addEventListener('click', openCreate);
document.getElementById('empty-new').addEventListener('click', openCreate);
document.getElementById('nav-settings').addEventListener('click', () => { settingsDialog.showModal(); });
document.getElementById('nav-machines').addEventListener('click', refresh);

document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => document.getElementById(button.dataset.close).close()));

document.getElementById('choose-iso').addEventListener('click', async () => {
  try { const selected = await window.winvirt.chooseIso(); if (selected) document.getElementById('vm-iso').value = selected; }
  catch (error) { document.getElementById('create-error').textContent = error.message || String(error); }
});

document.getElementById('choose-qemu').addEventListener('click', async () => {
  try {
    const result = await window.winvirt.chooseQemu();
    document.getElementById('qemu-path').textContent = result.ready ? result.system : 'No QEMU installation was selected';
    document.getElementById('settings-error').textContent = result.ready ? '' : 'Select qemu-system-x86_64.exe from a QEMU folder.';
    await refresh();
  } catch (error) { document.getElementById('settings-error').textContent = error.message || String(error); }
});

document.getElementById('create-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = document.getElementById('create-submit');
  const errorBox = document.getElementById('create-error');
  submit.disabled = true;
  errorBox.textContent = '';
  try {
    await window.winvirt.createMachine({
      name: document.getElementById('vm-name').value,
      guest: document.getElementById('vm-guest').value,
      memoryMb: Number(document.getElementById('vm-memory').value),
      cpuCount: Number(document.getElementById('vm-cpus').value),
      diskGb: Number(document.getElementById('vm-disk').value),
      isoPath: document.getElementById('vm-iso').value
    });
    createDialog.close();
    document.getElementById('vm-name').value = '';
    document.getElementById('vm-iso').value = '';
    await refresh();
    showToast('Virtual machine created.');
  } catch (error) { errorBox.textContent = error.message || String(error); }
  finally { submit.disabled = false; }
});

grid.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  button.disabled = true;
  try {
    if (button.dataset.action === 'start') {
      await window.winvirt.startMachine(button.dataset.id);
      showToast('QEMU is starting the virtual machine.');
    } else if (button.dataset.action === 'stop') {
      const result = await window.winvirt.stopMachine(button.dataset.id);
      showToast(result.message || 'Shutdown requested.');
    } else if (button.dataset.action === 'folder') {
      await window.winvirt.openFolder(button.dataset.id);
    }
    await refresh();
  } catch (error) { showToast(error.message || String(error)); }
  finally { button.disabled = false; }
});

refresh();
setInterval(refresh, 1800);

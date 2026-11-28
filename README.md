# WinVirt

WinVirt is an open-source desktop interface for creating and launching x86 virtual machines with QEMU's TCG software emulator. It does not use Hyper-V, VMware, or a custom kernel driver. The emulator is bundled in each portable build.

## What it can do

- Create a QEMU QCOW2 virtual disk and save a machine profile.
- Set guest memory, CPU count, and installer ISO.
- Start guests in a separate QEMU display window.
- Request an ACPI guest shutdown and open each machine's folder.

This first version is intentionally small. It uses software emulation (`accel=tcg`), which can be slow. It does not include snapshots, USB passthrough, GPU passthrough, or a virtual network editor.

## Windows builds

- **Windows 10+ x64**: Electron 42.11.18 and QEMU 11.1.0.
- **Windows 7 SP1+ x64 (legacy)**: Electron 22.3.27 and QEMU 7.2.0. This build exists for compatibility; its old browser runtime and emulator are no longer maintained. Avoid guest images from people you do not trust.

The QEMU Windows builds come from the QEMU Windows installer maintained by Stefan Weil. QEMU itself is open source. See `THIRD-PARTY-NOTICES.md` and retain all included license files. Both packages are x64 portable ZIPs.

## Build WinVirt from source

This tutorial builds both Windows packages from the source bundle. You do not need npm, Visual Studio, or Hyper-V.

### What you need

- A Windows x64 computer with PowerShell 5.1.
- An internet connection to download the Electron runtime ZIPs.
- About 6 GB of free disk space for the installers, runtime files, and output ZIPs.
- The QEMU installers and SHA-512 files already included in `vendor/`.

### One-click build

1. Extract `WinVirt-Source.zip` to a writable folder, such as `Documents\WinVirt-Source`. Do not run the batch file from inside the ZIP preview.
2. Open the extracted folder and double-click `Build-WinVirt.bat`.
3. Leave the window open while it prepares QEMU and downloads the Electron runtimes. The first build can take several minutes. QEMU files are installed in the local `build-cache\qemu` folder; Electron ZIPs are cached in `build-cache\electron`.
4. When it says the build is complete, open `dist`. It contains:
   - `WinVirt-Windows10Plus-x64.zip`
   - `WinVirt-Windows7Plus-x64-Legacy.zip`
5. To use a build, extract its ZIP and run `WinVirt.exe`.

The batch file checks each bundled QEMU installer against its SHA-512 file before running it. It downloads Electron 42.11.18 and 22.3.27 from GitHub over HTTPS. The QEMU installers are already inside `vendor/`, so the build does not download QEMU.

### Manual build

Use this if you want to choose your own Electron archives and QEMU installation folders:

1. Download the [Electron 42.11.18 Windows x64 ZIP](https://github.com/electron/electron/releases/download/v42.11.18/electron-v42.11.18-win32-x64.zip) and the [Electron 22.3.27 Windows x64 ZIP](https://github.com/electron/electron/releases/download/v22.3.27/electron-v22.3.27-win32-x64.zip).
2. Move both Electron ZIPs into the extracted source folder, or change their paths in the command below.
3. Install the bundled QEMU 11.1.0 and 7.2.0 installers into two separate folders. Keep the QEMU folders after installation.
4. Open PowerShell in the extracted source folder and run this command, changing the two QEMU paths to the folders you used:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\build.ps1 `
  -Electron42Archive .\electron-v42.11.18-win32-x64.zip `
  -Electron22Archive .\electron-v22.3.27-win32-x64.zip `
  -Qemu11Directory 'C:\path\to\qemu-11.1' `
  -Qemu72Directory 'C:\path\to\qemu-7.2' `
  -OutputDirectory .\dist
```

Each Electron ZIP must contain `electron.exe`. Each QEMU folder must contain `qemu-system-x86_64.exe`, `qemu-img.exe`, the required DLLs, `COPYING`, and the `share\qemu` data folder.

### If the build stops

- **The Electron download failed:** check the internet connection and run `Build-WinVirt.bat` again. The script reuses completed cached downloads; an incomplete download is fetched again.
- **A QEMU checksum failed:** stop and re-extract the source ZIP so the installer and checksum file come from the same bundle. Do not skip the checksum check.
- **Access denied:** move the extracted source folder somewhere writable, such as `Documents`, then run the batch file again.
- **Not enough disk space:** free up about 6 GB, then retry. The build cache can be removed after successful builds if you need the space; keep `dist` if you still need the packages.
- **PowerShell blocks the script:** open PowerShell in the source folder and run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\build-all.ps1`.

## Data

Machine data is stored under Electron's per-user application data folder in `machines/`. Each machine folder contains `machine.json`, `disk.qcow2`, and a QEMU log. The guest disk is a sparse QCOW2 image whose maximum size is the value chosen during creation.

## License

WinVirt interface and application code: MIT. QEMU and Electron remain under their own licenses; see `THIRD-PARTY-NOTICES.md` and the packaged license files.

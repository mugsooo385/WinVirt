# Third-party software

WinVirt is a graphical manager for QEMU. QEMU is a separate open-source project; its system emulator is distributed under the GNU General Public License, version 2. The Windows builds include unmodified QEMU binaries and their accompanying files. Keep the QEMU license and notices alongside those binaries.

- QEMU project: https://www.qemu.org/
- QEMU source: https://download.qemu.org/
- QEMU Windows builds: https://qemu.weilnetz.de/w64/
- QEMU 7.2.0 source: https://download.qemu.org/qemu-7.2.0.tar.xz
- QEMU 11.1.0 source: https://download.qemu.org/qemu-11.1.0.tar.xz
- Electron is distributed under the MIT license. Its Chromium and other third-party notices are in `LICENSES.chromium.html` in the packaged build.

The Windows 7 build uses older QEMU and Electron releases because newer QEMU Windows builds require Windows 8 or later and Electron 23+ requires Windows 10 or later. Those legacy dependencies are no longer receiving security updates. Use the Windows 7 package only with guest images you trust. The Windows 10+ build uses newer versions.

const fs = require('node:fs');
const path = require('node:path');

/**
 * Resolves the Gatodoro executable (when packaged) or Electron workspace dir (in dev)
 * so Typewriter can launch Gatodoro reliably in installed, portable, and dev modes.
 */
function resolveGatoLaunchTarget({
  isPackaged,
  execPath,
  appPath,
  existsSync = fs.existsSync
}) {
  if (isPackaged && execPath) {
    const execDir = path.dirname(execPath);
    const packagedCandidates = [
      path.join(execDir, 'gatodoro', 'Gatodoro.exe'),
      path.resolve(execDir, '..', 'Gatodoro', 'Gatodoro.exe'),
      path.resolve(execDir, '..', 'gatodoro', 'Gatodoro.exe'),
      path.join(execDir, 'Gatodoro.exe')
    ];
    for (const candidate of packagedCandidates) {
      if (existsSync(candidate)) {
        return {
          command: candidate,
          args: ['--from-bridge']
        };
      }
    }
  }

  if (appPath) {
    const gatoAppDir = path.resolve(appPath, '..', 'gato');
    if (existsSync(path.join(gatoAppDir, 'package.json'))) {
      return {
        command: execPath,
        args: [gatoAppDir, '--from-bridge']
      };
    }
  }

  return null;
}

module.exports = {
  resolveGatoLaunchTarget
};

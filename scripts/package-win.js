const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');
const gatoDir = path.join(rootDir, 'apps', 'gato');
const typewriterDir = path.join(rootDir, 'apps', 'typewriter');
const rootDistDir = path.join(rootDir, 'dist');
const builderBin = path.join(
  rootDir,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'electron-builder.cmd' : 'electron-builder'
);

function run(cmd, args, cwd) {
  console.log(`\n> ${cmd} ${args.join(' ')} (in ${path.relative(rootDir, cwd) || '.'})`);
  execFileSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32' && cmd.endsWith('.cmd')
  });
}

function main() {
  if (process.platform !== 'win32') {
    throw new Error('Windows packaging script must be run on Windows.');
  }

  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const electronPkg = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'node_modules', 'electron', 'package.json'), 'utf8')
  );
  const version = rootPkg.version || '1.0.0';
  const electronVersion = electronPkg.version;
  const electronDist = path.join(rootDir, 'node_modules', 'electron', 'dist');

  // 1. Refresh icons
  run(process.execPath, [path.join(rootDir, 'scripts', 'generate-icons.js')], rootDir);

  // 2. Build unpacked Gatodoro.exe (with Gatodoro icon + app.asar)
  run(
    builderBin,
    [
      '--win',
      'dir',
      '--x64',
      `-c.electronVersion=${electronVersion}`,
      `-c.electronDist=${electronDist}`
    ],
    gatoDir
  );

  // 3. Build Typewriter + bundled Gatodoro into per-user NSIS Setup.exe
  run(
    builderBin,
    [
      '--win',
      'nsis',
      '--x64',
      `-c.electronVersion=${electronVersion}`,
      `-c.electronDist=${electronDist}`
    ],
    typewriterDir
  );

  // 4. Collect installer + build clean portable ZIP at root dist/
  fs.mkdirSync(rootDistDir, { recursive: true });

  const setupName = `Gatodoro-and-Typewriter-Setup-${version}.exe`;
  const setupSrc = path.join(typewriterDir, 'dist', setupName);
  const setupDest = path.join(rootDistDir, setupName);
  if (!fs.existsSync(setupSrc)) {
    throw new Error(`Expected NSIS installer not found: ${setupSrc}`);
  }
  fs.copyFileSync(setupSrc, setupDest);

  const stageBase = path.join(rootDistDir, '_portable-stage');
  const stageBundle = path.join(stageBase, 'Gatodoro & Typewriter');
  fs.rmSync(stageBase, { recursive: true, force: true });
  fs.mkdirSync(stageBundle, { recursive: true });

  const gatoUnpacked = path.join(gatoDir, 'dist', 'win-unpacked');
  const typewriterUnpacked = path.join(typewriterDir, 'dist', 'win-unpacked');

  fs.cpSync(gatoUnpacked, path.join(stageBundle, 'Gatodoro'), { recursive: true });
  fs.cpSync(typewriterUnpacked, path.join(stageBundle, 'Typewriter'), {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(typewriterUnpacked, src);
      return rel !== 'gatodoro' && !rel.startsWith(`gatodoro${path.sep}`);
    }
  });

  const zipName = `Gatodoro-and-Typewriter-${version}-win-portable.zip`;
  const zipDest = path.join(rootDistDir, zipName);
  fs.rmSync(zipDest, { force: true });

  run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Compress-Archive -Path '${stageBundle.replace(/'/g, "''")}' -DestinationPath '${zipDest.replace(/'/g, "''")}' -CompressionLevel Optimal`
    ],
    rootDir
  );

  fs.rmSync(stageBase, { recursive: true, force: true });

  console.log('\nBuild complete:');
  console.log(`  Installer: ${setupDest}`);
  console.log(`  Portable:  ${zipDest}`);
}

main();

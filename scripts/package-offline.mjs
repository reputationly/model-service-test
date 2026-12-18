import { spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const supported = new Set(['macos-arm64', 'macos-x64', 'linux-x64', 'linux-arm64', 'windows-x64', 'windows-arm64']);
const requested = process.argv.find((argument) => argument.startsWith('--target='))?.slice('--target='.length);
const hostPlatform = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'macos' : process.platform;
const targetName = requested ?? `${hostPlatform}-${process.arch}`;

if (!supported.has(targetName)) {
  console.error(`Unsupported offline target: ${targetName}`);
  process.exit(1);
}

const [platform, arch] = targetName.split('-');
const outputDirectory = path.join(root, 'release', `model-service-test-${targetName}`);
const executableName = platform === 'windows' ? 'model-service-test.exe' : 'model-service-test';
const executablePath = path.join(outputDirectory, executableName);
const bunTarget = `bun-${platform === 'macos' ? 'darwin' : platform === 'windows' ? 'windows' : platform}-${arch}`;

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });
await cp(path.join(root, 'web'), path.join(outputDirectory, 'web'), { recursive: true });
await cp(path.join(root, 'docs'), path.join(outputDirectory, 'docs'), { recursive: true });
await cp(path.join(root, 'README.md'), path.join(outputDirectory, 'README.md'));
await writeFile(
  path.join(outputDirectory, 'OFFLINE-README.txt'),
  [
    '模型测试 · 离线版',
    '',
    `1. 双击运行 ${executableName}，会打开模型测试窗口，不需要手动打开浏览器`,
    '2. 关闭窗口或点页面右上角“退出离线版”即可退出；数据仍保存在 data/ 中',
    '3. 数据默认保存在程序同目录的 data/；可用 MST_PORT、MST_DATA_DIR 修改',
    '4. Windows 10 如果窗口没有打开，请安装 Microsoft Edge WebView2 Runtime',
    '',
    '这个包不需要 Node。测试目标可以直接是本机、内网或公网地址。',
    'API Key 只保存在页面内存和当前步骤执行过程中，不写入 data/。',
    '',
    '这个离线包没有代码签名。macOS 如果提示无法验证开发者，可以右键选择“打开”，',
    '或在终端执行：xattr -d com.apple.quarantine ./model-service-test。',
    'Windows 如果出现 SmartScreen，选择“更多信息”后“仍要运行”。',
    '',
  ].join('\n'),
);

const desktopTarget = platform === 'macos' || platform === 'windows';
const compileArgs = [
  'build',
  '--compile',
  `--target=${bunTarget}`,
  ...(desktopTarget ? ['src/offline/desktop.js', 'src/offline/worker-boot.js'] : ['src/offline/server.ts']),
  '--outfile',
  executablePath,
];
const result = spawnSync('bun', compileArgs, { cwd: root, stdio: 'inherit' });
if (result.error || result.status !== 0) {
  console.error('Failed to build the offline executable.');
  process.exit(result.status ?? 1);
}

if (platform === 'windows') await ensureWindowsGuiSubsystem(executablePath);
console.log(`Offline package: ${outputDirectory}`);

/**
 * Bun 1.3.14 leaves the PE subsystem as CUI (and only accepts
 * --windows-hide-console on a Windows host). Set IMAGE_SUBSYSTEM_WINDOWS_GUI
 * ourselves so double-clicking does not open a console window; the app still
 * starts the WebView window and its local server.
 */
async function ensureWindowsGuiSubsystem(executablePath) {
  const bytes = await readFile(executablePath);
  const peOffset = bytes.readUInt32LE(0x3c);
  if (bytes.toString('ascii', peOffset, peOffset + 4) !== 'PE\u0000\u0000') {
    throw new Error('Built executable is not a valid PE file');
  }
  const optionalHeader = peOffset + 24;
  const magic = bytes.readUInt16LE(optionalHeader);
  if (magic !== 0x10b && magic !== 0x20b) {
    throw new Error('Built executable has an unsupported PE optional header');
  }
  if (bytes.readUInt16LE(optionalHeader + 68) !== 2) {
    bytes.writeUInt16LE(2, optionalHeader + 68);
    await writeFile(executablePath, bytes);
  }
}

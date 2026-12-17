import { spawnSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const builds = [
  {
    entry: 'src/online/edgeone.ts',
    output: 'cloud-functions/api/[[default]].js',
  },
  {
    entry: 'src/online/edgeone-runner.ts',
    output: 'deploy/edgeone-runner/cloud-functions/api/[[default]].js',
  },
];

for (const build of builds) {
  const output = path.join(root, build.output);
  await mkdir(path.dirname(output), { recursive: true });
  const result = spawnSync(
    'bun',
    ['build', build.entry, '--target=node', '--format=esm', '--outfile', output],
    { cwd: root, stdio: 'inherit' },
  );
  if (result.error || result.status !== 0) {
    console.error(`Failed to build EdgeOne entry: ${build.entry}`);
    process.exit(result.status ?? 1);
  }
}

console.log('EdgeOne function bundles are ready.');

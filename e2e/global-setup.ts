import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

/** Generate the medium-size file used by the cancel test once, before any project runs. */
export default function globalSetup() {
  if (!existsSync('.cache/stress/noninteractive-60000.csv')) {
    execFileSync(
      process.execPath,
      ['--import', 'tsx', 'scripts/generate-fixtures.ts', '--stress', '60000'],
      {
        stdio: 'inherit',
      },
    );
  }
}

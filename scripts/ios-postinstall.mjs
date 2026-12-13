#!/usr/bin/env node
/**
 * macOS-only postinstall: apply ExpoModulesCore patches and rebuild macros so
 * a clean npm/ci checkout can produce a working iOS Release without a manual
 * ios:prepare-native step. No-ops on other platforms and when native deps are
 * missing (e.g. production JS-only installs).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

if (process.platform !== 'darwin') {
  process.exit(0);
}

const coreDir = path.join(root, 'node_modules', 'expo-modules-core');
const macrosDir = path.join(root, 'node_modules', 'expo-modules-macros');
if (!fs.existsSync(coreDir) || !fs.existsSync(macrosDir)) {
  process.exit(0);
}

function run(script) {
  const result = spawnSync('bash', [path.join(root, 'scripts', script)], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

run('apply-ios-native-patches.sh');
run('rebuild-expo-modules-macros.sh');

// Copies the sql.js (SQLite → WebAssembly) runtime into public/ so the web build can load it at runtime.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'sqljs');
mkdirSync(out, { recursive: true });
for (const f of ['sql-wasm.js', 'sql-wasm.wasm']) copyFileSync(join(root, 'node_modules', 'sql.js', 'dist', f), join(out, f));
console.log('sql.js copied to public/sqljs');

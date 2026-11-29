/**
 * Checks that the core stays on Node.js only: no file of src/core imports
 * Electron or a module of the Electron application (src/main). The type
 * check of tsconfig.core.json cannot tell, since the types of Electron are
 * always installed.
 */

import fs from 'node:fs';
import path from 'node:path';

const coreDir = path.join(import.meta.dirname, '..', 'src', 'core');
const FORBIDDEN = /(?:from\s+|import\s*\(\s*|require\(\s*|import\s+)['"](electron(?:\/[^'"]*)?|(?:\.\.\/)+main\/[^'"]*)['"]/g;

const problems: string[] = [];
const walk = (folder: string): void => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const file = path.join(folder, entry.name);
        if (entry.isDirectory()) {
            walk(file);
        } else if (entry.name.endsWith('.ts')) {
            for (const match of fs.readFileSync(file, 'utf8').matchAll(FORBIDDEN)) {
                problems.push(`${path.relative(coreDir, file)}: ${match[1]}`);
            }
        }
    }
};
walk(coreDir);

if (problems.length > 0) {
    console.error(`The core must not depend on Electron:\n${problems.join('\n')}`);
    process.exit(1);
}

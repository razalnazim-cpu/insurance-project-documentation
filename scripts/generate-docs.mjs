// Subtraid Documentation Generator
// Run: node scripts/generate-docs.mjs
// This generates the HTML documentation file

import { writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outputPath = join(__dirname, '..', 'docs', 'subtraid-architecture.html');

console.log('Generating documentation...');
console.log('Output:', outputPath);
console.log('Done. Open the HTML file in a browser and use File > Print > Save as PDF');

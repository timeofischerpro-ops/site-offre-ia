// Construit les deux bibliothèques servies par le site (à relancer après une
// mise à jour de modele-social) : npm ci, npm test, npm run construire.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const v = (p) => JSON.parse(readFileSync(new URL(`./node_modules/${p}/package.json`, import.meta.url))).version;
const commun = { bundle: true, minify: true, format: 'iife', target: 'es2020', platform: 'browser', legalComments: 'none' };
const dossier = new URL('.', import.meta.url).pathname;
await build({ ...commun, entryPoints: [dossier + 'moteur.js'], outfile: dossier + '../../js/vendor/paie-moteur.min.js',
  define: { __VERSION__: JSON.stringify('modele-social ' + v('modele-social')) },
  banner: { js: `/* modele-social ${v('modele-social')} et publicodes ${v('publicodes')} (Urssaf, licence MIT) - voir LICENSE-paie.txt */` } });
// html2canvas, dompurify et canvg ne servent qu'à convertir du HTML : inutiles ici.
const vide = { name: 'vide', setup(b) {
  b.onResolve({ filter: /^(html2canvas|dompurify|canvg|core-js.*)$/ }, (a) => ({ path: a.path, namespace: 'vide' }));
  b.onLoad({ filter: /.*/, namespace: 'vide' }, () => ({ contents: 'export default {};' }));
} };
await build({ ...commun, entryPoints: [dossier + 'pdf.js'], outfile: dossier + '../../js/vendor/pdf.min.js', plugins: [vide],
  banner: { js: `/* jsPDF ${v('jspdf')} (licence MIT) - voir LICENSE-pdf.txt */` } });
// Les deux paquets de l'Urssaf déclarent « MIT » sans joindre le texte.
const MIT = `Copyright (c) Urssaf, https://github.com/betagouv/mon-entreprise et https://github.com/publicodes/publicodes

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
const lire = (p) => { for (const f of ['LICENSE', 'LICENSE.md', 'LICENCE', 'LICENSE.txt']) { try { return readFileSync(`${dossier}node_modules/${p}/${f}`, 'utf8'); } catch {} } return MIT; };
writeFileSync(dossier + '../../js/vendor/LICENSE-paie.txt', ['modele-social', 'publicodes'].map((p) => `=== ${p} ${v(p)} ===\n${lire(p)}`).join('\n'));
writeFileSync(dossier + '../../js/vendor/LICENSE-pdf.txt', `=== jsPDF ${v('jspdf')} ===\n${lire('jspdf')}`);

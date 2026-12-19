'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {parseArgs, isDeepStrictEqual} = require('node:util');
const {createInterface} = require('node:readline/promises');
const {createJsonReleaseClient} = require('./json-release-client.cjs');
const {buildPublishedSigns} = require('./build-published-signs');
const {buildRelease, PROJECT_ID} = require('./publish-json-motion-release.cjs');
const {publishApprovedSigns} = require('./publish-approved-json-sign.cjs');
const {addPhrase} = require('./publish-reviewed-draft.cjs');

const root = path.resolve(__dirname, '..');
const file = path.join(root, 'assets/data/lsc_recommended_phrases.json');
const publishedFile = path.join(root, 'assets/motions/published_signs.json');
const read = filePath => JSON.parse(fs.readFileSync(filePath, 'utf8'));
const slug = value => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const projection = ({id, spanish, glossSequence}) => ({id, spanish, glossSequence});

async function main(args) {
  const {values, positionals} = parseArgs({args, allowPositionals: true, options: {
    help: {type: 'boolean'}, preview: {type: 'boolean'}, approved: {type: 'boolean'},
    sequence: {type: 'string'},
  }});
  if (values.help) {
    console.log('Uso: npm run publish:phrase -- "Frase de cuatro palabras" --sequence "GLOSA, GLOSA" [--preview | --approved]');
    return;
  }
  if (positionals.length !== 1 || !values.sequence || (values.preview && values.approved)) {
    throw new Error('Indica una frase y --sequence con sus glosas revisadas.');
  }
  if (!values.preview && !values.approved && !process.stdin.isTTY) throw new Error('Usa --preview, --approved o una terminal interactiva.');
  if (read(path.join(root, '../.firebaserc')).projects.default !== PROJECT_ID) throw new Error('Proyecto Firebase incorrecto.');
  const client = createJsonReleaseClient();
  const snapshot = await client.active();
  const text = positionals[0].trim();
  const sequence = values.sequence.split(/[,·]/).map(value => value.trim().normalize('NFC').toLocaleUpperCase('es-CO')).filter(Boolean);
  if (!sequence.length) throw new Error('La secuencia de glosas está vacía.');
  const missing = sequence.filter(gloss => !snapshot.manifest.signs.some(sign => sign.gloss === gloss));
  if (missing.length) throw new Error(`Glosas aún no disponibles en Firebase: ${[...new Set(missing)].join(', ')}.`);
  const original = fs.readFileSync(file, 'utf8');
  const document = JSON.parse(original);
  const entries = addPhrase(document.entries, snapshot.manifest, snapshot.manifest.languageId, text, values.sequence, sequence[0]);
  const id = `${snapshot.manifest.languageId}-${slug(text)}`;
  const phrase = {id, spanish: text, glossSequence: sequence};
  const existing = snapshot.manifest.phrases.find(item => item.id === id);
  console.log(`${id}\n  ${text}\n  ${sequence.join(' · ')}\nVersión activa: ${snapshot.manifest.releaseId}. Total: ${snapshot.manifest.phrases.length + (existing ? 0 : 1)}.`);
  if (values.preview) return;
  if (!values.approved) {
    const terminal = createInterface({input: process.stdin, output: process.stdout});
    try {
      if ((await terminal.question('Escribe PUBLICAR para aprobar esta frase y secuencia: ')).trim() !== 'PUBLICAR') return;
    } finally { terminal.close(); }
  }
  await client.assertActive(snapshot);
  if (fs.readFileSync(file, 'utf8') !== original) throw new Error('El catálogo de frases cambió durante la revisión.');
  if (entries !== document.entries) {
    const temporary = `${file}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(temporary, `${JSON.stringify({...document, entries}, null, 2)}\n`, {flag: 'wx'});
      fs.renameSync(temporary, file);
    } finally { fs.rmSync(temporary, {force: true}); }
  }
  const localLoader = () => {
    buildPublishedSigns();
    const local = buildRelease('local-candidate', 1, read(publishedFile).publishedGlosses);
    const selected = local.manifest.phrases.find(item => item.id === id);
    if (!selected) throw new Error('La frase no se puede compilar con las señas locales.');
    return {signs: [], phrases: [selected]};
  };
  const result = await publishApprovedSigns({glosses: sequence, dryRun: false, verifyOnly: false, backupOnly: false}, {
    loadLocal: localLoader,
    checkReview({snapshot: current, phrases}) {
      const addition = phrases.filter(item => !current.manifest.phrases.some(old => old.id === item.id)).map(projection);
      if (current.pointer.updateTime !== snapshot.pointer.updateTime
          || !isDeepStrictEqual(addition, existing ? [] : [phrase])) {
        throw new Error('La versión activa o la frase cambiaron. Revisa y ejecuta de nuevo.');
      }
    },
  });
  console.log(JSON.stringify({...result, phraseId: id}, null, 2));
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

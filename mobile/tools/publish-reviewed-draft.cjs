'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {createInterface} = require('node:readline/promises');
const {isDeepStrictEqual, parseArgs} = require('node:util');
const {speechAliases} = require('./build-published-signs');
const {compileMotion} = require('./compact-sign-motion');
const {PROJECT_ID} = require('./publish-json-motion-release.cjs');
const {createJsonReleaseClient} = require('./json-release-client.cjs');
const {parseArguments, publishApprovedSigns} = require('./publish-approved-json-sign.cjs');

const mobile = path.resolve(__dirname, '..');
const motions = path.join(mobile, 'assets/motions');
const data = path.join(mobile, 'assets/data');
const drafts = path.join(motions, 'drafts');

const serialize = value => `${JSON.stringify(value, null, 2)}\n`;
const normalize = value => value.trim().normalize('NFC').toLocaleUpperCase('es-CO');
const slug = value => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function source(file) {
  const original = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
  return {file, original, value: original === undefined ? undefined : JSON.parse(original)};
}

function findDraft(gloss) {
  const filename = `${slug(gloss)}.motion.json`;
  const matches = fs.readdirSync(drafts, {recursive: true, withFileTypes: true})
    .filter(entry => entry.isFile() && entry.name === filename);
  if (matches.length !== 1) throw new Error(`Se necesita un único borrador ${filename}. Encontrados: ${matches.length}.`);
  return source(path.join(matches[0].parentPath, filename));
}

function phraseProjection({id, spanish, glossSequence}) {
  return {id, spanish, glossSequence};
}

function reviewPhrases(manifest, entries, gloss, localGlosses, language) {
  const available = new Set([...manifest.signs.map(sign => sign.gloss), gloss]);
  const installedSources = new Set([...localGlosses, gloss]);
  const active = new Set(manifest.phrases.map(phrase => phrase.id));
  return entries.map(phrase => ({...phrase, id: `${language}-${phrase.id}`}))
    .filter(phrase => !active.has(phrase.id)
      && phrase.glossSequence.includes(gloss)
      && phrase.glossSequence.every(item => available.has(item) && installedSources.has(item)))
    .map(phraseProjection);
}

function addPhrase(entries, manifest, language, spanish, sequence, gloss) {
  const glossSequence = sequence.split(/[,·]/).map(normalize).filter(Boolean);
  if ((spanish.match(/\p{L}+/gu) ?? []).length < 4 || !glossSequence.includes(gloss)) {
    throw new Error(`Escribe una frase de al menos cuatro palabras y una secuencia que incluya ${gloss}.`);
  }
  const missing = glossSequence.filter(item => item !== gloss && !manifest.signs.some(sign => sign.gloss === item));
  if (missing.length) throw new Error(`Glosas aún no disponibles en Firebase: ${[...new Set(missing)].join(', ')}.`);
  const id = slug(spanish);
  const matching = entries.find(phrase => phrase.id === id);
  const published = manifest.phrases.find(phrase => phrase.id === `${language}-${id}`);
  const proposed = {id, spanish, glossSequence};
  if ((matching && !isDeepStrictEqual(phraseProjection(matching), proposed))
      || (published && !isDeepStrictEqual(phraseProjection(published), {...proposed, id: published.id}))) {
    throw new Error(`Ya existe una frase diferente con el ID ${id}.`);
  }
  return matching ? entries : [...entries, proposed];
}

/** A sign new to Firebase is dated now; an already published sign keeps its original date. */
function publicationDate(newSign, existing, now = new Date()) {
  return newSign ? now.toISOString() : existing?.review?.publishedAt;
}

function assertUnchanged(sources) {
  for (const {file, original} of sources) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
    if (current !== original) throw new Error(`Cambió ${path.basename(file)} durante la revisión. Ejecuta el comando otra vez.`);
  }
}

function writeSources(changes) {
  const lock = path.join(mobile, 'build/publish-reviewed-draft.lock');
  fs.mkdirSync(path.dirname(lock), {recursive: true});
  const descriptor = fs.openSync(lock, 'wx');
  const staged = [];
  const written = [];
  try {
    assertUnchanged(changes);
    for (const change of changes) {
      const temporary = `${change.file}.${randomUUID()}.tmp`;
      staged.push({...change, temporary});
      fs.writeFileSync(temporary, change.content);
    }
    for (const change of staged) {
      fs.renameSync(change.temporary, change.file);
      written.push(change);
    }
  } catch (error) {
    for (const {file, original, content} of written.reverse()) {
      if (fs.readFileSync(file, 'utf8') !== content) continue;
      if (original === undefined) fs.unlinkSync(file);
      else fs.writeFileSync(file, original);
    }
    throw error;
  } finally {
    for (const {temporary} of staged) fs.rmSync(temporary, {force: true});
    fs.closeSync(descriptor);
    fs.unlinkSync(lock);
  }
}

async function prepare(gloss, input, client, snapshot) {
  const draft = findDraft(gloss);
  compileMotion(draft.value, undefined, draft.file);
  const recipe = source(draft.file.replace(/\.motion\.json$/, '.authoring.json'));
  const catalog = source(path.join(data, 'lsc_linguistic_catalog.json'));
  const list = source(path.join(motions, 'published_signs.json'));
  const phrases = source(path.join(data, 'lsc_recommended_phrases.json'));
  const destination = source(path.join(motions, `${gloss.toLocaleLowerCase('es-CO')}.motion.json`));
  if (recipe.value?.gloss && normalize(recipe.value.gloss) !== gloss) {
    throw new Error('La glosa de la receta no coincide con la seña solicitada.');
  }
  const existing = catalog.value.entries.find(entry => entry.gloss === gloss);
  const categories = existing?.categories ?? recipe.value?.categories ?? (await input.answer('categories',
    'Categoría del catálogo (por ejemplo, tiempo_lugares): ',
  )).split(',').map(value => value.trim()).filter(Boolean);
  const lexicalClass = existing?.lexicalClass ?? recipe.value?.lexicalClass
    ?? (await input.answer('lexical-class', 'Clase léxica (por ejemplo, temporal_adverb): ')).trim();
  if (!categories.length || !lexicalClass) throw new Error('La categoría y la clase léxica son obligatorias.');
  const proposedAliases = recipe.value?.releaseMetadata?.speechAliases ?? draft.value.authoring?.speechAliases ?? [];
  const spanish = existing?.spanish ?? {
    lemmas: [gloss.toLocaleLowerCase('es-CO')],
    synonyms: [], forms: proposedAliases.map(text => ({text})), overrideDefaults: true,
  };
  const entry = {
    ...existing, id: existing?.id ?? slug(gloss), gloss, categories, lexicalClass, spanish,
    lsc: existing?.lsc ?? recipe.value?.lsc ?? {verbType: 'none', requiresSubjectMarker: false},
    motion: {...existing?.motion, clip: gloss, published: true},
  };
  if (catalog.value.entries.some(item => item !== existing && item.id === entry.id)) {
    throw new Error(`El ID de catálogo ${entry.id} ya está en uso.`);
  }

  const active = snapshot.manifest;
  const language = active.languageId;
  const localGlosses = list.value.publishedGlosses;
  let entries = phrases.value.entries;
  let pending = reviewPhrases(active, entries, gloss, localGlosses, language);
  const newSign = !active.signs.some(sign => sign.gloss === gloss);
  const label = newSign && pending.length === 0 ? 'Frase nueva en español: ' : 'Frase nueva en español (Enter para omitir): ';
  const text = (await input.answer('phrase', label)).trim();
  let requested;
  if (text) {
    entries = addPhrase(entries, active, language, text, await input.answer('sequence', 'Glosas en orden, separadas por comas: '), gloss);
    requested = `${language}-${slug(text)}`;
    pending = reviewPhrases(active, entries, gloss, localGlosses, language);
  }
  if (newSign && pending.length === 0) throw new Error('Una seña nueva necesita una frase nueva con todas sus glosas disponibles.');
  if (requested && ![...pending, ...active.phrases].some(phrase => phrase.id === requested)) {
    throw new Error('La frase solicitada no puede incluirse en la versión.');
  }
  const aliases = speechAliases(entry);
  console.log(`\n${gloss} · ${active.releaseId}\nBorrador: ${path.relative(mobile, draft.file)}\nAlias: ${aliases.join(', ')}`);
  for (const phrase of pending) console.log(`${phrase.id}\n  ${phrase.spanish}\n  ${phrase.glossSequence.join(' · ')}`);
  console.log(`Recomendaciones en la próxima versión: ${active.phrases.length + pending.length}.`);
  const recordedDate = publicationDate(newSign, existing);
  console.log(`Fecha de publicación: ${newSign ? `${recordedDate} (se fija al publicar)` : recordedDate ?? 'sin registrar'}`);
  if (input.preview) return null;
  if (input.approved && pending.some(phrase => phrase.id !== requested)) {
    throw new Error('Hay otras frases nuevas en el catálogo. Revisa la lista con el modo interactivo.');
  }
  if (!input.approved && (await input.answer('confirmation', 'Escribe PUBLICAR para aprobar la seña, los alias y la lista de frases: ')).trim() !== 'PUBLICAR') return null;

  await client.assertActive(snapshot);
  assertUnchanged([draft, recipe, catalog, list, phrases, destination]);
  const authoring = {...draft.value.authoring, speechAliases: aliases};
  const priorReview = destination.value?.publicationReview;
  const sameApproval = priorReview?.status === 'approved'
    && existing?.review?.ownerApproval?.status === 'approved'
    && isDeepStrictEqual(destination.value, {...draft.value, publicationReview: priorReview, authoring});
  const ownerApproval = sameApproval ? existing.review.ownerApproval
    : {status: 'approved', approvedBy: 'project_owner', approvedAt: new Date().toISOString()};
  const scope = sameApproval ? priorReview.scope
    : 'The owner reviewed the draft in the avatar and approved the shown aliases and phrase sequences in the publication tool.';
  const publishedAt = publicationDate(newSign, existing);
  entry.review = {
    ...existing?.review, status: 'approved', regionalVariants: existing?.review?.regionalVariants ?? [],
    ownerApproval, publicationStatus: 'owner-approved-prototype', reviewScope: scope,
    ...(publishedAt ? {publishedAt} : {}),
  };
  const motion = {
    ...draft.value,
    publicationReview: sameApproval ? priorReview : {...ownerApproval, scope},
    authoring,
  };
  const catalogEntries = existing ? catalog.value.entries.map(item => item === existing ? entry : item)
    : [...catalog.value.entries, entry];
  writeSources([
    {...destination, content: `${JSON.stringify(motion)}\n`},
    {...catalog, content: serialize({...catalog.value, entries: catalogEntries})},
    ...(entries === phrases.value.entries ? [] : [{...phrases, content: serialize({...phrases.value, entries})}]),
    ...(localGlosses.includes(gloss) ? [] : [{...list, content: serialize({...list.value, publishedGlosses: [...localGlosses, gloss]})}]),
  ]);
  return {aliases, pending};
}

async function main(args) {
  const {values, positionals} = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: {type: 'boolean'},
      preview: {type: 'boolean'},
      approved: {type: 'boolean'},
      phrase: {type: 'string'},
      sequence: {type: 'string'},
      categories: {type: 'string'},
      'lexical-class': {type: 'string'},
    },
  });
  if (values.help) {
    console.log('Uso: npm run publish:draft -- "GLOSA"\n'
      + '     npm run publish:draft -- "GLOSA" --phrase "Frase revisada" --sequence "GLOSA, OTRA" --preview\n'
      + '     Sustituye --preview por --approved tras recibir la aprobación explícita del propietario.');
    return;
  }
  if (positionals.length !== 1 || (values.preview && values.approved)
      || Boolean(values.phrase) !== Boolean(values.sequence)) {
    throw new Error('Selecciona una sola glosa y proporciona --phrase y --sequence juntos.');
  }
  const options = parseArguments(positionals);
  if (!values.preview && !values.approved && !process.stdin.isTTY) {
    throw new Error('Usa una terminal interactiva o proporciona --preview o --approved.');
  }
  if (source(path.join(mobile, '../.firebaserc')).value.projects.default !== PROJECT_ID) {
    throw new Error(`El repositorio debe seleccionar ${PROJECT_ID}.`);
  }
  const [gloss] = options.glosses;
  if (!slug(gloss)) throw new Error('La glosa debe producir un nombre de archivo válido.');
  const client = createJsonReleaseClient();
  const snapshot = await client.active();
  const terminal = values.preview || values.approved
    ? undefined : createInterface({input: process.stdin, output: process.stdout});
  const answer = async (name, question) => {
    if (values[name] !== undefined) return values[name];
    if (terminal) return terminal.question(question);
    if (name === 'phrase') return '';
    throw new Error(`Falta --${name}.`);
  };
  let review;
  try {
    review = await prepare(gloss, {...values, answer}, client, snapshot);
  } finally {
    terminal?.close();
  }
  if (!review) {
    console.log(values.preview ? 'Vista previa. Firebase y los archivos locales siguen intactos.' : 'Publicación cancelada.');
    return;
  }
  const result = await publishApprovedSigns(options, {
    checkReview({snapshot: current, local, phrases}) {
      const existing = new Set(current.manifest.phrases.map(phrase => phrase.id));
      const additions = phrases.filter(phrase => !existing.has(phrase.id)).map(phraseProjection);
      if (current.pointer.updateTime !== snapshot.pointer.updateTime
          || !isDeepStrictEqual(local.signs[0].metadata.speechAliases, review.aliases)
          || !isDeepStrictEqual(additions, review.pending)) {
        throw new Error('La versión activa, los alias o las frases cambiaron. Revisa y confirma otra vez.');
      }
    },
  });
  console.log(serialize({...result, speechAliases: review.aliases, addedPhraseIds: review.pending.map(phrase => phrase.id)}).trimEnd());
}

if (require.main === module) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {addPhrase, publicationDate, reviewPhrases};

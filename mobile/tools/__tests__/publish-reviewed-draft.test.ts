const {addPhrase, publicationDate, reviewPhrases} = require('../publish-reviewed-draft.cjs');

const active = {
  signs: [{gloss: 'YO'}, {gloss: 'QUERER'}, {gloss: 'PREGUNTAR'}],
  phrases: [],
};
const language = 'lsc-co';
const spanish = 'Hoy quiero hacer una pregunta.';
const sequence = 'HOY, YO, QUERER, PREGUNTAR';

it('previews the exact new phrase and skips unrelated or unavailable recommendations', () => {
  const entries = addPhrase([
    {id: 'otra', spanish: 'Yo quiero hacer una pregunta.', glossSequence: ['YO', 'QUERER', 'PREGUNTAR']},
    {id: 'pendiente', spanish: 'Hoy quiero pedir ayuda.', glossSequence: ['HOY', 'YO', 'AYUDAR']},
  ], active, language, spanish, sequence, 'HOY');
  expect(reviewPhrases(active, entries, 'HOY', ['YO', 'QUERER', 'PREGUNTAR'], language)).toEqual([{
    id: 'lsc-co-hoy-quiero-hacer-una-pregunta',
    spanish,
    glossSequence: ['HOY', 'YO', 'QUERER', 'PREGUNTAR'],
  }]);
  expect(addPhrase(entries, active, language, spanish, sequence, 'HOY')).toBe(entries);
});

it('rejects phrases that omit the sign, use unavailable glosses, or change an active phrase', () => {
  expect(() => addPhrase([], active, language, spanish, 'YO, QUERER, PREGUNTAR', 'HOY')).toThrow('incluya HOY');
  expect(() => addPhrase([], active, language, spanish, 'HOY, YO, APRENDER', 'HOY')).toThrow('APRENDER');
  const existing = {
    ...active,
    phrases: [{id: 'lsc-co-hoy-quiero-hacer-una-pregunta', spanish, glossSequence: ['HOY', 'QUERER', 'PREGUNTAR']}],
  };
  expect(() => addPhrase([], existing, language, spanish, sequence, 'HOY')).toThrow('Ya existe una frase diferente');
});

it('dates new signs at publication and preserves the date of published signs', () => {
  const now = new Date('2026-12-31T12:00:00.000Z');
  const existing = {review: {publishedAt: '2026-12-01T00:00:00.000Z'}};
  expect(publicationDate(true, undefined, now)).toBe('2026-12-31T12:00:00.000Z');
  expect(publicationDate(false, existing, now)).toBe('2026-12-01T00:00:00.000Z');
  expect(publicationDate(false, {review: {}}, now)).toBeUndefined();
});

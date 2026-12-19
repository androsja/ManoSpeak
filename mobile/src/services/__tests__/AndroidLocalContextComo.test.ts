import {findLocalSignCandidates} from '../AndroidLocalContextAiService';
import type {InstalledSign} from '../SignLanguageService';

const signs = [
  {gloss: 'COMER', speechAliases: ['como'], lexicalClass: 'verb', categories: []},
  {gloss: '¿CÓMO?', speechAliases: ['como'], lexicalClass: 'adverb', categories: []},
  {gloss: '¿CÓMO ESTÁS?', speechAliases: ['como estas'], lexicalClass: 'fixed_expression', categories: []},
] as unknown as InstalledSign[];

it('offers the contextual model the matching meaning of como', () => {
  const glosses = (text: string) => findLocalSignCandidates(text, signs).map(candidate => candidate.gloss);
  expect(glosses('como hago')).toEqual(['¿CÓMO?']);
  expect(glosses('yo como arroz')).toEqual(['COMER']);
  expect(glosses('como')).toEqual(['¿CÓMO?']);
  expect(glosses('yo como')).toEqual(['COMER']);
  expect(glosses('trabajo como profesora')).toEqual([]);
  expect(glosses('corro como tu')).toEqual([]);
  expect(glosses('yo como estas manzanas')).toEqual(['COMER']);
  expect(glosses('como estas')).toContain('¿CÓMO ESTÁS?');
});

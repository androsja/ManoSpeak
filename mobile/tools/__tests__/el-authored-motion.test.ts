import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'el.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'el.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-el-motion-draft.cjs');

test('ÉL shows the index before moving it outward, and rebuilds as an unpublished draft', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  expect(parseJsonMotionDocument(motion).frames).toHaveLength(52);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.frames.every((f: {face: number[][]}) => f.face.flat().every(value => value === 0))).toBe(true);
  const early = motion.frames[9].bodyHands;
  const later = motion.frames[33].bodyHands;
  expect(early[62][1]).toBeLessThan(early[54][1] - 0.06);
  expect(early[62][0]).toBeGreaterThan(early[54][0] + 0.04);
  expect(later[16][0]).toBeGreaterThan(early[16][0] + 0.1);
  expect(later[62][0]).toBeGreaterThan(later[54][0] + 0.12);
  expect(Math.abs(later[62][2] - later[54][2])).toBeLessThan(0.04);
  expect(motion.frames[0].bodyHands[16][1]).toBeGreaterThan(1.3);
  const hand = riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, 20).right;
  expect(hand.fingerJoints.index).toEqual([0, 0, 0]);
  expect(hand.fingerJoints.middle[1]).toBe(1);
});

test('él and ella resolve to the same installed sign using release aliases', () => {
  const catalog = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../assets/data/lsc_linguistic_catalog.json'), 'utf8'));
  const entry = catalog.entries.find((item: {gloss: string}) => item.gloss === 'ÉL');
  const signs = [{languageId: 'lsc-co', gloss: 'ÉL', speechAliases: [...entry.spanish.lemmas, ...entry.spanish.synonyms, ...entry.spanish.forms.map((form: {text: string}) => form.text)], categories: entry.categories, lexicalClass: entry.lexicalClass, verbType: entry.lsc.verbType, requiresSubjectMarker: false}];
  expect(resolveInstalledSignPlan('él', signs).tokens.map(token => token.gloss)).toEqual(['ÉL']);
  expect(resolveInstalledSignPlan('ella', signs).tokens.map(token => token.gloss)).toEqual(['ÉL']);
});

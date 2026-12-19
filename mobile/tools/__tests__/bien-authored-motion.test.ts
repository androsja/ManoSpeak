import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedFacialEditAtFrame} from '../../src/services/AvatarMotionPresentation';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'bien.authoring.json'), 'utf8'));
const draft = JSON.parse(fs.readFileSync(path.join(directory, 'bien.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-bien-motion-draft.cjs');

it('rebuilds BIEN with a stable upright thumb and one short downward stroke', () => {
  expect(buildMotion(recipe)).toEqual(draft);
  const {frames} = parseJsonMotionDocument(draft);
  expect(frames).toHaveLength(28);
  expect(draft.publicationReview.status).toBe('draft');
  expect(draft.avatarProfile.rigLeftHandShape).toBe('thumb-up');

  const first = frames[0].bodyHands;
  const last = frames[frames.length - 1].bodyHands;
  expect(first[37][1]).toBeLessThan(first[33][1]);
  for (let frame = 1; frame < frames.length; frame++) {
    expect(frames[frame].bodyHands[15][1]).toBeGreaterThanOrEqual(frames[frame - 1].bodyHands[15][1]);
  }
  for (let point = 33; point < 54; point++) {
    expect(last[point][0]).toBe(first[point][0]);
    expect(last[point][1] - first[point][1]).toBeCloseTo(recipe.stroke.wristDrop);
    expect(last[point][2]).toBe(first[point][2]);
  }
});

it('smiles broadly and completes one small nod during the sign', () => {
  const {frames} = parseJsonMotionDocument(draft);
  const edits = draft.avatarProfile.rigHandKeyframes;
  expect(riggedFacialEditAtFrame(edits, 14).smile).toBeGreaterThan(0.9);
  expect(frames[0].headOrientation?.pitch).toBe(0);
  expect(frames[14].headOrientation?.pitch).toBeCloseTo(0.1);
  expect(frames[27].headOrientation?.pitch).toBeCloseTo(0);
});

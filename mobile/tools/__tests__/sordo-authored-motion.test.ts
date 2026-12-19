import fs from 'node:fs';
import path from 'node:path';
import {contactPresentationWeight} from '../../src/services/AvatarMotionPresentation';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'sordo.authoring.json'), 'utf8'));
const draft = JSON.parse(fs.readFileSync(path.join(directory, 'sordo.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-sordo-motion-draft.cjs');

it('rebuilds SORDO and moves the wrist and index away together before chin contact', () => {
  expect(buildMotion(recipe)).toEqual(draft);
  const {frames} = parseJsonMotionDocument(draft);
  expect(frames).toHaveLength(30);
  expect(draft.publicationReview.status).toBe('draft');
  const profile = draft.avatarProfile;
  expect(profile.rigLeftHandShape).toBe('index-only');

  const start = frames[0].bodyHands;
  const departure = frames[2].bodyHands;
  expect(departure[15][2]).toBeLessThan(start[15][2]);
  expect(departure[41][2]).toBeLessThan(start[41][2]);
  expect(frames[27].bodyHands[15][1]).toBeGreaterThan(start[15][1]);

  const contactWeightAt = (frame: number) => contactPresentationWeight(
    frame, profile.contactStartFrame, profile.contactEndFrame, profile.rigContactFadeFrames,
  );
  expect(contactWeightAt(2)).toBe(0);
  expect(contactWeightAt(27)).toBe(1);
});

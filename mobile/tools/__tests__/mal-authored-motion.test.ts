import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {
  capturedFaceCalibration,
  capturedFacePresentation,
  riggedFacialEditAtFrame,
} from '../../src/services/AvatarMotionPresentation';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'mal.authoring.json'), 'utf8'));
const draft = JSON.parse(fs.readFileSync(path.join(directory, 'mal.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-mal-motion-draft.cjs');

it('rebuilds MAL with the thumb pointing down throughout one downward stroke', () => {
  expect(buildMotion(recipe)).toEqual(draft);
  const {frames} = parseJsonMotionDocument(draft);
  expect(frames).toHaveLength(28);
  expect(draft.publicationReview.status).toBe('draft');
  expect(draft.avatarProfile.rigLeftForearmFollowUpperArmRoll).toBe(true);
  expect(draft.avatarProfile.rigLeftForearmAxialRollDegrees).toBe(recipe.forearmRollDegrees);

  const first = frames[0].bodyHands;
  const last = frames[frames.length - 1].bodyHands;
  for (const [index, frame] of frames.entries()) {
    const {bodyHands} = frame;
    const thumb = bodyHands[37];
    const wrist = bodyHands[33];
    expect(thumb[1] - wrist[1]).toBeGreaterThan(Math.abs(thumb[0] - wrist[0]));
    if (index > 0) {
      expect(bodyHands[15][1]).toBeGreaterThanOrEqual(frames[index - 1].bodyHands[15][1]);
    }
    expect(bodyHands[16]).toEqual(first[16]);
  }
  expect(last[37][1] - first[37][1]).toBeCloseTo(recipe.stroke.wristDrop);
});

it('lowers both mouth corners and raises the inner brows during MAL', () => {
  const motion = parseJsonMotionDocument(draft);
  const peakFrame = 12;
  const expression = capturedFacePresentation(
    motion.frames[peakFrame].face,
    motion.frames[0].face,
    capturedFaceCalibration(motion),
  );
  expect(expression?.leftMouthCornerDrop).toBeGreaterThan(0.8);
  expect(expression?.rightMouthCornerDrop).toBeGreaterThan(0.8);
  expect(riggedFacialEditAtFrame(draft.avatarProfile.rigHandKeyframes, peakFrame).browRaise)
    .toBeGreaterThan(0.8);
});

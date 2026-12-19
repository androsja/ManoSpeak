import fs from 'node:fs';
import path from 'node:path';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'preguntar.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'preguntar.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-preguntar-motion-draft.cjs');

describe('Authored PREGUNTAR draft (INSOR page 455)', () => {
  it('rebuilds a playable JSON draft from the authored recipe', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(35);
    expect(motion.publicationReview.status).toBe('draft');
  });

  it.each([
    'pregunto',
    'preguntó',
    'preguntaremos',
    'preguntando',
    'hacer una pregunta',
    'formular preguntas',
  ])('maps %s to the installed PREGUNTAR sign', phrase => {
    const plan = resolveInstalledSignPlan(phrase, [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['PREGUNTAR']);
  });

  it('starts with the index pad at the chin and moves the dominant hand forward', () => {
    const {avatarProfile, frames} = motion;
    expect(avatarProfile).toMatchObject({
      activeHand: 'right',
      contactAnchor: 'chin',
      contactStartFrame: 0,
      contactEndFrame: 3,
      rigContactLandmark: 8,
    });
    const wristDepth = (frame: number) => frames[frame].bodyHands[16][2];
    const lastContact = wristDepth(avatarProfile.contactEndFrame);
    const middle = wristDepth(11);
    const endFrame = recipe.strokeEndFrame - recipe.initialPoseFrame;
    const end = wristDepth(endFrame);
    expect(lastContact).toBeCloseTo(wristDepth(0), 4);
    expect(middle).toBeLessThan(lastContact - 0.1);
    expect(end).toBeLessThan(middle - 0.08);
    expect(end).toBeLessThan(lastContact - 0.28);
    expect(wristDepth(frames.length - 1)).toBeCloseTo(end, 4);
    expect(frames[0].bodyHands[15]).toEqual(frames[frames.length - 1].bodyHands[15]);
  });

  it('flexes the index during the forward stroke and holds it fully extended at the end', () => {
    const {avatarProfile, frames} = motion;
    const rightPose = (frame: number) => riggedHandsEditPoseAtFrame(
      avatarProfile.rigHandKeyframes,
      frame,
    ).right;
    const start = rightPose(0);
    const bend = rightPose(20);
    const end = rightPose(frames.length - 1);
    expect(start.fingerJoints.index[1]).toBeLessThan(0.15);
    expect(bend.fingerJoints.index[1]).toBeGreaterThan(0.5);
    expect(rightPose(24).fingerJoints.index[1]).toBeLessThan(bend.fingerJoints.index[1]);
    expect(rightPose(27).fingerJoints.index).toEqual([0, 0, 0]);
    expect(end.fingerJoints.index).toEqual([0, 0, 0]);
    expect(end.fingerJoints.middle).toEqual(start.fingerJoints.middle);
  });
});

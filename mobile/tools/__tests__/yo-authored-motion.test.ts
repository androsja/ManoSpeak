import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'yo.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'yo.motion.json'));
const motion = JSON.parse(bytes.toString());
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-yo-motion-draft.cjs');

describe('Authored YO draft (INSOR page 15 / PDF page 67)', () => {
  it('rebuilds deterministic frames from the authored recipe with no captured face', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(12);
    expect(motion.frames.every((frame: MotionFrame) => frame.face.flat().every(value => value === 0)
      && frame.bodyHands.length === 75 && frame.bodyHands.flat().every(Number.isFinite))).toBe(true);
    expect(motion.publicationReview.status).toBe('draft');
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(25000);
  });

  it("raises the right hand in configuration '1', then turns inward to point at the center of the chest", () => {
    const start = motion.frames[0].bodyHands;
    const approach = motion.frames[3].bodyHands;
    const touchStart = motion.frames[10].bodyHands;
    const touchEnd = motion.frames[11].bodyHands;

    // Starts mid-raise (trimmed from frame 8) and ends on chest contact (trimmed at frame 19).
    expect(start[16][1]).toBeLessThan(1.3);
    expect(touchStart[15]).toEqual(start[15]);

    // Approach displays extended '1' index clearly; chest-touch turns deeper toward the sternum.
    expect(approach[16][1]).toBeLessThan(0.88);
    expect(approach[54 + 8][0]).toBeGreaterThan(approach[54][0] + 0.09);
    expect(touchStart[16][0]).toBeGreaterThan(approach[16][0] + 0.02);
    expect(touchStart[16][2]).toBeGreaterThan(approach[16][2] + 0.02);
    expect(touchStart[54 + 8][2]).toBeGreaterThan(touchStart[54][2] + 0.08);
    expect(touchStart[54 + 8][2]).toBeGreaterThan(approach[54 + 8][2] + 0.03);

    // Ends steady on the chest contact pose.
    expect(touchEnd[16]).toEqual(touchStart[16]);

    // Index stays extended while middle/ring/pinky curl into a compact fist and thumb folds closed.
    const keyframes = motion.avatarProfile.rigHandKeyframes;
    const approachPose = riggedHandsEditPoseAtFrame(keyframes, 3);
    const touchPose = riggedHandsEditPoseAtFrame(keyframes, 11);
    expect(approachPose.right.fingerJoints.index).toEqual([0, 0, 0]);
    expect(touchPose.right.fist).toBe(0);
    expect(touchPose.right.fingerJoints.index.every(curl => curl <= 0.05)).toBe(true);
    expect(touchPose.right.fingerJoints.middle[1]).toBe(1);
    expect(touchPose.right.fingerJoints.ring[1]).toBe(1);
    expect(touchPose.right.fingerJoints.pinky[1]).toBe(1);
    expect(touchPose.right.fingerJoints.thumb[1]).toBeGreaterThan(0.8);
  });

  it.each(['YO', 'yo'])(
    'resolves the speech alias %s to YO',
    form => {
      const plan = resolveInstalledSignPlan(form, [recipe.releaseMetadata]);
      expect(plan.tokens.map(token => token.gloss)).toEqual(['YO']);
    },
  );

  it('keeps the approved sign in published_signs.json while draft is updated', () => {
    expect(motion.publicationReview.status).toBe('draft');
    const catalog = JSON.parse(fs.readFileSync(path.resolve(directory, '../../published_signs.json'), 'utf8'));
    const released = JSON.parse(
      fs.readFileSync(path.resolve(directory, '../../yo.motion.json'), 'utf8'),
    );
    expect(catalog.publishedGlosses).toContain('YO');
    expect(released.publicationReview?.status).toBe('approved');
  });
});

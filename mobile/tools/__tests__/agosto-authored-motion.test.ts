import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedFacialEditAtFrame} from '../../src/services/AvatarMotionPresentation';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'agosto.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'agosto.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-agosto-motion-draft.cjs');

describe('Authored AGOSTO draft (owner-recorded kite-flying variant)', () => {
  it('rebuilds deterministic v2 frames and leaves uncaptured face landmarks at zero', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(56);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('flies an invisible kite overhead with a closed fist and upward gaze', () => {
    const frames = motion.frames as MotionFrame[];
    const wristYs = frames.map(frame => frame.bodyHands[16][1]);
    const elbowYs = frames.map(frame => frame.bodyHands[14][1]);

    // Starts exactly at source frame 6 (200 ms), with the hand already raised.
    const untrimmed = buildMotion({...recipe, trimStartFrame: 0, trimEndFrame: undefined});
    expect(recipe.trimStartFrame).toBe(6);
    expect(recipe.trimEndFrame).toBe(61);
    expect(frames).toEqual(untrimmed.frames.slice(6, 62));
    expect(wristYs[0]).toBeLessThan(0.5);
    expect(frames[0].headOrientation?.pitch).toBeLessThan(-0.15);
    for (const frame of [0, 1, 3, 30, 52, 55]) {
      const trimmed = riggedFacialEditAtFrame(motion.avatarProfile.rigHandKeyframes, frame);
      const source = riggedFacialEditAtFrame(untrimmed.avatarProfile.rigHandKeyframes, frame + 6);
      expect(trimmed.browRaise).toBeCloseTo(source.browRaise, 1);
    }

    // Ends with the hand still raised, before it lowers to rest.
    expect(wristYs[frames.length - 1]).toBeLessThan(0.5);

    // At peak positions, right elbow is lifted near shoulder height and wrist is above head level.
    expect(elbowYs[3]).toBeLessThan(0.66);
    expect(wristYs[3]).toBeLessThan(0.4);

    // Five clear rhythmic kite-string tugs (up = smaller y, tug down = larger y).
    const peaks = [3, 13, 23, 34, 44];
    const tugs = [8, 18, 29, 39, 49];
    for (let i = 0; i < peaks.length; i++) {
      expect(wristYs[tugs[i]] - wristYs[peaks[i]]).toBeGreaterThan(0.06);
      expect(frames[tugs[i]].bodyHands[16][2] - frames[peaks[i]].bodyHands[16][2]).toBeGreaterThan(0.05);
    }

    // Active-phase head tilts upward (negative pitch) and turns toward the raised right hand.
    expect(frames[18].headOrientation?.pitch).toBeLessThan(-0.2);
    expect(frames[18].headOrientation?.yaw).toBeLessThan(-0.05);

    // Precision index-thumb pinch gripping the kite string, with middle/ring/pinky softly relaxed.
    for (const frame of [frames[3], frames[8], frames[23]]) {
      const hand = frame.bodyHands;
      const thumbTip = hand[58];
      const indexTip = hand[62];
      const pinchDist = Math.hypot(...thumbTip.map((v, axis) => v - indexTip[axis]));
      expect(pinchDist).toBeLessThan(0.015);
      // Left arm remains resting at the side.
      expect(frame.bodyHands[15][1]).toBeGreaterThan(frame.bodyHands[23][1]);
    }

    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(motion.avatarProfile.forceTwoHands).toBe(false);
    expect(motion.avatarProfile.rigRightHandShape).toBe('captured');
    expect(motion.avatarProfile.rigRightForearmFollowUpperArmRoll).toBe(true);
    expect(riggedFacialEditAtFrame(motion.avatarProfile.rigHandKeyframes, 19)).toMatchObject({
      browRaise: 0.2,
      eyeWidening: 0.06,
      mouthPucker: 0,
      mouthOpening: 0,
    });
    expect(riggedFacialEditAtFrame(motion.avatarProfile.rigHandKeyframes, 55).browRaise).toBeGreaterThan(0.1);
  });

  it('resolves the speech alias agosto to AGOSTO', () => {
    const plan = resolveInstalledSignPlan('agosto', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['AGOSTO']);
  });
});

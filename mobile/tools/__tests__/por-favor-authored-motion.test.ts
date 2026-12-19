import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const recipe = JSON.parse(
  fs.readFileSync(path.join(directory, 'por-favor.authoring.json'), 'utf8'),
);
const bytes = fs.readFileSync(path.join(directory, 'por-favor.motion.json'));
const motion = parseJsonMotionDocument(JSON.parse(bytes.toString()));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-por-favor-motion-draft.cjs') as {
  buildMotion: (recipe: unknown) => typeof motion & {
    publicationReview: {status: string};
    authoring: {referencePage: number; referencePdfPage: number; strokes: Array<{fromMs: number; toMs: number}>};
    avatarProfile: {
      activeHand: string;
      forceTwoHands: boolean;
      rigRightHandShape: string;
    };
  };
};

describe('Authored POR FAVOR draft (INSOR page 491 / PDF page 543)', () => {
  it('rebuilds deterministic v2 draft frames without recorded facial landmarks', () => {
    const rebuilt = buildMotion(recipe);
    expect(rebuilt).toEqual(JSON.parse(bytes.toString()));
    expect(rebuilt.publicationReview.status).toBe('draft');
    expect(rebuilt.authoring.referencePage).toBe(491);
    expect(rebuilt.authoring.referencePdfPage).toBe(543);
    expect(motion.frames).toHaveLength(73);
    expect(
      motion.frames.every(frame => frame.face.length === 468 && frame.face.flat().every(value => value === 0)),
    ).toBe(true);
    expect(motion.frames[0]).toEqual(motion.frames[72]);
  });

  it('uses a right-hand compact fist with a stationary resting left arm and clean hand tracking', () => {
    expect(motion.avatarProfile?.activeHand).toBe('right');
    expect(motion.avatarProfile?.forceTwoHands).toBe(false);
    expect(motion.avatarProfile?.rigRightHandShape).toBe('fist');
    const restingLeftHand = motion.frames[0].bodyHands.slice(33, 54);
    expect(
      motion.frames.every(frame =>
        JSON.stringify(frame.bodyHands.slice(33, 54)) === JSON.stringify(restingLeftHand),
      ),
    ).toBe(true);
    expect(restingLeftHand[0]).toEqual(recipe.restPose.leftWrist);

    for (const handStart of [33, 54] as const) {
      const hands = motion.frames.map(frame => frame.bodyHands.slice(handStart, handStart + 21));
      const trackingAudit = auditCapturedHandTracking(hands);
      expect(trackingAudit.validFrameCount).toBe(73);
      expect(trackingAudit.palmOrientationFlipFrames).toEqual([]);
      expect(trackingAudit.palmCollapseFrames).toEqual([]);
      expect(trackingAudit.phalanxOutlierFrames).toEqual([]);
    }
  });

  it('traces two frontal XY circles centered on the chest with palm facing back toward the torso', () => {
    // Circle phase spans frames 14..49 (2 turns of 18 frames each).
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 14; i <= 49; i += 1) {
      const wrist = motion.frames[i].bodyHands[16];
      const hand = motion.frames[i].bodyHands.slice(54, 75);
      xs.push(wrist[0]);
      ys.push(wrist[1]);

      // Centered over sternum (x ≈ 0.50), chest height (y ≈ 0.865), clear in front of torso (z = -0.39).
      expect(wrist[0]).toBeGreaterThan(0.43);
      expect(wrist[0]).toBeLessThan(0.57);
      expect(wrist[1]).toBeGreaterThan(0.79);
      expect(wrist[1]).toBeLessThan(0.92);
      expect(wrist[2]).toBeCloseTo(-0.39, 3);

      // Palm faces back toward chest (+Z): dorsal normal cross(forward, across) points toward camera (-Z).
      const forward = hand[9].map((v, axis) => v - hand[0][axis]);
      const across = hand[5].map((v, axis) => v - hand[17][axis]);
      const dorsalZ = forward[0] * across[1] - forward[1] * across[0];
      expect(dorsalZ).toBeLessThan(-0.001);
    }

    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.095);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.08);

    // Turn 1 start (frame 14) aligns with Turn 2 start (frame 32) and hold start (frame 50).
    expect(motion.frames[14].bodyHands[16]).toEqual(motion.frames[32].bodyHands[16]);
    expect(motion.frames[50].bodyHands[16]).toEqual(motion.frames[14].bodyHands[16]);

    // Counter-clockwise sweep on screen from bottom (6h): quarter turn (frame 14 -> ~18-19) moves toward +X (avatar left) and upward (-Y).
    expect(motion.frames[18].bodyHands[16][0]).toBeGreaterThan(motion.frames[14].bodyHands[16][0]);
    expect(motion.frames[18].bodyHands[16][1]).toBeLessThan(motion.frames[14].bodyHands[16][1]);
    // Half turn (frame 23) reaches top of circle (minimum Y).
    expect(motion.frames[23].bodyHands[16][1]).toBeLessThan(motion.frames[14].bodyHands[16][1] - 0.075);
  });

  it('starts and ends smoothly at the right-hip rest pose and keeps payload compact', () => {
    expect(motion.frames[0].bodyHands[16]).toEqual(recipe.restPose.rightWrist);
    expect(motion.frames[72].bodyHands[16]).toEqual(recipe.restPose.rightWrist);
    // Left arm rests below the hip on the left side.
    expect(motion.frames[0].bodyHands[15][0]).toBeGreaterThan(motion.frames[0].bodyHands[23][0]);
    expect(motion.frames[0].bodyHands[15][1]).toBeGreaterThan(motion.frames[0].bodyHands[23][1]);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(60_000);
  });
});

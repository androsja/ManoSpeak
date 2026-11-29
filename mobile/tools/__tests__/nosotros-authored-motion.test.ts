import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const bytes = fs.readFileSync(path.join(directory, 'nosotros.motion.json'));
const motion = JSON.parse(bytes.toString());
const recipe = JSON.parse(
  fs.readFileSync(path.join(directory, 'nosotros.authoring.json'), 'utf8'),
);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-nosotros-motion-draft.cjs');

describe('Authored NOSOTROS draft (INSOR page 11 / PDF page 63)', () => {
  it('rebuilds deterministic draft frames from the authored recipe with zero facial placeholders', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(motion.publicationReview?.status).toBe('draft');
    expect(motion.frames).toHaveLength(61);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(61);
    expect(
      motion.frames.every(
        (frame: MotionFrame) =>
          frame.bodyHands.length === 75
          && frame.face.length === 468
          && frame.face.flat().every((value: number) => value === 0)
          && frame.bodyHands.flat().every(Number.isFinite),
      ),
    ).toBe(true);
    expect(motion.frames[0]).toEqual(motion.frames[60]);
  });

  it('sweeps a wide 1 handshape semicircle from lower right shoulder across the front space to lower left shoulder', () => {
    const startShoulder = motion.frames[15].bodyHands;
    const midArc = motion.frames[30].bodyHands;
    const leftWideArc = motion.frames[37].bodyHands;
    const endShoulder = motion.frames[45].bodyHands;

    // Wide shoulder-to-shoulder span: starts near right shoulder (x <= 0.32), sweeps wide left (x >= 0.56).
    expect(startShoulder[16][0]).toBeLessThanOrEqual(0.32);
    expect(leftWideArc[16][0]).toBeGreaterThanOrEqual(0.58);
    expect(endShoulder[16][0]).toBeGreaterThanOrEqual(0.55);

    // Semicircle opens wide forward and visibly dips downward before rising to the left shoulder.
    expect(midArc[16][2]).toBeLessThan(startShoulder[16][2] - 0.18);
    expect(midArc[16][2]).toBeLessThan(endShoulder[16][2] - 0.18);
    expect(midArc[16][1]).toBeGreaterThan(startShoulder[16][1] + 0.16);
    expect(midArc[16][1]).toBeGreaterThan(endShoulder[16][1] + 0.16);

    // Right elbow stays abducted cleanly outward at shoulder/chest start.
    expect(startShoulder[14][0]).toBeLessThan(0.12);
    expect(startShoulder[14][1]).toBeLessThan(0.82);

    // Start and end point downward (+Y) onto lower right shoulder and diagonally down-left onto lower left shoulder.
    expect(startShoulder[54 + 8][1]).toBeGreaterThan(startShoulder[54 + 5][1] + 0.1);
    expect(endShoulder[54 + 8][1]).toBeGreaterThan(endShoulder[54 + 5][1] + 0.08);
    expect(endShoulder[54 + 8][0]).toBeGreaterThan(endShoulder[54 + 5][0]);
    // Mouth rounds into an 'O' mouthing shape during the semicircle stroke and returns to rest.
    const handKeyframes = motion.avatarProfile.rigHandKeyframes;
    const midMouth = handKeyframes.find((kf: {frame: number}) => kf.frame === 30);
    expect(midMouth?.mouthPucker).toBeGreaterThanOrEqual(0.4);
    expect(midMouth?.mouthOpening).toBeGreaterThanOrEqual(0.2);
    expect(handKeyframes[0]?.mouthPucker).toBe(0);
    expect(handKeyframes[handKeyframes.length - 1]?.mouthOpening).toBe(0);
  });

  it('keeps compressed JSON payload compact for gzip release delivery', () => {
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(50_000);
  });
});

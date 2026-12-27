import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const bytes = fs.readFileSync(path.join(directory, 'nosotros-dos.motion.json'));
const motion = JSON.parse(bytes.toString());
const recipe = JSON.parse(
  fs.readFileSync(path.join(directory, 'nosotros-dos.authoring.json'), 'utf8'),
);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-nosotros-dos-motion-draft.cjs');

describe('Authored NOSOTROS-DOS draft (INSOR page 11 / PDF page 63)', () => {
  it('rebuilds deterministic draft frames from the authored recipe with zero facial placeholders', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(motion.publicationReview?.status).toBe('draft');
    expect(motion.frames).toHaveLength(43);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(43);
    expect(
      motion.frames.every(
        (frame: MotionFrame) =>
          frame.bodyHands.length === 75
          && frame.face.length === 468
          && frame.face.flat().every((value: number) => value === 0)
          && frame.bodyHands.flat().every(Number.isFinite),
      ),
    ).toBe(true);
  });

  it('repeats chest-to-forward movement twice in V handshape', () => {
    const touch1 = motion.frames[0].bodyHands;
    const out1 = motion.frames[11].bodyHands;
    const touch2 = motion.frames[21].bodyHands;
    const out2 = motion.frames[32].bodyHands;

    expect(out1[16][2]).toBeLessThan(touch1[16][2] - 0.25);
    expect(touch2[16][2]).toBeGreaterThan(out1[16][2] + 0.25);
    expect(out2[16][2]).toBeLessThan(touch2[16][2] - 0.25);

    // Index and middle tips are separated in V shape.
    const indexTip = touch1[54 + 8];
    const middleTip = touch1[54 + 12];
    const tipDist = Math.hypot(
      indexTip[0] - middleTip[0],
      indexTip[1] - middleTip[1],
      indexTip[2] - middleTip[2],
    );
    expect(tipDist).toBeGreaterThan(0.06);
  });

  it('keeps compressed JSON payload compact for gzip release delivery', () => {
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(50_000);
  });
});

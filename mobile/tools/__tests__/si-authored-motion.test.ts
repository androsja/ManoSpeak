import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const read = (file: string) => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
const recipe = read('si.authoring.json');
const motion = read('si.motion.json');
const {buildMotion} = require('../generate-si-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));

it('rebuilds the 46-frame SÍ draft with INSOR p.458 metadata and zero face landmarks', () => {
  expect(buildMotion(recipe)).toEqual(motion);
  const {frames} = parseJsonMotionDocument(motion);
  expect(frames).toHaveLength(46);
  expect(motion.publicationReview.status).toBe('draft');
  expect(motion.authoring.referencePage).toBe(458);
  expect(motion.authoring.referencePdfPage).toBe(510);
  expect(motion.authoring.strokes).toHaveLength(3);
  expect(frames.every(frame => frame.face.flat().every(value => value === 0))).toBe(true);
});

it('flexes the forward-facing closed fist downward three times with synchronized head nods', () => {
  const frames = motion.frames as MotionFrame[];
  const upright = frames[0];
  const nods = [11, 23, 35];
  const returns = [17, 29, 41];

  // Upright fist keeps palm facing forward (index MCP medial to pinky MCP) and knuckles up.
  expect(upright.bodyHands[59][0]).toBeGreaterThan(upright.bodyHands[71][0] + 0.04);
  expect(upright.bodyHands[59][1]).toBeLessThan(upright.bodyHands[54][1] - 0.08);
  expect(upright.headOrientation?.pitch).toBe(0);

  for (const frameIndex of nods) {
    const flexed = frames[frameIndex];
    // Wrist flexion pitches index MCP forward (-Z) and downward (+Y).
    expect(flexed.bodyHands[59][2]).toBeLessThan(upright.bodyHands[59][2] - 0.06);
    expect(flexed.bodyHands[59][1]).toBeGreaterThan(upright.bodyHands[59][1] + 0.05);
    expect(flexed.headOrientation?.pitch).toBeCloseTo(0.18, 3);
  }

  for (const frameIndex of returns) {
    expect(frames[frameIndex].bodyHands[59][1]).toBeLessThan(frames[nods[0]].bodyHands[59][1] - 0.05);
    expect(frames[frameIndex].headOrientation?.pitch).toBeLessThan(0.03);
  }

  // Right fist segment lengths remain constant across the whole animation.
  for (const {bodyHands} of frames) {
    expect(bodyHands[54]).toEqual(bodyHands[16]);
    for (const [start, end] of [[59, 60], [60, 61], [61, 62], [63, 64], [64, 65], [65, 66]]) {
      expect(distance(bodyHands[start], bodyHands[end]))
        .toBeCloseTo(distance(upright.bodyHands[start], upright.bodyHands[end]), 4);
    }
  }
});

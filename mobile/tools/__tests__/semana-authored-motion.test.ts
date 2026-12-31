import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const readJson = (file: string) => JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8'));
const recipe = readJson('semana.authoring.json');
const motion = readJson('semana.motion.json');
const {buildMotion} = require('../generate-semana-motion-draft.cjs');

describe('Authored SEMANA draft (INSOR page 152 / PDF page 204)', () => {
  it('rebuilds a runtime-compatible draft with uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(motion.frames.length);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.recipe).toBe('semana.authoring.json');
    expect(motion.authoring.referencePage).toBe(152);
    expect(motion.authoring.referencePdfPage).toBe(204);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('keeps the dominant index up over the horizontal, palm-down index', () => {
    motion.frames.forEach(({bodyHands}: MotionFrame) => {
      expect(bodyHands[62][1]).toBeLessThan(bodyHands[59][1] - 0.1);
      expect(bodyHands[41][0]).toBeLessThan(bodyHands[38][0] - 0.1);
      expect(bodyHands[41][1]).toBeCloseTo(bodyHands[38][1], 4);
    });
    expect(recipe.handBasis.left.palm[1]).toBeGreaterThan(0.7);
  });

  it('slides the palm base once from the wrist past the index tip while the other hand stays still', () => {
    const wrists = motion.frames.map(({bodyHands}: MotionFrame) => bodyHands[54]);
    const start = motion.frames[0].bodyHands;
    const end = motion.frames[motion.frames.length - 1].bodyHands;
    expect(Math.abs(start[54][0] - start[33][0])).toBeLessThan(0.03);
    // The owner asked for a slide 30% longer than the original 0.17, ending past the index tip.
    expect(start[54][0] - end[54][0]).toBeCloseTo(0.17 * 1.3, 3);
    expect(end[54][0]).toBeLessThan(end[41][0]);
    expect(end.slice(33, 54)).toEqual(start.slice(33, 54));
    wrists.forEach((wrist: number[], index: number) => {
      if (index > 0) expect(wrist[0]).toBeLessThanOrEqual(wrists[index - 1][0]);
      // The palm base stays just above the inner edge of the other hand.
      expect(start[38][1] - wrist[1]).toBeGreaterThan(0);
      expect(start[38][1] - wrist[1]).toBeLessThan(0.03);
      expect(Math.abs(start[38][2] - wrist[2])).toBeLessThan(0.05);
    });
  });
});

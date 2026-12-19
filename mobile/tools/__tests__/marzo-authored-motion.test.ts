import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'marzo.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'marzo.motion.json'), 'utf8'));
const {buildMotion} = require('../generate-marzo-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));

function palmNormalZ(frame: MotionFrame): number {
  const hand = frame.bodyHands.slice(54, 75);
  const across = hand[5].map((v, i) => v - hand[17][i]);
  const forward = hand[9].map((v, i) => v - hand[0][i]);
  const raw = [
    across[1] * forward[2] - across[2] * forward[1],
    across[2] * forward[0] - across[0] * forward[2],
    across[0] * forward[1] - across[1] * forward[0],
  ];
  return raw[2] / Math.hypot(...raw);
}

describe('Authored MARZO draft (INSOR page 136 / PDF page 188)', () => {
  it('rebuilds deterministic v2 frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(73);
    expect(motion.publicationReview.status).toBe('draft');
    expect(recipe.status).toBe('draft');
    expect(motion.frames[0]).toEqual(motion.frames.at(-1));
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('traces the three strokes of letter Z from signer left-to-right with a forward-facing palm', () => {
    const frames = motion.frames as MotionFrame[];
    const zStartTop = frames[17].bodyHands[16];
    const zEndTop = frames[26].bodyHands[16];
    const zStartBottom = frames[39].bodyHands[16];
    const zEndBottom = frames[50].bodyHands[16];

    expect(zStartTop).toEqual([0.615, 0.57, -0.36]);
    expect(zEndTop).toEqual([0.355, 0.57, -0.36]);
    expect(zStartBottom).toEqual([0.615, 0.81, -0.36]);
    expect(zEndBottom).toEqual([0.355, 0.81, -0.36]);

    // Hold briefly at each Z corner so the path stays crisp.
    expect(frames[13].bodyHands[16]).toEqual(zStartTop);
    expect(frames[28].bodyHands[16]).toEqual(zEndTop);
    expect(frames[41].bodyHands[16]).toEqual(zStartBottom);
    expect(frames[54].bodyHands[16]).toEqual(zEndBottom);

    for (let frame = 13; frame <= 54; frame += 1) {
      expect(palmNormalZ(frames[frame])).toBeLessThan(-0.98);
    }
  });

  it('forms LSC Z: index and middle extended together, ring/pinky curled, thumb across ring', () => {
    const hand: MotionFrame['bodyHands'] = motion.frames[17].bodyHands.slice(54, 75);
    // Index and middle extended straight upward and adjacent.
    expect(hand[8][1]).toBeLessThan(hand[5][1] - 0.1);
    expect(hand[12][1]).toBeLessThan(hand[9][1] - 0.11);
    expect(distance(hand[8], hand[12])).toBeLessThan(0.025);
    // Ring and pinky curled into the palm.
    [13, 17].forEach(base => {
      expect(hand[base + 3][1]).toBeGreaterThan(hand[base + 1][1] + 0.02);
      expect(hand[base + 3][2]).toBeLessThan(hand[base][2] - 0.02);
    });
    // Thumb folds across the curled ring finger.
    expect(hand[4][0]).toBeLessThan(hand[9][0]);
    expect(hand[4][2]).toBeLessThan(hand[15][2]);

    const frames = motion.frames as MotionFrame[];
    const segments: Array<[number, number]> = [
      [1, 2], [2, 3], [3, 4],
      [5, 6], [6, 7], [7, 8],
      [9, 10], [10, 11], [11, 12],
      [13, 14], [14, 15], [15, 16],
      [17, 18], [18, 19], [19, 20],
    ];
    const baseline = segments.map(([a, b]) => distance(frames[0].bodyHands[54 + a], frames[0].bodyHands[54 + b]));
    for (const frame of frames) {
      segments.forEach(([a, b], index) => {
        expect(distance(frame.bodyHands[54 + a], frame.bodyHands[54 + b])).toBeCloseTo(baseline[index], 4);
      });
    }
    const tracking = auditCapturedHandTracking(frames.map(frame => frame.bodyHands.slice(54, 75)));
    expect(tracking.palmOrientationFlipFrames).toEqual([]);
    expect(tracking.palmCollapseFrames).toEqual([]);
    expect(tracking.phalanxOutlierFrames).toEqual([]);
  });

  it('rests the left arm beside the hip and records INSOR and SignWriting citations', () => {
    motion.frames.forEach((frame: MotionFrame) => {
      expect(frame.bodyHands[15][1]).toBeGreaterThan(frame.bodyHands[23][1]);
      expect(frame.bodyHands[15][0]).toBeGreaterThan(frame.bodyHands[23][0]);
    });
    expect(motion.authoring).toMatchObject({referencePage: 136, referencePdfPage: 188});
    expect(motion.authoring.handshapeReference).toMatchObject({referencePage: 573, pdfPage: 625});
  });

  it('uses editable recipe values rather than hard-coded constants', () => {
    const shifted = JSON.parse(JSON.stringify(recipe));
    shifted.keyframes[4].rightWrist[0] += 0.02;
    const rebuilt = buildMotion(shifted);
    expect(rebuilt.frames[26].bodyHands[16][0]).toBeCloseTo(0.375, 4);
    expect(motion.frames[26].bodyHands[16][0]).toBeCloseTo(0.355, 4);
  });

  it('promotes the reviewed draft frames and profile with matching owner approval', () => {
    const approved = JSON.parse(fs.readFileSync(path.resolve(directory, '../../marzo.motion.json'), 'utf8'));
    const catalog = JSON.parse(fs.readFileSync(path.resolve(directory, '../../../data/lsc_linguistic_catalog.json'), 'utf8'));
    const published = JSON.parse(fs.readFileSync(path.resolve(directory, '../../published_signs.json'), 'utf8'));
    const entry = catalog.entries.find((candidate: {id: string}) => candidate.id === 'marzo');

    expect(approved.publicationReview.status).toBe('approved');
    expect(approved.publicationReview.approvedBy).toBe('project_owner');
    expect(Number.isFinite(Date.parse(approved.publicationReview.approvedAt))).toBe(true);
    expect(entry.review.status).toBe('approved');
    expect(entry.review.ownerApproval.approvedAt).toBe(approved.publicationReview.approvedAt);
    expect(entry.motion).toEqual({clip: 'MARZO', published: true});
    expect(published.publishedGlosses).toContain('MARZO');
    expect(approved.frames).toEqual(motion.frames);
    expect(approved.avatarProfile).toEqual(motion.avatarProfile);
    expect(parseJsonMotionDocument(approved).frames).toHaveLength(73);
    const aliases = [entry.gloss, ...entry.spanish.lemmas, ...entry.spanish.synonyms,
      ...entry.spanish.forms.map((form: {text: string}) => form.text)];
    expect(aliases).toEqual(expect.arrayContaining(recipe.releaseMetadata.speechAliases));
  });

  it.each(['marzo'])('resolves the approved alias %s', alias => {
    const plan = resolveInstalledSignPlan(alias, [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['MARZO']);
  });
});

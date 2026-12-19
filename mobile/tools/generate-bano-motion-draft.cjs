'use strict';

const fs = require('node:fs');
const path = require('node:path');

const directory = path.resolve(__dirname, '../assets/motions/drafts/conversation');
// The captured sign uses the left arm; the avatar signs it with the right arm, so the
// left-arm data is mirrored across the body midline and swapped into the right-arm slots.
const LEFT_ARM = [13, 15, 17, 19, 21, ...Array.from({length: 21}, (_, i) => 33 + i)];
const RIGHT_ARM = [14, 16, 18, 20, 22, ...Array.from({length: 21}, (_, i) => 54 + i)];
const SHOULDERS = [11, 12];
// The right arm moves as one rigid piece.
const ARM_INDICES = RIGHT_ARM;
const ARM_TRAVEL = 0.07; // 70 mm in landmark units; down is +y
const START_FRAME = 9; // the sign now begins at the forehead-contact pose (original frame 9, ~311 ms)
const HOLD_START_FRAME = 0;
const TOTAL_FRAMES = 33;
// Arm drop below the start pose as a fraction of ARM_TRAVEL: down, up, down, up.
const PULSES = [0, 1, 0, 1, 0];
const round = value => Math.round(value * 100000) / 100000;

function pulseAt(frame) {
  if (frame < HOLD_START_FRAME) return 0;
  const span = TOTAL_FRAMES - 1 - HOLD_START_FRAME;
  const position = ((frame - HOLD_START_FRAME) / span) * (PULSES.length - 1);
  const index = Math.min(PULSES.length - 2, Math.floor(position));
  const linear = position - index;
  const smooth = linear * linear * (3 - 2 * linear);
  return PULSES[index] + (PULSES[index + 1] - PULSES[index]) * smooth;
}

function buildMotion(source) {
  const frames = source.frames.slice(START_FRAME).map(frame => JSON.parse(JSON.stringify(frame)));
  while (frames.length < TOTAL_FRAMES) {
    frames.push(JSON.parse(JSON.stringify(frames[frames.length - 1])));
  }
  frames.forEach(frame => {
    const points = frame.bodyHands;
    const midline = (points[SHOULDERS[0]][0] + points[SHOULDERS[1]][0]) / 2;
    const leftOriginal = LEFT_ARM.map(point => points[point]);
    const rightOriginal = RIGHT_ARM.map(point => points[point]);
    LEFT_ARM.forEach((point, slot) => {
      points[point] = rightOriginal[slot]; // left arm now rests
    });
    RIGHT_ARM.forEach((point, slot) => {
      const mirrored = leftOriginal[slot].slice();
      mirrored[0] = round(2 * midline - mirrored[0]);
      points[point] = mirrored;
    });
  });
  frames.forEach((frame, index) => {
    const shift = ARM_TRAVEL * pulseAt(index);
    ARM_INDICES.forEach(point => {
      const landmark = frame.bodyHands[point];
      landmark[1] = round(landmark[1] + shift);
    });
  });
  return {
    ...source,
    frames,
    avatarProfile: {
      ...source.avatarProfile,
      activeHand: 'right',
      rigRightHandShape: 'captured',
      // Flat right hand with the thumb folded in against the palm (not visible from the front).
      rigHandKeyframes: [{
        frame: 0,
        transitionFrames: 0,
        right: {thumbExtension: 0, fingerJoints: {thumb: [0.7, 0.8, 0.7]}},
      }],
      contactStartFrame: Math.max(0, source.avatarProfile.contactStartFrame - START_FRAME),
      contactEndFrame: Math.max(0, source.avatarProfile.contactEndFrame - START_FRAME),
    },
    publicationReview: {
      status: 'draft',
      scope: 'BAÑO whole-arm vertical bounce revision (two 70 mm drop-and-rise cycles, thumb folded against the palm) requested by the owner. Awaiting owner visual approval.',
    },
  };
}

function build() {
  const source = JSON.parse(fs.readFileSync(path.join(directory, 'bano.source.motion.json'), 'utf8'));
  fs.writeFileSync(path.join(directory, 'bano.motion.json'), `${JSON.stringify(buildMotion(source))}\n`);
}

if (require.main === module) build();
module.exports = {buildMotion};

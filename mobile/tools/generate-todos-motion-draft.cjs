'use strict';

const fs = require('node:fs');
const path = require('node:path');

const directory = path.resolve(__dirname, '../assets/motions/drafts/conversation');
const round = value => Math.round(value * 100000) / 100000;
const lerp = (from, to, t) => from + (to - from) * t;

function unit(vector) {
  const length = Math.hypot(...vector);
  if (length < 1e-6) throw new Error('Degenerate hand orientation in TODOS');
  return vector.map(value => value / length);
}

function compactFive({wrist, direction, thumbSide}) {
  // The fingers pass through a camera-facing pose as the wrist bends down.
  const forward = unit(direction);
  const along = thumbSide.reduce((sum, v, i) => sum + v * forward[i], 0);
  const across = unit(thumbSide.map((v, i) => v - along * forward[i]));
  const point = (u, v) => wrist.map((value, axis) => round(
    value + across[axis] * u + forward[axis] * v,
  ));
  const points = [[...wrist]];

  // The thumb stays extended away from the four joined fingers.
  [[0.03, 0.02], [0.052, 0.052], [0.071, 0.081], [0.085, 0.108]]
    .forEach(([u, v]) => points.push(point(u, v)));

  // Keep the knuckles spaced and bring the four fingers together at the tips.
  const fingerOffsets = [0.022, 0.008, -0.008, -0.022];
  const lengths = [0.19, 0.205, 0.195, 0.175];
  fingerOffsets.forEach((offset, finger) => {
    [0.2, 0.48, 0.76, 1].forEach(progress => {
      points.push(point(offset * lerp(1.1, 0.63, progress), lengths[finger] * progress));
    });
  });
  return points;
}

function interpolateVector(keys, start, field, t) {
  const end = start + 1;
  const span = keys[end].ms - keys[start].ms;
  const tangent = (index, axis) => {
    if (index === 0 || index === keys.length - 1) return 0;
    const previous = keys[index - 1];
    const next = keys[index + 1];
    return span * (next[field][axis] - previous[field][axis]) / (next.ms - previous.ms);
  };
  const eased = t * t * (3 - 2 * t);
  return keys[start][field].map((value, axis) => round(
    lerp(value, keys[end][field][axis], eased)
      + t * (1 - t) * ((1 - t) * tangent(start, axis) - t * tangent(end, axis)),
  ));
}

function poseAt(keys, ms) {
  const end = keys.findIndex(key => key.ms > ms);
  if (end === -1) return keys.at(-1);
  const start = end - 1;
  const t = (ms - keys[start].ms) / (keys[end].ms - keys[start].ms);
  return {
    wrist: interpolateVector(keys, start, 'wrist', t),
    elbow: interpolateVector(keys, start, 'elbow', t),
    direction: interpolateVector(keys, start, 'direction', t),
    thumbSide: interpolateVector(keys, start, 'thumbSide', t),
  };
}

function buildFrames(recipe) {
  const totalFrames = Math.round((recipe.durationMs * recipe.fps) / 1000);
  const frames = [];
  for (let frameIndex = 0; frameIndex <= totalFrames; frameIndex++) {
    const ms = frameIndex * 1000 / recipe.fps;
    const left = poseAt(recipe.leftKeyframes, ms);
    const right = poseAt(recipe.keyframes, ms);
    const bodyHands = Array.from({length: 75}, () => [0, 0, 0]);
    bodyHands[11] = [0.71, 0.68, 0];
    bodyHands[12] = [0.29, 0.68, 0];
    bodyHands[23] = [0.59, 1.15, 0];
    bodyHands[24] = [0.41, 1.15, 0];

    bodyHands[13] = left.elbow;
    bodyHands[14] = right.elbow;
    bodyHands[15] = left.wrist;
    bodyHands[16] = right.wrist;

    compactFive(left)
      .forEach((point, index) => { bodyHands[33 + index] = point; });
    compactFive(right)
      .forEach((point, index) => { bodyHands[54 + index] = point; });

    frames.push({
      bodyHands,
      face: Array.from({length: 468}, () => [0, 0, 0]),
      headOrientation: {yaw: 0, pitch: 0, roll: 0},
    });
  }
  return frames;
}

function buildMotion(recipe) {
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.referenceCitation,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR Diccionario básico de la lengua de señas colombiana, TODOS entry, PDF page 65 (printed page 13), with owner-provided YouTube reference stills; awaiting owner visual and linguistic review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'todos.authoring.json',
      referenceFile: recipe.referenceFile,
      referencePdfPage: recipe.referencePdfPage,
      referencePrintedPage: recipe.referencePrintedPage,
      ownerVisualReference: recipe.ownerVisualReference,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 0, toMs: recipe.strokeDurationMs}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightPalmScaleMin: 0.9,
      rigRightPalmScaleMax: 0.9,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
    },
    frames: buildFrames(recipe),
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'todos.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'todos.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`TODOS: ${motion.frames.length} INSOR-based authored frames; draft only.`);
}

module.exports = {buildMotion};

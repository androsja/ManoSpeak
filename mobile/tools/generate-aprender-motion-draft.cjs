'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames: buildBodyFrames} = require('./generate-querer-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/courtesy');
const round = value => Math.round(value * 100000) / 100000;
const normalize = vector => {
  const length = Math.hypot(...vector);
  if (length < 1e-8) throw new Error('An authored hand basis must have a nonzero axis.');
  return vector.map(value => value / length);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const distance = (a, b) => Math.hypot(...a.map((value, axis) => value - b[axis]));

function solveChain(seed, lengths, target) {
  const root = seed[0];
  const points = seed.map(point => [...point]);
  const reach = lengths.reduce((sum, length) => sum + length, 0);
  if (distance(root, target) >= reach) {
    const direction = normalize(target.map((value, axis) => value - root[axis]));
    lengths.forEach((length, index) => {
      points[index + 1] = points[index].map((value, axis) => value + direction[axis] * length);
    });
    return points;
  }
  for (let iteration = 0; iteration < 100; iteration++) {
    points[3] = [...target];
    for (let index = 2; index >= 0; index--) {
      const direction = normalize(points[index].map((value, axis) => value - points[index + 1][axis]));
      points[index] = points[index + 1].map((value, axis) => value + direction[axis] * lengths[index]);
    }
    points[0] = [...root];
    for (let index = 0; index < 3; index++) {
      const direction = normalize(points[index + 1].map((value, axis) => value - points[index][axis]));
      points[index + 1] = points[index].map((value, axis) => value + direction[axis] * lengths[index]);
    }
    if (distance(points[3], target) < 1e-8) break;
  }
  return points;
}

function solveFinger(root, lengths, target) {
  // Flex both interphalangeal joints in one plane. An unconstrained FABRIK
  // chain can reach the same tip with a sideways or backwards knuckle.
  const delta = target.map((value, axis) => value - root[axis]);
  const horizontal = Math.hypot(delta[0], delta[1]);
  const reach = Math.hypot(horizontal, delta[2]);
  const direction = horizontal > 1e-8 ? [delta[0] / horizontal, delta[1] / horizontal] : [0, 1];
  const endpoint = pip => [
    lengths[0] + lengths[1] * Math.cos(pip) + lengths[2] * Math.cos(pip * 1.65),
    lengths[1] * Math.sin(pip) + lengths[2] * Math.sin(pip * 1.65),
  ];
  let lower = 0;
  let upper = 110 * Math.PI / 180;
  for (let iteration = 0; iteration < 60; iteration++) {
    const middle = (lower + upper) / 2;
    if (Math.hypot(...endpoint(middle)) > reach) lower = middle;
    else upper = middle;
  }
  const pip = (lower + upper) / 2;
  const localTip = endpoint(pip);
  const mcp = Math.atan2(delta[2], horizontal) - Math.atan2(localTip[1], localTip[0]);
  const points = [[...root]];
  [mcp, mcp + pip, mcp + pip * 1.65].forEach((angle, joint) => {
    points.push(points[joint].map((value, axis) => value + lengths[joint] * (
      axis === 2 ? Math.sin(angle) : direction[axis] * Math.cos(angle)
    )));
  });
  return points;
}

function calibratedHand(shape, calibration, pinchTarget, tipOffsets) {
  const gatheredTarget = calibration.concaveFingertips.reduce((sum, point) => (
    sum.map((value, axis) => value + point[axis] / calibration.concaveFingertips.length)
  ), [0, 0, 0]);
  return [[0, 0, 0], ...calibration.chains.flatMap(({root, lengths}, finger) => {
    const points = [[...root]];
    let bend = 0;
    lengths.forEach((length, joint) => {
      let direction;
      if (finger === 0) {
        direction = normalize(
          calibration.concaveThumbTip
            ? [[0.5, 0.5, 0.65], [0.2, 0.75, 0.6], [-0.15, 0.85, 0.5]][joint]
            : [[0.8, 0.6, 0.15], [0.3, 0.9, 0.2], [-0.2, 0.95, 0.2]][joint],
        );
      } else {
        const jointAngle = shape.fingerJointAngles?.[joint] ?? [35, 55, 25][joint] * shape.curl;
        bend += jointAngle * Math.PI / 180;
        direction = [0, Math.cos(bend), Math.sin(bend)];
      }
      points.push(points[joint].map((value, axis) => value + direction[axis] * length));
    });
    if (finger !== 0 && shape.fingerJointAngles) return points;
    const startTarget = finger === 0 && calibration.concaveThumbTip
      ? calibration.concaveThumbTip
      : finger > 0 && calibration.concaveFingertips
        ? calibration.concaveFingertips[finger - 1]
        : points[3];
    const target = startTarget.map((value, axis) => {
      const gathered = finger > 0
        ? value + (gatheredTarget[axis] + (tipOffsets?.[finger]?.[axis] ?? 0) - value) * shape.gather
        : value;
      const closedTarget = pinchTarget[axis] + (tipOffsets?.[finger]?.[axis] ?? 0);
      return gathered + (closedTarget - gathered) * shape.pinch;
    });
    // Match the avatar's real phalanx lengths: coincident source tips alone do not close the rendered hand.
    return finger === 0 ? solveChain(points, lengths, target) : solveFinger(root, lengths, target);
  })];
}

function shapeAtFrame(keys, frame, side) {
  let previous = keys[0];
  for (const target of keys.slice(1)) {
    if (frame >= target.frame) { previous = target; continue; }
    const start = Math.max(previous.frame, target.frame - target.transitionFrames);
    const linear = Math.max(0, Math.min(1, (frame - start) / Math.max(1, target.frame - start)));
    const amount = linear * linear * (3 - 2 * linear);
    return Object.fromEntries(['curl', 'gather', 'pinch'].map(field => [
      field, (previous[side][field] ?? 0)
        + ((target[side][field] ?? 0) - (previous[side][field] ?? 0)) * amount,
    ]));
  }
  return previous[side];
}

function authoredHand(open, side, shape, pinchTarget, calibration, tipOffsets) {
  const wrist = open[0];
  const forward = normalize(open[5].map((value, axis) => (value + open[17][axis]) / 2 - wrist[axis]));
  const thumbSign = side === 'right' ? 1 : -1;
  const across = normalize(open[5].map((value, axis) => (
    value - open[17][axis] - forward[axis] * 0.004
  ) / (0.07 * thumbSign)));
  const palm = cross(forward, across).map(value => value * (side === 'right' ? -1 : 1));
  const point = (u, v, w) => wrist.map((value, axis) => round(
    value + across[axis] * u * thumbSign + forward[axis] * v + palm[axis] * w,
  ));
  if (calibration) return calibratedHand(shape, calibration, pinchTarget, tipOffsets).map(coords => point(...coords));
  const gatheredTarget = [0, 0.12, 0.035];
  const blend = (coords, progress, gather = false) => coords.map((value, axis) => {
    const gathered = gather
      ? value + (gatheredTarget[axis] - value) * (shape.gather ?? 0) * progress
      : value;
    return gathered + (pinchTarget[axis] - gathered) * (shape.pinch ?? 0) * progress;
  });
  const result = [[...wrist]];
  [[0.025, 0.015, 0], [0.05, 0.03, 0.005], [0.07, 0.045, 0.01], [0.085, 0.06, 0.01]]
    .forEach((coords, index) => result.push(point(...blend(coords, [0, 0.2, 0.6, 1][index]))));
  [0.035, 0.012, -0.012, -0.035].forEach((lateral, finger) => {
    const length = [0.16, 0.18, 0.165, 0.14][finger];
    let along = length * 0.2;
    let depth = 0;
    let bend = 0;
    let previousProgress = 0.2;
    [0.2, 0.52, 0.8, 1].forEach((progress, joint) => {
      if (joint > 0) {
        bend += [35, 55, 25][joint - 1] * shape.curl * Math.PI / 180;
        const segmentLength = length * (progress - previousProgress);
        along += segmentLength * Math.cos(bend);
        depth += segmentLength * Math.sin(bend);
      }
      previousProgress = progress;
      const coords = [lateral, along, depth];
      result.push(point(...blend(coords, [0, 0.15, 0.6, 1][joint], true)));
    });
  });
  return result;
}

function buildMotion(recipe) {
  const frames = buildBodyFrames(recipe);
  frames.forEach(({bodyHands}, frame) => {
    for (const [side, offset] of [['left', 33], ['right', 54]]) {
      const open = bodyHands.slice(offset, offset + 21);
      authoredHand(open, side, shapeAtFrame(recipe.handKeyframes, frame, side), recipe.pinchTarget,
        side === 'right' ? recipe.rightHandRigCalibration : undefined, recipe.pinchTipOffsets)
        .forEach((point, index) => { bodyHands[offset + index] = point; });
    }
  });
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 115 (PDF page 167), Q configuration on page LI (PDF page 51); awaiting owner visual approval.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'aprender.authoring.json',
      referencePage: recipe.referencePage,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 433, toMs: recipe.durationMs}],
      contactReferences: recipe.contactReferences,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigLeftForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 0.88,
      rigRightPalmScaleMax: 0.88,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      // Forehead and initial palm placement are authored directly in shoulder-relative landmarks, without synthetic face landmarks or inter-hand depth overrides.
      contactAnchor: 'none',
      // Preserve the authored finger trajectories and forehead contact pose pending visual approval.
      rigHandKeyframes: recipe.handKeyframes.map(({frame, transitionFrames, rightRig = {}}) => ({
        frame,
        transitionFrames,
        smile: 0.1,
        left: {fist: 0},
        right: {
          fist: 0,
          ...(rightRig.fingers ? {fingers: rightRig.fingers} : {}),
          ...(rightRig.thumbExtension === undefined ? {} : {thumbExtension: rightRig.thumbExtension}),
          fingerSplayDegrees: rightRig.fingerSplayDegrees ?? 0,
          fingerFanAll: rightRig.fingerFanAll === true,
          wristPitch: rightRig.wristPitch ?? 0,
          wristYaw: rightRig.wristYaw ?? 0,
          wristRoll: rightRig.wristRoll ?? 0,
          horizontalOffset: rightRig.horizontalOffset ?? 0,
          elbowHorizontalOffset: rightRig.elbowHorizontalOffset ?? 0,
          elbowVerticalOffset: rightRig.elbowVerticalOffset ?? 0,
          verticalOffset: rightRig.verticalOffset ?? 0,
          elbowRotation: rightRig.elbowRotation ?? 0,
          elbowDepthOffset: rightRig.elbowDepthOffset ?? 0,
          forearmAxialRollDegrees: rightRig.forearmAxialRollDegrees ?? 0,
        },
      })),
      ...(recipe.rightFingerSpatialOffsets
        ? {rigRightFingerSpatialOffsets: recipe.rightFingerSpatialOffsets}
        : {}),
      ...(recipe.rightPalmAxialRollDegrees === undefined
        ? {}
        : {rigRightPalmAxialRollDegrees: recipe.rightPalmAxialRollDegrees}),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'aprender.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'aprender.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`APRENDER: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, authoredHand};

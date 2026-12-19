'use strict';

const fs = require('node:fs');
const path = require('node:path');
const THREE = require('three');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const recipeName = 'tio.authoring.json';

const round = value => Math.round(value * 100000) / 100000 || 0;
const roundPoint = point => point.map(round);
const smoothstep = value => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

function normalize(vector) {
  const length = Math.hypot(...vector);
  return length > 1e-8 ? vector.map(value => value / length) : [0, 1, 0];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function scale3(v, factor) {
  return [v[0] * factor, v[1] * factor, v[2] * factor];
}

function lerp3(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

/**
 * Builds an orthonormal hand basis in normalized body coordinates:
 * - across: ulnar (pinky) -> radial (thumb/index)
 * - forward: wrist -> knuckles (distal)
 * - palm: normal exiting the palmar surface
 */
function handBasis(forwardInput, acrossInput, side) {
  const forward = normalize(forwardInput);
  const dot = acrossInput[0] * forward[0] + acrossInput[1] * forward[1] + acrossInput[2] * forward[2];
  const across = normalize([
    acrossInput[0] - dot * forward[0],
    acrossInput[1] - dot * forward[1],
    acrossInput[2] - dot * forward[2],
  ]);
  const palm = normalize(side === 'left' ? cross(forward, across) : cross(across, forward));
  return {across, forward, palm};
}

function basisQuaternion(basis) {
  const zAxis = cross(basis.across, basis.forward);
  const matrix = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(...basis.across),
    new THREE.Vector3(...basis.forward),
    new THREE.Vector3(...zAxis)
  );
  return new THREE.Quaternion().setFromRotationMatrix(matrix);
}

function interpolateBasis(basisA, basisB, t, side) {
  const qA = basisQuaternion(basisA);
  const qB = basisQuaternion(basisB);
  const q = qA.clone().slerp(qB, t);
  const acrossVec = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const forwardVec = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  return handBasis(
    [forwardVec.x, forwardVec.y, forwardVec.z],
    [acrossVec.x, acrossVec.y, acrossVec.z],
    side
  );
}

/**
 * Generates 21 local hand offsets [wrist..pinky_tip] in body space for a given
 * basis and curl blend (0 = relaxed rest, 1 = LSC '1' configuration).
 * Every segment length stays constant across all frames.
 */
function buildLocalHandOffsets(basis, handShape, curlBlend) {
  const palmScale = handShape.palmScale === undefined ? 1 : handShape.palmScale;
  const toWorldOffset = ([u, v, p]) => add3(
    add3(scale3(basis.across, u * palmScale), scale3(basis.forward, v * palmScale)),
    scale3(basis.palm, p * palmScale)
  );

  const offsets = [[0, 0, 0]];
  let thumbCursor = [...handShape.thumb.cmc];
  offsets.push(toWorldOffset(thumbCursor));
  handShape.thumb.lengths.forEach((length, joint) => {
    const direction = normalize(lerp3(
      handShape.thumb.restDirections[joint],
      handShape.thumb.oneDirections[joint],
      curlBlend
    ));
    thumbCursor = add3(thumbCursor, scale3(direction, length));
    offsets.push(toWorldOffset(thumbCursor));
  });

  handShape.fingers.forEach(({mcp, lengths, restFlexionDegrees, oneFlexionDegrees}) => {
    let [, v, p] = mcp;
    const u = mcp[0];
    offsets.push(toWorldOffset([u, v, p]));
    let cumulativeDegrees = 0;
    lengths.forEach((length, joint) => {
      const restAngle = restFlexionDegrees[joint];
      const oneAngle = oneFlexionDegrees[joint];
      cumulativeDegrees += restAngle + (oneAngle - restAngle) * curlBlend;
      const radians = (cumulativeDegrees * Math.PI) / 180;
      v += length * Math.cos(radians);
      p += length * Math.sin(radians);
      offsets.push(toWorldOffset([u, v, p]));
    });
  });

  return offsets;
}

function buildHandPoints(wrist, basis, handShape, curlBlend) {
  return buildLocalHandOffsets(basis, handShape, curlBlend)
    .map(offset => roundPoint(add3(wrist, offset)));
}

/**
 * Computes the signing and tap-cycle wrist coordinates directly from the
 * recipe's contactTarget, handshape dimensions, and palm orientations.
 */
function resolveSigningPoses(recipe) {
  const {contactTarget, contactPadFraction, contactPadOffset, leftSigningPose, rightTapCycle, handShape} = recipe;

  const leftBasis = handBasis(leftSigningPose.direction, leftSigningPose.across, 'left');
  const leftOffsetsOne = buildLocalHandOffsets(leftBasis, handShape, 1);
  const leftIndexTipOffset = leftOffsetsOne[8];
  const leftSigningWrist = sub3(contactTarget, leftIndexTipOffset);

  const rightContactBasis = handBasis(rightTapCycle.contactDirection, rightTapCycle.contactAcross, 'right');
  const rightContactOffsets = buildLocalHandOffsets(rightContactBasis, handShape, 1);
  const rightPadOffset = lerp3(rightContactOffsets[7], rightContactOffsets[8], contactPadFraction);
  const rightPadTarget = add3(contactTarget, contactPadOffset);
  const rightContactWrist = sub3(rightPadTarget, rightPadOffset);

  const rightLiftBasis = handBasis(rightTapCycle.liftDirection, rightTapCycle.liftAcross, 'right');
  const rightLiftWrist = add3(rightContactWrist, rightTapCycle.liftOffset);

  return {
    leftSigning: {
      wrist: leftSigningWrist,
      elbow: leftSigningPose.elbow,
      basis: leftBasis,
    },
    rightContact: {
      wrist: rightContactWrist,
      elbow: rightTapCycle.contactElbow,
      basis: rightContactBasis,
    },
    rightLift: {
      wrist: rightLiftWrist,
      elbow: rightTapCycle.liftElbow,
      basis: rightLiftBasis,
    },
  };
}

function keyframeState(entry, recipe, poses) {
  const {restPose} = recipe;
  const restRightBasis = handBasis(restPose.rightDirection, restPose.rightAcross, 'right');
  const restLeftBasis = handBasis(restPose.leftDirection, restPose.leftAcross, 'left');

  if (entry.phase === 'rest') {
    return {
      ms: entry.ms,
      curl: entry.curl,
      rightWrist: restPose.rightWrist,
      rightElbow: restPose.rightElbow,
      rightBasis: restRightBasis,
      leftWrist: restPose.leftWrist,
      leftElbow: restPose.leftElbow,
      leftBasis: restLeftBasis,
    };
  }
  const right = entry.phase === 'contact' ? poses.rightContact : poses.rightLift;
  return {
    ms: entry.ms,
    curl: entry.curl,
    rightWrist: right.wrist,
    rightElbow: right.elbow,
    rightBasis: right.basis,
    leftWrist: poses.leftSigning.wrist,
    leftElbow: poses.leftSigning.elbow,
    leftBasis: poses.leftSigning.basis,
  };
}

function buildFrames(recipe) {
  const poses = resolveSigningPoses(recipe);
  const keys = recipe.timeline.map(entry => keyframeState(entry, recipe, poses));
  const totalFrames = Math.round((recipe.durationMs * recipe.fps) / 1000);
  const zeroFace = Array.from({length: 468}, () => [0, 0, 0]);
  const frames = [];

  for (let index = 0; index <= totalFrames; index += 1) {
    const ms = (index * 1000) / recipe.fps;
    let segmentIndex = 0;
    for (let i = 0; i < keys.length - 1; i += 1) {
      if (ms >= keys[i].ms) segmentIndex = i;
    }
    const a = keys[segmentIndex];
    const b = keys[Math.min(keys.length - 1, segmentIndex + 1)];
    const dt = b.ms - a.ms;
    const t = dt <= 0 ? 0 : smoothstep((ms - a.ms) / dt);

    const rightWrist = roundPoint(lerp3(a.rightWrist, b.rightWrist, t));
    const rightElbow = roundPoint(lerp3(a.rightElbow, b.rightElbow, t));
    const leftWrist = roundPoint(lerp3(a.leftWrist, b.leftWrist, t));
    const leftElbow = roundPoint(lerp3(a.leftElbow, b.leftElbow, t));
    const rightBasis = interpolateBasis(a.rightBasis, b.rightBasis, t, 'right');
    const leftBasis = interpolateBasis(a.leftBasis, b.leftBasis, t, 'left');
    const curlBlend = a.curl + (b.curl - a.curl) * t;

    const bodyHands = Array.from({length: 75}, () => [0, 0, 0]);
    bodyHands[11] = [0.71, 0.68, 0];
    bodyHands[12] = [0.29, 0.68, 0];
    bodyHands[13] = leftElbow;
    bodyHands[14] = rightElbow;
    bodyHands[15] = leftWrist;
    bodyHands[16] = rightWrist;
    bodyHands[23] = [0.59, 1.15, 0];
    bodyHands[24] = [0.41, 1.15, 0];

    buildHandPoints(leftWrist, leftBasis, recipe.handShape, curlBlend)
      .forEach((point, landmark) => { bodyHands[33 + landmark] = point; });
    buildHandPoints(rightWrist, rightBasis, recipe.handShape, curlBlend)
      .forEach((point, landmark) => { bodyHands[54 + landmark] = point; });

    frames.push({
      bodyHands,
      face: zeroFace,
      headOrientation: {yaw: 0, pitch: 0, roll: 0},
    });
  }

  return frames;
}

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  const {rigRestFingerJoints, rigOneFingerJoints, palmScale} = recipe.handShape;

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR Diccionario básico de la Lengua de Señas Colombiana, printed page 216 (PDF page 268), TÍO; awaiting owner visual and linguistic review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: recipeName,
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: recipe.strokes,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigLeftForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: palmScale,
      rigRightPalmScaleMax: palmScale,
      rigLeftPalmScaleMin: palmScale,
      rigLeftPalmScaleMax: palmScale,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.handKeyframes.map(({frame, transitionFrames, smile, shape}) => {
        const fingerJoints = shape === 'one' ? rigOneFingerJoints : rigRestFingerJoints;
        return {
          frame,
          transitionFrames,
          smile,
          left: {fist: 0, fingerJoints},
          right: {fist: 0, fingerJoints},
        };
      }),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, recipeName), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'tio.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`TÍO: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion, buildFrames, resolveSigningPoses, handBasis};

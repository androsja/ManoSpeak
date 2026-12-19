'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames} = require('./generate-mama-motion-draft.cjs');

const {authoredHand} = require('./generate-aprender-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');

const subtract = (a, b) => a.map((value, axis) => value - b[axis]);
const add = (a, b) => a.map((value, axis) => value + b[axis]);
const scale = (vector, factor) => vector.map(value => value * factor);
const norm = vector => Math.hypot(...vector);
const dot = (a, b) => a.reduce((total, value, axis) => total + value * b[axis], 0);
const cross = ([ax, ay, az], [bx, by, bz]) => [
  ay * bz - az * by,
  az * bx - ax * bz,
  ax * by - ay * bx,
];
const longFingerRoots = [5, 9, 13, 17];

function jointNearestPose(start, end, firstLength, secondLength, reference) {
  const span = subtract(end, start);
  const reach = norm(span);
  if (reach <= Math.abs(firstLength - secondLength) || reach >= firstLength + secondLength) return undefined;
  const axis = scale(span, 1 / reach);
  const along = (firstLength ** 2 - secondLength ** 2 + reach ** 2) / (2 * reach);
  const center = add(start, scale(axis, along));
  const offset = subtract(reference, center);
  const bend = subtract(offset, scale(axis, dot(offset, axis)));
  const bendLength = norm(bend);
  if (bendLength < 1e-8) return undefined;
  const height = Math.sqrt(Math.max(0, firstLength ** 2 - along ** 2));
  return add(center, scale(bend, height / bendLength));
}

function rotateWristOnCheek(hand, frame, keyframes, wristFollow, elbow, forearmLength, contactEndFrame) {
  const nextIndex = keyframes.findIndex(key => key.frame > frame);
  if (nextIndex < 1) return hand;
  const previous = keyframes[nextIndex - 1];
  const next = keyframes[nextIndex];
  const t = (frame - previous.frame) / (next.frame - previous.frame);
  const angle = (previous.degrees + (next.degrees - previous.degrees) * t * t * (3 - 2 * t)) * Math.PI / 180;
  if (angle === 0 && forearmLength === undefined) return hand;

  const contact = hand[8];
  const axisVector = subtract(hand[16], contact);
  const pivot = add(hand[0], scale(subtract(contact, hand[0]), wristFollow));
  const axisLength = norm(axisVector);
  if (axisLength < 1e-8) return hand;
  const axis = scale(axisVector, 1 / axisLength);
  const sine = Math.sin(angle);
  const cosine = Math.cos(angle);
  const turnedHand = hand.map(point => {
    const offset = subtract(point, pivot);
    return add(pivot, add(
      add(scale(offset, cosine), scale(cross(axis, offset), sine)),
      scale(axis, dot(axis, offset) * (1 - cosine)),
    ));
  });
  const releaseFrame = keyframes[keyframes.length - 1].frame;
  const release = Math.max(0, frame - contactEndFrame) / Math.max(1, releaseFrame - contactEndFrame);
  const contactWeight = 1 - release * release * (3 - 2 * release);
  if (forearmLength !== undefined) {
    const forearm = subtract(turnedHand[0], elbow);
    const length = norm(forearm);
    if (length < 1e-8) return hand;
    // During contact, the wrist follows the arc of a constant-length
    // forearm around the authored elbow. Release the constraint with the turn.
    const correction = scale(forearm, (forearmLength / length - 1) * contactWeight);
    for (const [index, point] of turnedHand.entries()) {
      turnedHand[index] = add(point, correction);
    }
  }

  // Let the wrist follow part of the cheek pivot. Refitting from the turned
  // joints keeps the finger bends close to the resting beak at contact.
  for (const index of longFingerRoots) {
    const [knuckle, firstJoint, lastJoint, contactTip] = hand.slice(index, index + 4);
    const turnedKnuckle = turnedHand[index];
    const turnedTip = turnedHand[index + 3];
    const tip = add(turnedTip, scale(subtract(contactTip, turnedTip), contactWeight));
    const firstLength = norm(subtract(firstJoint, knuckle));
    const middleLength = norm(subtract(lastJoint, firstJoint));
    const terminalLength = norm(subtract(contactTip, lastJoint));
    const twoJointReach = firstLength + middleLength - 0.0001;
    const aimed = add(tip, subtract(turnedHand[index + 2], turnedTip));
    const aimedJoint = norm(subtract(aimed, turnedKnuckle)) <= twoJointReach
      ? aimed
      : jointNearestPose(turnedKnuckle, tip, twoJointReach, terminalLength, aimed);
    const bentJoint = aimedJoint && jointNearestPose(
      turnedKnuckle, aimedJoint, firstLength, middleLength, turnedHand[index + 1],
    );
    if (!bentJoint) {
      if (frame <= contactEndFrame) return hand;
      continue;
    }
    turnedHand[index + 1] = bentJoint;
    turnedHand[index + 2] = aimedJoint;
    turnedHand[index + 3] = tip;
  }
  return turnedHand;
}

function aimFingertipsAtCheek(hand, slope, amount) {
  for (const index of longFingerRoots) {
    const [knuckle, firstJoint, lastJoint, tip] = hand.slice(index, index + 4);
    const firstLength = norm(subtract(firstJoint, knuckle));
    const middleLength = norm(subtract(lastJoint, firstJoint));
    const terminal = subtract(tip, lastJoint);
    const [x, y, z] = terminal;
    const horizontal = Math.hypot(x, z);
    if (horizontal < 1e-8) continue;
    const target = [x, y + (horizontal * slope - y) * amount, z];
    const aimedJoint = subtract(tip, scale(target, norm(terminal) / norm(target)));
    const bentJoint = jointNearestPose(knuckle, aimedJoint, firstLength, middleLength, firstJoint);
    if (!bentJoint) continue;
    hand[index + 1] = bentJoint;
    hand[index + 2] = aimedJoint;
  }
}

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  const contactEndFrame = recipe.contactEndFrame ?? 29;
  if (recipe.rightHandRigCalibration) {
    for (const [frame, {bodyHands}] of frames.entries()) {
      let cheekHand = authoredHand(bodyHands.slice(54), 'right', recipe.cheekHandShape ?? {curl: 1, gather: 1, pinch: 1},
        recipe.pinchTarget, recipe.rightHandRigCalibration, recipe.pinchTipOffsets);
      const finalHand = authoredHand(bodyHands.slice(54), 'right', recipe.finalHandShape,
        recipe.finalPinchTarget || recipe.pinchTarget,
        recipe.rightHandRigCalibration, recipe.finalTipOffsets);
      const finalHandStartFrame = recipe.finalHandStartFrame ?? 12;
      const finalHandTransitionFrames = Math.max(1, recipe.finalHandTransitionFrames ?? 30);
      if (recipe.cheekFingertipSlope !== undefined && frame < finalHandStartFrame) {
        const releaseStart = Math.min(contactEndFrame + 3, finalHandStartFrame - 1);
        const amount = 1 - Math.max(0, frame - releaseStart) / (finalHandStartFrame - releaseStart);
        aimFingertipsAtCheek(cheekHand, recipe.cheekFingertipSlope, amount);
      }
      if (recipe.cheekWristTurnKeyframes) {
        cheekHand = rotateWristOnCheek(
          cheekHand, frame, recipe.cheekWristTurnKeyframes, recipe.cheekWristFollow,
          bodyHands[14], recipe.cheekForearmLength, contactEndFrame,
        );
      }
      const progress = Math.max(0, Math.min(1,
        (frame - finalHandStartFrame) / finalHandTransitionFrames));
      const smooth = progress * progress * (3 - 2 * progress);
      bodyHands.splice(54, 21, ...cheekHand.map((point, index) => point.map((value, axis) =>
        Math.round((value + (finalHand[index][axis] - value) * smooth) * 100000) / 100000)));
      bodyHands[16] = [...bodyHands[54]];
    }
  }
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: recipe.reviewScope || 'INSOR printed page 205 (PDF page 257); variant and avatar pending owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: `${recipe.slug}.authoring.json`,
      referenceCitation: recipe.referenceCitation,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      ...(recipe.ownerReference ? {ownerReference: recipe.ownerReference} : {}),
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: recipe.strokes,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      ...(recipe.rightForearmAxialRollDegrees === undefined
        ? {}
        : {rigRightForearmAxialRollDegrees: recipe.rightForearmAxialRollDegrees}),
      ...(recipe.cheekWristTurnKeyframes
        ? {rigForearmRollBeforeHand: true}
        : {}),
      rigRightPalmScaleMin: recipe.rightHandRigCalibration ? 0.88 : 0.9,
      rigRightPalmScaleMax: recipe.rightHandRigCalibration ? 0.88 : 0.9,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'cheek',
      contactStartFrame: recipe.contactStartFrame ?? 16,
      contactEndFrame,
      rigContactLandmark: 8,
      rigContactUseAvatarAnchor: true,
      rigContactSnap: recipe.rigContactSnap ?? 1,
      rigContactFadeFrames: 3,
      rigHandKeyframes: recipe.handKeyframes.map(({frame, transitionFrames, shape, mouthPucker, mouthOpening, fingerBeak, forearmAxialRollDegrees}) => ({
        frame,
        transitionFrames,
        ...(mouthPucker === undefined ? {} : {mouthPucker}),
        ...(mouthOpening === undefined ? {} : {mouthOpening}),
        right: {
          fist: 0,
          ...(shape ? {fingerJoints: recipe.handShapes[shape]} : {thumbExtension: 1}),
          ...(fingerBeak === undefined ? {} : {fingerBeak}),
          ...(forearmAxialRollDegrees === undefined ? {} : {forearmAxialRollDegrees}),
        },
        left: {fist: 0, fingerJoints: recipe.handShapes.rest},
      })),
    },
    frames,
  };
}

function writeDraft(slug) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, `${slug}.authoring.json`), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, `${slug}.motion.json`), `${JSON.stringify(motion)}\n`);
  console.log(`${recipe.gloss}: ${motion.frames.length} frames; draft only.`);
}

module.exports = {buildMotion, writeDraft};

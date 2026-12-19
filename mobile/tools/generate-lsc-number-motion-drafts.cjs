'use strict';

const fs = require('fs');
const path = require('path');

const MOBILE_ROOT = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(MOBILE_ROOT, 'assets/motions/drafts/numbers');
const AUTHORING_CATALOG_PATH = path.join(OUTPUT_DIR, 'number-motion-authoring.json');
const FINGER_LANDMARK_CHAINS = {
  thumb: [1, 2, 3, 4],
  index: [5, 6, 7, 8],
  middle: [9, 10, 11, 12],
  ring: [13, 14, 15, 16],
  pinky: [17, 18, 19, 20],
};

function roundPoint(point) {
  return point.map(value => Number(value.toFixed(5)));
}

function validateThumbLandmarkOffsets(offsets, gloss) {
  if (offsets === undefined) return undefined;
  if (!Array.isArray(offsets) || offsets.length !== 4
      || offsets.some(point => !Array.isArray(point) || point.length !== 3
        || point.some(value => !Number.isFinite(value) || Math.abs(value) > 0.25))) {
    throw new Error(`Invalid thumbLandmarkOffsets for ${gloss}.`);
  }
  return offsets.map(point => [...point]);
}

function handAt(wrist, thumbDirection, lateralFingerSpread = 1, thumbLandmarkOffsets) {
  const point = (x, y, z = 0) => roundPoint([wrist[0] + x, wrist[1] + y, wrist[2] + z]);
  const hand = [roundPoint(wrist)];
  // MediaPipe hand landmarks: thumb, then index, middle, ring, and little finger.
  const thumb = thumbLandmarkOffsets
    ? thumbLandmarkOffsets.map(([x, y, z]) => point(x, y, z))
    : [
        point(thumbDirection * 0.035, 0.008),
        point(thumbDirection * 0.057, -0.006, 0.004),
        point(thumbDirection * 0.078, -0.029, 0.008),
        point(thumbDirection * 0.091, -0.055, 0.012),
      ];
  hand.push(...thumb);
  const fingers = [
    {x: -0.044, mcpY: -0.022, pipY: -0.076, dipY: -0.12, tipY: -0.16},
    {x: -0.015, mcpY: -0.026, pipY: -0.087, dipY: -0.14, tipY: -0.18},
    {x: 0.015, mcpY: -0.023, pipY: -0.079, dipY: -0.126, tipY: -0.164},
    {x: 0.044, mcpY: -0.018, pipY: -0.064, dipY: -0.103, tipY: -0.135},
  ];
  fingers.forEach(finger => {
    const lateralX = finger.x * lateralFingerSpread;
    hand.push(
      point(lateralX, finger.mcpY),
      point(lateralX * 1.12, finger.pipY),
      point(lateralX * 1.2, finger.dipY),
      point(lateralX * 1.25, finger.tipY),
    );
  });
  return hand;
}

function canonicalFrame(lateralFingerSpread = 1) {
  const bodyHands = Array.from({length: 75}, () => [0, 0, 0]);
  bodyHands[11] = [0.71, 0.68, 0];
  bodyHands[12] = [0.29, 0.68, 0];
  bodyHands[13] = [0.71, 0.887, 0];
  bodyHands[14] = [0.29, 0.887, 0];
  bodyHands[15] = [0.71, 1.094, 0];
  bodyHands[16] = [0.29, 1.094, 0];
  bodyHands[23] = [0.59, 1.15, 0];
  bodyHands[24] = [0.41, 1.15, 0];
  handAt(bodyHands[15], 1, lateralFingerSpread).forEach((point, index) => { bodyHands[33 + index] = point; });
  // An all-zero hand block is the runtime's explicit "not captured" marker.
  // Keeping generated landmarks for the resting hand makes the renderer treat
  // these one-handed numerals as two-handed signs and animate both rig hands.
  return {bodyHands, face: Array.from({length: 468}, () => [0, 0, 0])};
}

function raisedNumberFrame(rest, lateralFingerSpread = 1, location = {}, thumbLandmarkOffsets) {
  const frame = {
    bodyHands: rest.bodyHands.map(point => [...point]),
    face: rest.face.map(point => [...point]),
  };
  // Lift the active hand to the side of the avatar's face, away from its center.
  frame.bodyHands[13] = location.elbow ?? [0.82, 0.75, -0.02];
  frame.bodyHands[15] = location.wrist ?? [0.77, 0.58, -0.04];
  handAt(frame.bodyHands[15], -1, lateralFingerSpread, thumbLandmarkOffsets)
    .forEach((point, index) => { frame.bodyHands[33 + index] = point; });
  return frame;
}

function interpolateFrame(start, end, amount) {
  const interpolatePoints = (first, second) => first.map((point, index) => roundPoint(
    point.map((value, axis) => value + (second[index][axis] - value) * amount),
  ));
  return {
    bodyHands: interpolatePoints(start.bodyHands, end.bodyHands),
    face: interpolatePoints(start.face, end.face),
  };
}

function applyNumberFingerStates(hand, states) {
  const result = hand.map(point => [...point]);
  const longFingerChains = [
    ['index', [5, 6, 7, 8]],
    ['middle', [9, 10, 11, 12]],
    ['ring', [13, 14, 15, 16]],
    ['pinky', [17, 18, 19, 20]],
  ];
  longFingerChains.forEach(([finger, chain]) => {
    if (states[finger] !== 'closed') return;
    const [mcp, pip, dip, tip] = chain;
    const base = result[mcp];
    const originalPip = result[pip];
    const originalDip = result[dip];
    const originalTip = result[tip];
    const pipLength = Math.hypot(...originalPip.map((value, axis) => value - base[axis]));
    const dipLength = Math.hypot(...originalDip.map((value, axis) => value - originalPip[axis]));
    const tipLength = Math.hypot(...originalTip.map((value, axis) => value - originalDip[axis]));
    const towardPalm = -Math.sign(base[0] || 1);
    result[pip] = [base[0], base[1] - pipLength, base[2]];
    result[dip] = [
      originalPip[0] + towardPalm * dipLength * 0.25,
      originalPip[1] + dipLength * 0.92,
      originalPip[2],
    ];
    result[tip] = [
      result[dip][0] + towardPalm * tipLength * 0.25,
      result[dip][1] + tipLength * 0.92,
      result[dip][2],
    ];
  });
  if (states.thumb === 'closed') {
    const cmc = result[1];
    const towardPalm = -Math.sign(result[2][0] || 1);
    result[2] = [cmc[0] + towardPalm * 0.006, cmc[1] - 0.024, cmc[2]];
    result[3] = [result[2][0] + towardPalm * 0.03, result[2][1] + 0.015, cmc[2]];
    result[4] = [result[3][0] + towardPalm * 0.02, result[3][1] + 0.022, cmc[2]];
  }
  return result;
}

function shapedFrame(frame, states) {
  const bodyHands = frame.bodyHands.map(point => [...point]);
  const hand = bodyHands.slice(33, 54);
  const configuredHand = applyNumberFingerStates(hand, states);
  configuredHand.forEach((point, index) => { bodyHands[33 + index] = roundPoint(point); });
  return {bodyHands, face: frame.face.map(point => [...point])};
}

function scalePalmRootLandmarks(frame, scale) {
  if (scale === 1) return frame;
  const bodyHands = frame.bodyHands.map(point => [...point]);
  const wrist = bodyHands[33];
  [38, 42, 46, 50].forEach(index => {
    bodyHands[index] = roundPoint(wrist.map((value, axis) => (
      value + (bodyHands[index][axis] - value) * scale
    )));
  });
  return {bodyHands, face: frame.face.map(point => [...point])};
}

function easedProgress(value) {
  const amount = Math.max(0, Math.min(1, value));
  return amount * amount * (3 - 2 * amount);
}

function frameCountFor(sign) {
  const movement = sign.movement;
  if (!movement) return 36;
  if (!['finger-flexion-repetitions', 'arm-translation-repetitions', 'wrist-rotation-repetitions'].includes(movement.type)) {
    throw new Error(`Unsupported number motion primitive: ${movement.type}`);
  }
  const outboundFrames = movement.type === 'arm-translation-repetitions'
    ? movement.inwardFrames
    : movement.type === 'wrist-rotation-repetitions'
      ? movement.rotationFrames
    : movement.flexionFrames;
  const returnFrames = movement.type === 'arm-translation-repetitions'
    ? movement.outwardFrames
    : movement.returnFrames;
  const values = [movement.repetitions, movement.startFrame, outboundFrames,
    returnFrames, movement.pauseFrames, movement.holdFrames];
  if (values.some(value => !Number.isInteger(value) || value < 0)
      || movement.repetitions < 1 || outboundFrames < 1 || returnFrames < 1
      || (movement.type === 'finger-flexion-repetitions'
        && (!Number.isFinite(movement.flexAmount) || movement.flexAmount <= 0 || movement.flexAmount > 1))
      || (movement.type === 'arm-translation-repetitions'
        && (!Number.isFinite(movement.amplitude) || movement.amplitude <= 0
          || !Array.isArray(movement.axis) || movement.axis.length !== 3
          || movement.axis.some(value => !Number.isFinite(value))
          || (movement.translateElbow !== undefined && typeof movement.translateElbow !== 'boolean')))
      || (movement.type === 'wrist-rotation-repetitions'
        && (!Number.isFinite(movement.baseOrientationDegrees)
          || Math.abs(movement.baseOrientationDegrees) > 90
          || !Number.isFinite(movement.amplitudeDegrees)
          || movement.amplitudeDegrees <= 0
          || movement.amplitudeDegrees > 45
          || (movement.alternateDirection !== undefined
            && typeof movement.alternateDirection !== 'boolean')))
      || (movement.lateralSpacingScale !== undefined
        && (!Number.isFinite(movement.lateralSpacingScale)
          || movement.lateralSpacingScale < 0.5 || movement.lateralSpacingScale > 1))) {
    throw new Error(`Invalid ${movement.type} plan for ${sign.gloss}.`);
  }
  const cycleLength = outboundFrames + returnFrames + movement.pauseFrames;
  return movement.startFrame + movement.repetitions * cycleLength + movement.holdFrames;
}

function movementProgressAtFrame(frameIndex, movement) {
  if (!movement) return 0;
  const outboundFrames = movement.type === 'arm-translation-repetitions'
    ? movement.inwardFrames
    : movement.type === 'wrist-rotation-repetitions'
      ? movement.rotationFrames
    : movement.flexionFrames;
  const returnFrames = movement.type === 'arm-translation-repetitions'
    ? movement.outwardFrames
    : movement.returnFrames;
  const cycleLength = outboundFrames + returnFrames + movement.pauseFrames;
  let progress = 0;
  for (let repetition = 0; repetition < movement.repetitions; repetition += 1) {
    const startFrame = movement.startFrame + repetition * cycleLength;
    const flexionEndFrame = startFrame + outboundFrames;
    const returnEndFrame = flexionEndFrame + returnFrames;
    const cycleProgress = frameIndex < startFrame
      ? 0
      : frameIndex <= flexionEndFrame
        ? easedProgress((frameIndex - startFrame) / outboundFrames)
        : frameIndex <= returnEndFrame
          ? 1 - easedProgress((frameIndex - flexionEndFrame) / returnFrames)
          : 0;
    progress = Math.max(progress, cycleProgress);
  }
  return progress * (movement.type === 'finger-flexion-repetitions' ? movement.flexAmount : 1);
}

function rotatePointAroundAxis(point, origin, axis, angleRadians) {
  const offset = point.map((value, index) => value - origin[index]);
  const axisLength = Math.hypot(...axis);
  if (axisLength === 0) return point;
  const unit = axis.map(value => value / axisLength);
  const cosine = Math.cos(angleRadians);
  const sine = Math.sin(angleRadians);
  const dot = unit.reduce((sum, value, index) => sum + value * offset[index], 0);
  const cross = [
    unit[1] * offset[2] - unit[2] * offset[1],
    unit[2] * offset[0] - unit[0] * offset[2],
    unit[0] * offset[1] - unit[1] * offset[0],
  ];
  return roundPoint(offset.map((value, index) => (
    origin[index] + value * cosine + cross[index] * sine
      + unit[index] * dot * (1 - cosine)
  )));
}

function rotateHandAtWrist(frame, movement, offsetDegrees = 0) {
  const bodyHands = frame.bodyHands.map(point => [...point]);
  const wrist = bodyHands[33];
  const elbow = bodyHands[13];
  const forearmAxis = wrist.map((value, index) => value - elbow[index]);
  const angleRadians = (movement.baseOrientationDegrees + offsetDegrees) * Math.PI / 180;
  for (let index = 34; index < 54; index += 1) {
    bodyHands[index] = rotatePointAroundAxis(bodyHands[index], wrist, forearmAxis, angleRadians);
  }
  return {bodyHands, face: frame.face.map(point => [...point])};
}

function wristRotationOffsetAtFrame(frameIndex, movement) {
  const progress = movementProgressAtFrame(frameIndex, movement);
  const cycleLength = movement.rotationFrames + movement.returnFrames + movement.pauseFrames;
  const repetition = Math.floor((frameIndex - movement.startFrame) / cycleLength);
  const direction = movement.alternateDirection && repetition % 2 === 1 ? -1 : 1;
  return progress * movement.amplitudeDegrees * direction;
}

function flexFingerFrame(frame, fingers, amount, states, movement = {}) {
  if (amount <= 0) return frame;
  const targets = Array.isArray(fingers) ? fingers : [fingers];
  const chains = targets.map(finger => {
    const chain = FINGER_LANDMARK_CHAINS[finger];
    if (!chain) throw new Error(`Unsupported finger-flexion target: ${finger}`);
    return chain;
  });
  const bodyHands = frame.bodyHands.map(point => [...point]);
  const hand = bodyHands.slice(33, 54);
  const spacedHand = movement.maintainLateralSpacing
    ? evenlySpaceFingerLandmarks(hand, targets, movement.lateralSpacingScale ?? 1)
    : hand;
  const foldedStates = {...states};
  targets.forEach(finger => { foldedStates[finger] = 'closed'; });
  const foldedHand = applyNumberFingerStates(spacedHand, foldedStates);
  chains.flatMap(chain => chain.slice(1)).forEach(index => {
    bodyHands[33 + index] = roundPoint(hand[index].map((value, axis) => {
      const targetValue = movement.maintainLateralSpacing && axis === 0
        ? spacedHand[index][axis]
        : foldedHand[index][axis];
      return value + (targetValue - value) * amount;
    }));
  });
  return {bodyHands, face: frame.face.map(point => [...point])};
}

function evenlySpaceFingerLandmarks(hand, fingers, spacingScale = 1) {
  const result = hand.map(point => [...point]);
  const chains = fingers.map(finger => {
    const chain = FINGER_LANDMARK_CHAINS[finger];
    if (!chain) throw new Error(`Unsupported finger-spacing target: ${finger}`);
    return chain;
  });
  if (chains.length < 2) return result;

  for (let jointIndex = 1; jointIndex < 4; jointIndex += 1) {
    const firstX = result[chains[0][jointIndex]][0];
    const lastX = result[chains[chains.length - 1][jointIndex]][0];
    const spacing = ((lastX - firstX) / (chains.length - 1)) * spacingScale;
    const centerX = (firstX + lastX) / 2;
    chains.forEach((chain, fingerIndex) => {
      result[chain[jointIndex]][0] = Number((
        centerX + (fingerIndex - (chains.length - 1) / 2) * spacing
      ).toFixed(5));
    });
  }
  return result;
}

function translateArmFrame(frame, movement, amount) {
  if (amount <= 0) return frame;
  const bodyHands = frame.bodyHands.map(point => [...point]);
  const activeLandmarks = [
    ...(movement.translateElbow === false ? [] : [13]),
    15,
    ...Array.from({length: 21}, (_, index) => 33 + index),
  ];
  activeLandmarks.forEach(index => {
    bodyHands[index] = roundPoint(bodyHands[index].map((value, axis) => (
      value + movement.axis[axis] * movement.amplitude * amount
    )));
  });
  return {bodyHands, face: frame.face.map(point => [...point])};
}

function movementTargets(movement) {
  return movement.fingers ?? (movement.finger ? [movement.finger] : []);
}

function mirrorPointAcrossAvatarCenter(point) {
  return point.every(value => value === 0)
    ? [...point]
    : roundPoint([1 - point[0], point[1], point[2]]);
}

function mirrorPoseForRightHand(pose) {
  return {
    ...pose,
    ...(pose.elbowRotation !== undefined ? {elbowRotation: -pose.elbowRotation} : {}),
    ...(pose.horizontalOffset !== undefined ? {horizontalOffset: -pose.horizontalOffset} : {}),
    ...(pose.wristYaw !== undefined ? {wristYaw: -pose.wristYaw} : {}),
    ...(pose.wristRoll !== undefined ? {wristRoll: -pose.wristRoll} : {}),
  };
}

function mirrorMotionToRightHand(motion) {
  const frames = motion.frames.map(frame => {
    const bodyHands = frame.bodyHands.map(point => [...point]);
    const source = frame.bodyHands;
    [[11, 12], [13, 14], [15, 16]].forEach(([leftIndex, rightIndex]) => {
      bodyHands[leftIndex] = mirrorPointAcrossAvatarCenter(source[rightIndex]);
      bodyHands[rightIndex] = mirrorPointAcrossAvatarCenter(source[leftIndex]);
    });
    for (let index = 0; index < 21; index += 1) {
      bodyHands[33 + index] = [0, 0, 0];
      bodyHands[54 + index] = mirrorPointAcrossAvatarCenter(source[33 + index]);
    }
    return {...frame, bodyHands};
  });

  const profile = {...motion.avatarProfile, activeHand: 'right'};
  const leftToRightKeys = [
    ['rigLeftHandShape', 'rigRightHandShape'],
    ['rigLeftFingerStates', 'rigRightFingerStates'],
    ['rigLeftFingerSplayDegrees', 'rigRightFingerSplayDegrees'],
    ['rigLeftPalmAxialRollDegrees', 'rigRightPalmAxialRollDegrees'],
    ['rigLeftForearmAxialRollDegrees', 'rigRightForearmAxialRollDegrees'],
  ];
  leftToRightKeys.forEach(([leftKey, rightKey]) => {
    if (profile[leftKey] === undefined) return;
    const value = profile[leftKey];
    profile[rightKey] = leftKey.endsWith('AxialRollDegrees') ? -value : value;
    delete profile[leftKey];
  });
  if (Array.isArray(profile.rigHandKeyframes)) {
    profile.rigHandKeyframes = profile.rigHandKeyframes.map(keyframe => {
      const {left, right, ...timing} = keyframe;
      const pose = left ?? right;
      return {...timing, right: mirrorPoseForRightHand(pose)};
    });
  }
  return {...motion, avatarProfile: profile, frames};
}

function motionFor(sign, defaultSource, options = {}) {
  const lateralFingerSpread = sign.lateralFingerSpread ?? 1;
  const armRaiseFrames = sign.armRaiseFrames ?? 6;
  const palmRootScale = sign.palmRootScale ?? 1;
  if (!Number.isFinite(palmRootScale) || palmRootScale < 0.75 || palmRootScale > 2) {
    throw new Error(`Invalid palmRootScale for ${sign.gloss}.`);
  }
  const thumbLandmarkOffsets = validateThumbLandmarkOffsets(sign.thumbLandmarkOffsets, sign.gloss);
  const rest = canonicalFrame(lateralFingerSpread);
  const target = raisedNumberFrame(rest, lateralFingerSpread, sign.location, thumbLandmarkOffsets);
  const frameCount = frameCountFor(sign);
  const frames = Array.from({length: frameCount}, (_, index) => {
    const pose = index < armRaiseFrames
      ? interpolateFrame(rest, target, index / armRaiseFrames)
      : target;
    const frame = scalePalmRootLandmarks(
      shapedFrame(pose, sign.fingers),
      palmRootScale,
    );
    if (!sign.movement) return frame;
    const progress = movementProgressAtFrame(index, sign.movement);
    if (sign.movement.type === 'arm-translation-repetitions') {
      return translateArmFrame(frame, sign.movement, progress);
    }
    if (sign.movement.type === 'wrist-rotation-repetitions') {
      return rotateHandAtWrist(
        frame,
        sign.movement,
        wristRotationOffsetAtFrame(index, sign.movement),
      );
    }
    return flexFingerFrame(
      frame,
      movementTargets(sign.movement),
      progress,
      sign.fingers,
      sign.movement,
    );
  });
  const source = sign.source ?? defaultSource;
  const activeHand = options.activeHand === 'right' ? 'right' : 'left';
  const movementPresentationNote = sign.movement?.type === 'arm-translation-repetitions'
    ? `The active hand moves side to side ${sign.movement.repetitions} times${sign.movement.translateElbow === false ? ' with the elbow held in place' : ''}; the path and timing are authored for this avatar prototype and are not source timing evidence.`
    : sign.movement?.type === 'wrist-rotation-repetitions'
      ? `The hand ${armRaiseFrames === 0 ? 'starts in its raised pose' : 'rises into its authored pose'} before the active wrist rotates ${sign.movement.repetitions} times around the forearm axis; avatar angles and timing are authored for this prototype and are not source timing evidence.`
    : sign.movement
      ? (() => {
        const targets = movementTargets(sign.movement);
        const targetPhrase = targets.length > 1
          ? `${targets.slice(0, -1).join(', ')} and ${targets.at(-1)} fingers`
          : `${targets[0]} finger`;
        const verb = targets.length > 1 ? 'extend' : 'extends';
        const spacingNote = sign.movement.maintainLateralSpacing
          ? ` Their lateral spacing stays even while they flex${sign.movement.lateralSpacingScale !== undefined
            ? ` and is narrowed to ${Math.round(sign.movement.lateralSpacingScale * 100)}% of the open-hand spread`
            : ''}.`
          : '';
        return `The ${targetPhrase} ${verb} and flex down ${sign.movement.repetitions} times, returning toward extension between flexions; the timing is authored for this avatar prototype and is not source timing evidence.${spacingNote}`;
      })()
      : undefined;
  const motion = {
    version: 2,
    fps: 30,
    layout: 'pose33_left21_right21_face468',
    avatarProfile: {
      activeHand: 'left',
      contactAnchor: 'none',
      palmAtContact: 'camera',
      rigLeftHandShape: sign.avatarHandShape ?? 'fully-open',
      ...(sign.avatarFingerStates || sign.avatarHandShape !== 'thumb-up' ? {
        rigLeftFingerStates: sign.avatarFingerStates ?? sign.fingers,
      } : {}),
      ...(sign.rigFingerSplayDegrees !== undefined ? {
        rigLeftFingerSplayDegrees: sign.rigFingerSplayDegrees,
      } : {}),
      ...(sign.rigLeftPalmAxialRollDegrees !== undefined ? {
        rigLeftPalmAxialRollDegrees: sign.rigLeftPalmAxialRollDegrees,
      } : {}),
      ...(sign.rigLeftForearmAxialRollDegrees !== undefined ? {
        rigLeftForearmAxialRollDegrees: sign.rigLeftForearmAxialRollDegrees,
      } : {}),
      ...(Array.isArray(sign.rigHandKeyframes) && sign.rigHandKeyframes.length > 0 ? {
        rigHandKeyframes: sign.rigHandKeyframes,
      } : {}),
    },
    semantic: {
      schema: options.generic ? 'vozual.sign-motion-draft' : 'vozual.number-motion-draft',
      status: 'draft',
      language: 'lsc-CO',
      gloss: sign.gloss,
      ...(sign.number !== undefined ? {number: sign.number} : {}),
      ...(Array.isArray(sign.speechAliases) ? {speechAliases: sign.speechAliases} : {}),
      source,
      handshape: sign.fingers,
      ...(movementPresentationNote ? {movementPresentationNote} : {}),
      ...(lateralFingerSpread > 1 ? {
        handshapePresentationNote: `Extended fingers use a ${lateralFingerSpread} lateral landmark spread factor and a ${sign.rigFingerSplayDegrees}-degree rig splay for visual clarity in this avatar prototype; this is not regional performance evidence.`,
      } : {}),
      ...(thumbLandmarkOffsets ? {
        handshapePresentationNote: 'The thumb rises nearly vertically from a closed fist presented toward the camera; its path is authored for this avatar prototype and is not regional performance evidence.',
      } : {}),
      locationPresentationNote: sign.locationPresentationNote ?? (options.generic
        ? 'The active hand location is generated from the coordinates selected in VOZUAL Creator; the placement is a constructed avatar draft, not regional performance evidence.'
        : `The active ${activeHand} hand is placed high beside the avatar face on its screen-${activeHand === 'left' ? 'right' : 'left'} side; this is a constructed avatar placement, not regional performance evidence.`),
      realizationNote: options.generic
        ? 'Constructed avatar draft from local authoring inputs; not a recorded regional performance.'
        : sign.movement
          ? 'Constructed avatar draft from the cited LSC numeral description; not a recorded regional performance.'
          : 'Constructed avatar draft from the dictionary handshape description; not a recorded regional performance.',
      timingNote: 'Prototype transition and hold duration for renderer review; not source timing evidence.',
    },
    frames,
    publicationReview: options.generic || sign.status === 'draft'
      ? {status: 'draft', scope: 'Locally generated for avatar review; no linguistic review or publication is implied.'}
      : {
          status: 'owner-approved-prototype',
          approvedAt: '2026-11-22',
          authority: 'project-owner-requested-production-publication',
          scope: sign.movement?.type === 'arm-translation-repetitions'
            ? 'The closed hand with extended thumb and inward/outward movement follow the cited dictionary description; avatar placement, timing, and regional realization are not professionally validated.'
            : sign.movement?.type === 'wrist-rotation-repetitions'
              ? 'The closed fist with extended thumb and wrist rotation follow the cited dictionary description; avatar placement, angle, timing, and regional realization are not professionally validated.'
            : sign.movement
              ? sign.number === 6
                ? 'The index flexion pattern follows the cited academic description; avatar timing and regional realization are not professionally validated.'
                : 'The moving finger configuration follows the cited dictionary description; avatar timing and regional realization are not professionally validated.'
              : 'Hand configurations follow the cited dictionary; avatar movement and regional realization are not professionally validated.',
        },
  };
  const output = activeHand === 'right' ? mirrorMotionToRightHand(motion) : motion;
  if (sign.fingerSpatialOffsets) {
    const spatialKey = activeHand === 'right'
      ? 'rigRightFingerSpatialOffsets'
      : 'rigLeftFingerSpatialOffsets';
    output.avatarProfile[spatialKey] = sign.fingerSpatialOffsets;
  }
  return output;
}

function main() {
  const authoringCatalog = JSON.parse(fs.readFileSync(AUTHORING_CATALOG_PATH, 'utf8'));
  if (authoringCatalog.schema !== 'vozual.number-motion-authoring'
      || !Array.isArray(authoringCatalog.entries)
      || !authoringCatalog.source) {
    throw new Error('The number motion authoring catalog is invalid.');
  }
  fs.mkdirSync(OUTPUT_DIR, {recursive: true});
  const catalog = {
    schema: 'vozual.number-motion-draft-catalog',
    status: authoringCatalog.status,
    languageId: authoringCatalog.languageId,
    source: authoringCatalog.source,
    entries: [],
  };

  authoringCatalog.entries.forEach(sign => {
    const motion = motionFor(sign, authoringCatalog.source, {activeHand: authoringCatalog.activeHand});
    const fileName = `${sign.gloss.toLocaleLowerCase('es-CO')}.motion.json`;
    const filePath = path.join(OUTPUT_DIR, fileName);
    const content = `${JSON.stringify(motion)}\n`;
    fs.writeFileSync(filePath, content);
    catalog.entries.push({
      id: `lsc-co-number-${String(sign.number).padStart(2, '0')}`,
      gloss: sign.gloss,
      speechAliases: sign.speechAliases,
      categories: ['numeros_cantidades'],
      lexicalClass: 'numeral',
      motionFormat: 'legacy-json-v2',
      assetName: fileName,
      approvalStatus: sign.status ?? 'owner-approved-prototype',
      ...((sign.status ?? 'owner-approved-prototype') === 'owner-approved-prototype' ? {
        ownerApproval: {
          approvedBy: 'project_owner',
          approvedAt: '2026-11-22',
          scope: 'Prototype release authorization; not professional LSC or regional validation.',
        },
      } : {}),
    });
    process.stdout.write(`${fileName}\t${Buffer.byteLength(content)} bytes\n`);
  });

  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'sign-catalog.json'),
    `${JSON.stringify(catalog, null, 2)}\n`,
  );
}

if (require.main === module) main();

module.exports = {motionFor};

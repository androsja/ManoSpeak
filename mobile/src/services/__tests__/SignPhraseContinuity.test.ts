import {MotionFrame, MotionPoint, SignMotion} from '../CompactSignMotion';
import {coarticulateSignMotion, signPlaybackRange} from '../SignPhraseContinuity';
import {
  blendFacialEdits,
  resolvePhraseFacialProsodyBaseline,
  riggedFacialEditAtFrame,
} from '../AvatarMotionPresentation';

const point = (x: number, y: number, z = 0): MotionPoint => [x, y, z];

function frame(leftHandY?: number, rightHandY?: number): MotionFrame {
  const bodyHands = Array.from({length: 75}, () => point(0, 0));
  bodyHands[11] = point(0.35, 0.4);
  bodyHands[12] = point(0.65, 0.4);
  bodyHands[23] = point(0.4, 0.9);
  bodyHands[24] = point(0.6, 0.9);
  if (leftHandY !== undefined) bodyHands[33] = point(0.35, leftHandY);
  if (rightHandY !== undefined) bodyHands[54] = point(0.65, rightHandY);
  return {bodyHands, face: []};
}

function motion(frames: MotionFrame[]): SignMotion {
  return {fps: 30, frames};
}

describe('sign phrase continuity', () => {
  it('skips only a lower neutral preparation when joining a following sign', () => {
    const frames = [0.84, 0.79, 0.72, 0.64, 0.57, 0.55, 0.58, 0.61, 0.63, 0.64]
      .map(y => frame(y, y));

    expect(signPlaybackRange(motion(frames))).toEqual({
      continuationStartFrame: 3,
      endFrame: 9,
    });
  });

  it('keeps the first frame when the next sign starts in signing space', () => {
    const frames = [0.58, 0.55, 0.52, 0.56].map(y => frame(y));

    expect(signPlaybackRange(motion(frames)).continuationStartFrame).toBe(0);
  });

  it('does not remove a meaningful gesture that remains in lower space', () => {
    const frames = [0.84, 0.82, 0.8, 0.81, 0.83].map((y, index) => frame(y, y + index * 0.005));

    expect(signPlaybackRange(motion(frames)).continuationStartFrame).toBe(0);
  });

  it('ends before a captured return to neutral followed by missing hands', () => {
    const frames = [frame(0.5), frame(0.52), frame(0.62), frame(0.82), frame(), frame()];

    expect(signPlaybackRange(motion(frames)).endFrame).toBe(2);
  });

  it('keeps the complete clip when hands remain captured through its end', () => {
    const frames = [frame(0.5), frame(0.6), frame(0.76), frame(0.82)];

    expect(signPlaybackRange(motion(frames)).endFrame).toBe(3);
  });

  it('joins the next hand near the previous pose and releases the offset smoothly', () => {
    const preceding = frame(0.42);
    const next = motion([frame(0.8), frame(0.72), frame(0.64), frame(0.58), frame(0.55)]);
    const binding = {elbow: 13, wrist: 15, handStart: 33};

    const presented = coarticulateSignMotion(next, preceding, 0, 4, [binding], [binding]);

    expect(presented).not.toBe(next);
    expect(presented.frames[0].bodyHands[33][1]).toBeCloseTo(0.4884, 4);
    expect(presented.frames[1].bodyHands[33][1]).toBeLessThan(next.frames[1].bodyHands[33][1]);
    expect(presented.frames[2].bodyHands[33]).toEqual(next.frames[2].bodyHands[33]);
    expect(next.frames[0].bodyHands[33][1]).toBe(0.8);
  });

  it('preserves a two-handed sign when the preceding sign uses only one hand', () => {
    const target = motion([frame(0.55, 0.55), frame(0.58, 0.58), frame(0.62, 0.62)]);
    const preceding = frame(undefined, 0.42);
    const result = coarticulateSignMotion(
      target,
      preceding,
      0,
      2,
      [
        {elbow: 13, wrist: 15},
        {elbow: 14, wrist: 16, handStart: 54},
      ],
      [
        {elbow: 13, wrist: 15, handStart: 33},
        {elbow: 14, wrist: 16, handStart: 54},
      ],
    );

    expect(result).toBe(target);
    expect(result.frames.map(item => [item.bodyHands[33][1], item.bodyHands[54][1]])).toEqual([
      [0.55, 0.55],
      [0.58, 0.58],
      [0.62, 0.62],
    ]);
  });

  it('trims trailing stroke return on single-hand signs when another sign is queued', () => {
    const frames = [
      1.36, 1.15, 0.85, 0.56, 0.55, 0.55, 0.72, 1.05, 1.25, 1.36,
    ].map(rightY => frame(1.36, rightY));
    const singleHandMotion = {
      ...motion(frames),
      authoring: {strokes: [{fromMs: 100, toMs: 167}]},
    };

    expect(signPlaybackRange(singleHandMotion)).toEqual({
      continuationStartFrame: 3,
      endFrame: 9,
    });
    expect(signPlaybackRange(singleHandMotion, {trimTrailingReturn: true})).toEqual({
      continuationStartFrame: 3,
      endFrame: 5,
    });
  });

  it('keeps an authored downward sign at its low held pose until playback ends', () => {
    const heights = Array.from({length: 25}, (_, index) => {
      if (index <= 6) return 0.814;
      if (index >= 12) return 0.945;
      return 0.814 + ((0.945 - 0.814) * (index - 6)) / 6;
    });
    const hoy = {
      ...motion(heights.map(y => frame(undefined, y))),
      authoring: {strokes: [{fromMs: 200, toMs: 400}]},
    };

    expect(signPlaybackRange(hoy, {trimTrailingReturn: true})).toEqual({
      continuationStartFrame: 0,
      endFrame: 24,
    });
  });

  it('trims neutral return tail without strokes when another sign follows', () => {
    const frames = [
      1.04, 0.82, 0.52, 0.48, 0.5, 0.69, 0.95, 1.04, 1.04,
    ].map(rightY => frame(1.04, rightY));

    expect(signPlaybackRange(motion(frames)).endFrame).toBe(8);
    expect(signPlaybackRange(motion(frames), {trimTrailingReturn: true})).toEqual({
      continuationStartFrame: 2,
      endFrame: 4,
    });
  });

  it('smoothly blends facial prosody across phrases and lets explicit sign keyframes override defaults', () => {
    const whBaseline = resolvePhraseFacialProsodyBaseline('¿CÓMO ESTÁS?');
    expect(whBaseline.browRaise).toBeLessThan(0);

    const yesNoBaseline = resolvePhraseFacialProsodyBaseline('¿Quieres agua?');
    expect(yesNoBaseline.browRaise).toBeGreaterThan(0);

    expect(riggedFacialEditAtFrame(undefined, 0, whBaseline)).toEqual(whBaseline);

    const overridden = riggedFacialEditAtFrame(
      [{frame: 10, transitionFrames: 4, browRaise: 0.6, smile: 0.4}],
      10,
      whBaseline,
    );
    expect(overridden.browRaise).toBeCloseTo(0.6);
    expect(overridden.smile).toBeCloseTo(0.4);

    const mid = blendFacialEdits(whBaseline, overridden, 0.5);
    expect(mid.browRaise).toBeGreaterThan(whBaseline.browRaise);
    expect(mid.browRaise).toBeLessThan(overridden.browRaise);
  });
});

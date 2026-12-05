/** Portrait story frame: width:height = 9:16. */
export const STORY_ASPECT = 9 / 16;

export type StoryCropNatural = { width: number; height: number };
export type StoryCropOffset = { x: number; y: number };
export type StoryCropRect = {
  originX: number;
  originY: number;
  width: number;
  height: number;
};

/** Cover scale so the image fills the frame without blank edges. */
export function coverBaseScale(
  natural: StoryCropNatural,
  frameW: number,
  frameH: number,
): number {
  if (natural.width <= 0 || natural.height <= 0 || frameW <= 0 || frameH <= 0) {
    return 1;
  }
  return Math.max(frameW / natural.width, frameH / natural.height);
}

export function displaySize(
  natural: StoryCropNatural,
  frameW: number,
  frameH: number,
  zoom: number,
): { width: number; height: number; scale: number } {
  const scale = coverBaseScale(natural, frameW, frameH) * Math.max(1, zoom);
  return {
    scale,
    width: natural.width * scale,
    height: natural.height * scale,
  };
}

/** Keep the framed viewport fully covered by the image. */
export function clampStoryOffset(
  offset: StoryCropOffset,
  displayW: number,
  displayH: number,
  frameW: number,
  frameH: number,
): StoryCropOffset {
  const minX = Math.min(0, frameW - displayW);
  const maxX = 0;
  const minY = Math.min(0, frameH - displayH);
  const maxY = 0;
  return {
    x: Math.max(minX, Math.min(maxX, offset.x)),
    y: Math.max(minY, Math.min(maxY, offset.y)),
  };
}

/**
 * Map the on-screen 9:16 frame + cover transform back onto natural image pixels.
 * Matches the CoverReposition cover-crop convention used elsewhere in the app.
 */
export function storyCropRectFromFraming(input: {
  natural: StoryCropNatural;
  frameW: number;
  frameH: number;
  zoom: number;
  offset: StoryCropOffset;
}): StoryCropRect {
  const { natural, frameW, frameH, zoom, offset } = input;
  const { scale } = displaySize(natural, frameW, frameH, zoom);
  const originX = Math.max(0, -offset.x / scale);
  const originY = Math.max(0, -offset.y / scale);
  const width = Math.min(natural.width - originX, frameW / scale);
  const height = Math.min(natural.height - originY, frameH / scale);
  return {
    originX: Math.round(originX),
    originY: Math.round(originY),
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
  };
}

/** Fit a 9:16 frame inside the available stage while staying centered. */
export function fitStoryFrame(
  stageW: number,
  stageH: number,
  aspect: number = STORY_ASPECT,
): { width: number; height: number } {
  if (stageW <= 0 || stageH <= 0) {
    return { width: 0, height: 0 };
  }
  const stageAspect = stageW / stageH;
  if (stageAspect > aspect) {
    const height = stageH;
    return { width: height * aspect, height };
  }
  const width = stageW;
  return { width, height: width / aspect };
}

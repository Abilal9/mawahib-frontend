/**
 * Side menu motion in physical pixels.
 * The panel is anchored to the logical start edge, so translateX is not
 * mirrored again by flex reversal or left/right swapping.
 * English hides off the left. Arabic hides off the right.
 */
export function sidebarClosedOffset(isRtl: boolean, width: number): number {
  return isRtl ? width : -width;
}

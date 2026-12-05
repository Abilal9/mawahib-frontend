import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  LayoutChangeEvent,
  StyleSheet,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { colors } from '../../theme';
import {
  clampStoryOffset,
  displaySize,
  fitStoryFrame,
  storyCropRectFromFraming,
  type StoryCropOffset,
  type StoryCropRect,
} from '../../lib/storyCrop';

type Props = {
  uri: string;
  width?: number | null;
  height?: number | null;
  onFramingChange?: (framing: {
    natural: { width: number; height: number };
    zoom: number;
    offset: StoryCropOffset;
    frameW: number;
    frameH: number;
  }) => void;
};

/**
 * 9:16 cover editor: drag + pinch-zoom. Published crop must use getCropRect().
 */
export default function StoryCropEditor({
  uri,
  width,
  height,
  onFramingChange,
}: Props) {
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(
    width && height && width > 0 && height > 0
      ? { width, height }
      : null,
  );
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<StoryCropOffset>({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const offsetRef = useRef<StoryCropOffset>({ x: 0, y: 0 });
  const pinchStartZoom = useRef(1);
  const panStartOffset = useRef<StoryCropOffset>({ x: 0, y: 0 });

  useEffect(() => {
    if (natural) return;
    Image.getSize(
      uri,
      (w, h) => setNatural({ width: w, height: h }),
      () => setNatural(null),
    );
  }, [uri, natural]);

  const frame = useMemo(
    () => fitStoryFrame(stage.w, stage.h),
    [stage.w, stage.h],
  );

  const sized = useMemo(() => {
    if (!natural || frame.width <= 0) {
      return { scale: 1, width: frame.width, height: frame.height };
    }
    return displaySize(natural, frame.width, frame.height, zoom);
  }, [natural, frame.width, frame.height, zoom]);

  const clamp = useCallback(
    (next: StoryCropOffset, displayW: number, displayH: number) =>
      clampStoryOffset(next, displayW, displayH, frame.width, frame.height),
    [frame.width, frame.height],
  );

  useEffect(() => {
    if (!natural || frame.width <= 0) return;
    const nextSized = displaySize(natural, frame.width, frame.height, zoomRef.current);
    const next = clamp(offsetRef.current, nextSized.width, nextSized.height);
    offsetRef.current = next;
    setOffset(next);
  }, [natural, frame.width, frame.height, clamp]);

  useEffect(() => {
    if (!natural || !onFramingChange || frame.width <= 0) return;
    onFramingChange({
      natural,
      zoom,
      offset,
      frameW: frame.width,
      frameH: frame.height,
    });
  }, [natural, zoom, offset, frame.width, frame.height, onFramingChange]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .onBegin(() => {
        panStartOffset.current = { ...offsetRef.current };
      })
      .onUpdate((event) => {
        if (!natural || frame.width <= 0) return;
        const live = displaySize(natural, frame.width, frame.height, zoomRef.current);
        const next = clamp(
          {
            x: panStartOffset.current.x + event.translationX,
            y: panStartOffset.current.y + event.translationY,
          },
          live.width,
          live.height,
        );
        offsetRef.current = next;
        setOffset(next);
      });

    const pinch = Gesture.Pinch()
      .onBegin(() => {
        pinchStartZoom.current = zoomRef.current;
      })
      .onUpdate((event) => {
        if (!natural || frame.width <= 0) return;
        const nextZoom = Math.max(1, Math.min(4, pinchStartZoom.current * event.scale));
        zoomRef.current = nextZoom;
        setZoom(nextZoom);
        const live = displaySize(natural, frame.width, frame.height, nextZoom);
        const next = clamp(offsetRef.current, live.width, live.height);
        offsetRef.current = next;
        setOffset(next);
      });

    return Gesture.Simultaneous(pan, pinch);
  }, [natural, frame.width, frame.height, clamp]);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width: w, height: h } = event.nativeEvent.layout;
    setStage({ w, h });
  };

  return (
    <View style={styles.stage} onLayout={onLayout}>
      {natural && frame.width > 0 ? (
        <GestureDetector gesture={gesture}>
          <View
            style={[
              styles.frame,
              { width: frame.width, height: frame.height },
            ]}
          >
            <Image
              source={{ uri }}
              style={{
                width: sized.width,
                height: sized.height,
                transform: [
                  { translateX: offset.x },
                  { translateY: offset.y },
                ],
              }}
              resizeMode="stretch"
              accessibilityIgnoresInvertColors
            />
          </View>
        </GestureDetector>
      ) : (
        <ActivityIndicator color={colors.white} />
      )}
    </View>
  );
}

export function cropRectForFraming(input: {
  natural: { width: number; height: number };
  zoom: number;
  offset: StoryCropOffset;
  frameW: number;
  frameH: number;
}): StoryCropRect {
  return storyCropRectFromFraming(input);
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000',
  },
  frame: {
    overflow: 'hidden',
    backgroundColor: '#111',
  },
});

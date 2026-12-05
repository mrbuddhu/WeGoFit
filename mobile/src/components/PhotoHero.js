import React from "react";
import { Image, useWindowDimensions } from "react-native";

// Full-width photo that keeps its own proportions, so nothing is cropped or
// letterboxed and any replacement artwork fits without layout changes.
export default function PhotoHero({ source, style, ...props }) {
  const { width } = useWindowDimensions();
  const size = Image.resolveAssetSource?.(source);
  const ratio = size?.width && size?.height ? size.height / size.width : 1;
  return (
    <Image source={source} resizeMode="cover" fadeDuration={0}
      style={[{ width, height: Math.round(width * ratio) }, style]} {...props} />
  );
}

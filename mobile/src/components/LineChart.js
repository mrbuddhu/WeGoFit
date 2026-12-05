import React, { useState } from "react";
import { View, Text } from "react-native";
import Svg, { Polyline, Circle, Line } from "react-native-svg";
import { useAppearance } from "../contexts/AppearanceContext";
import { ROSE } from "../lib/constants";

const HEIGHT = 120;
const PAD = 8;

// points: [{ label, value }] oldest first. target draws a dashed reference line.
export function LineChart({ points, target, unit = "" }) {
  const appearance = useAppearance();
  const [width, setWidth] = useState(0);
  const muted = appearance.color("#777278", "color");
  if (!points.length) return <Text style={{ color: muted, fontSize: 13, paddingVertical: 12 }}>No entries yet.</Text>;

  const values = points.map(p => p.value).concat(Number.isFinite(target) ? [target] : []);
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const x = i => points.length === 1 ? width / 2 : PAD + (i * (width - PAD * 2)) / (points.length - 1);
  const y = v => HEIGHT - PAD - ((v - min) / span) * (HEIGHT - PAD * 2);

  return (
    <View onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && (
        <Svg width={width} height={HEIGHT}>
          {Number.isFinite(target) && (
            <Line x1={0} x2={width} y1={y(target)} y2={y(target)} stroke="#4CAF50" strokeWidth={1.5} strokeDasharray="6 4" />
          )}
          <Polyline points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")} fill="none" stroke={ROSE} strokeWidth={2.5} />
          {points.map((p, i) => <Circle key={i} cx={x(i)} cy={y(p.value)} r={3.5} fill={ROSE} />)}
        </Svg>
      )}
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ color: muted, fontSize: 11 }}>{points[0].label}</Text>
        {Number.isFinite(target) && <Text style={{ color: muted, fontSize: 11 }}>Target {target}{unit}</Text>}
        <Text style={{ color: muted, fontSize: 11 }}>{points[points.length - 1].label}</Text>
      </View>
    </View>
  );
}

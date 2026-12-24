import { HStack, ScrollView, Text, VStack, ZStack } from "scripting";
import { WeatherIcon } from "./lib/weatherIcon";
import type { IconKind } from "./lib/weatherIcon";

const KINDS: IconKind[] = [
  "sun", "moon", "sunCloud", "moonCloud", "cloud", "rain1",
  "rain2", "rain3", "storm", "snow1", "snow2", "snow3",
  "fog", "haze", "dust", "wind", "alert",
];

function Grid({ scheme, size }: { scheme: "light" | "dark"; size: number }) {
  const rows: IconKind[][] = [];
  for (let i = 0; i < KINDS.length; i += 6) rows.push(KINDS.slice(i, i + 6));
  return (
    <VStack spacing={12} padding={12} alignment="leading">
      {rows.map((row) => (
        <HStack spacing={14}>
          {row.map((k) => (
            <VStack spacing={4} alignment="center">
              <WeatherIcon kind={k} size={size} scheme={scheme} />
              <Text font={8} foregroundStyle={scheme === "dark" ? "#CCCCCC" : "#555555"}>{k}</Text>
            </VStack>
          ))}
        </HStack>
      ))}
    </VStack>
  );
}

export default function View() {
  return (
    <ScrollView background={{ light: "#FFFFFF", dark: "#191B20" }}>
      <VStack spacing={14} padding={16} alignment="leading">
        <Text font={14} fontWeight="bold">浅色 · 56pt</Text>
        <Grid scheme="light" size={56} />
        <Text font={14} fontWeight="bold">浅色 · 22pt（小号组件实际尺寸）</Text>
        <Grid scheme="light" size={22} />
        <Text font={14} fontWeight="bold">深色 · 56pt</Text>
        <ZStack
          background="#191B20"
          clipShape={{ type: "rect", cornerRadius: 16 }}
          padding={6}
        >
          <Grid scheme="dark" size={56} />
        </ZStack>
      </VStack>
    </ScrollView>
  );
}

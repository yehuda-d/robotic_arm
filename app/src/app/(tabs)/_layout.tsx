import { Tabs } from 'expo-router';
import { Gamepad2, House, ListChecks, Settings, Trash2 } from 'lucide-react-native';
import { StyleSheet } from 'react-native';

import { colors, type } from '@/theme/tokens';

const ICON_SIZE = 24;

/** Bottom tabs in RTL reading order: בית · שליטה · משימות · פסולת · הגדרות. */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: colors.navy,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: styles.label,
        tabBarStyle: styles.bar,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'בית', tabBarIcon: ({ color }) => <House size={ICON_SIZE} color={color} /> }}
      />
      <Tabs.Screen
        name="control"
        options={{ title: 'שליטה', tabBarIcon: ({ color }) => <Gamepad2 size={ICON_SIZE} color={color} /> }}
      />
      <Tabs.Screen
        name="tasks"
        options={{ title: 'משימות', tabBarIcon: ({ color }) => <ListChecks size={ICON_SIZE} color={color} /> }}
      />
      <Tabs.Screen
        name="waste"
        options={{ title: 'פסולת', tabBarIcon: ({ color }) => <Trash2 size={ICON_SIZE} color={color} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: 'הגדרות', tabBarIcon: ({ color }) => <Settings size={ICON_SIZE} color={color} /> }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.card, borderTopColor: colors.line, borderTopWidth: 1 },
  label: { fontFamily: type.family.semibold, fontSize: type.size.xs },
});

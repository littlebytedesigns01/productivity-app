import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert } from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { db } from '../../lib/db';
import { Button } from '../../components/ui/Button';
import { Colors, Spacing, Typography, Radius } from '../../constants/theme';

const GOALS = [
  { id: 'focus', label: 'Focus more', emoji: '🎯' },
  { id: 'freelance', label: 'Track freelance hours', emoji: '⏱' },
  { id: 'habits', label: 'Build habits', emoji: '🌱' },
  { id: 'tasks', label: 'Stay on top of tasks', emoji: '✅' },
  { id: 'calm', label: 'Feel less overwhelmed', emoji: '🧘' },
  { id: 'study', label: 'Study smarter', emoji: '📚' },
];

export default function OnboardingScreen() {
  const [step, setStep] = useState(0);
  const [selectedGoals, setSelectedGoals] = useState<string[]>([]);
  const [firstTask, setFirstTask] = useState('');
  const [saving, setSaving] = useState(false);

  function toggleGoal(id: string) {
    setSelectedGoals(prev =>
      prev.includes(id) ? prev.filter(g => g !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  }

  async function finish() {
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // Save goals to user_profiles
    await db('user_profiles').upsert({
      id: user.id,
      goals: selectedGoals,
      name: user.user_metadata?.name ?? '',
      username: user.email?.split('@')[0] ?? '',
    });

    // Create first task if provided
    if (firstTask.trim()) {
      await db('tasks').insert({
        user_id: user.id,
        title: firstTask.trim(),
        priority: 'medium',
        is_recurring: false,
      });
    }

    setSaving(false);
    router.replace('/(tabs)');
  }

  if (step === 0) {
    return (
      <View style={styles.container}>
        <Text style={styles.emoji}>👋</Text>
        <Text style={styles.title}>What are you here for?</Text>
        <Text style={styles.subtitle}>Pick up to 3 goals. We'll tailor your experience.</Text>

        <View style={styles.goalGrid}>
          {GOALS.map(goal => {
            const selected = selectedGoals.includes(goal.id);
            return (
              <TouchableOpacity
                key={goal.id}
                style={[styles.goalChip, selected && styles.goalChipSelected]}
                onPress={() => toggleGoal(goal.id)}
                activeOpacity={0.75}
              >
                <Text style={styles.goalEmoji}>{goal.emoji}</Text>
                <Text style={[styles.goalLabel, selected && styles.goalLabelSelected]}>{goal.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Button
          title="Continue"
          onPress={() => setStep(1)}
          disabled={selectedGoals.length === 0}
          style={styles.cta}
        />
        <Button title="Skip" onPress={() => setStep(1)} variant="ghost" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.emoji}>✏️</Text>
      <Text style={styles.title}>Add your first task</Text>
      <Text style={styles.subtitle}>What's something you need to get done? Even a small one.</Text>

      <TextInput
        style={styles.taskInput}
        value={firstTask}
        onChangeText={setFirstTask}
        placeholder="e.g. Reply to client emails"
        placeholderTextColor={Colors.textSecondary}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={finish}
      />

      <Button title="Let's go →" onPress={finish} loading={saving} style={styles.cta} />
      <Button title="Skip for now" onPress={finish} variant="ghost" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
    padding: Spacing.lg,
    paddingTop: 80,
  },
  emoji: { fontSize: 40, marginBottom: Spacing.md },
  title: { ...Typography.h2, marginBottom: 8 },
  subtitle: { ...Typography.body, color: Colors.textSecondary, marginBottom: Spacing.xl, lineHeight: 22 },
  goalGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: Spacing.xl },
  goalChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  goalChipSelected: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  goalEmoji: { fontSize: 16 },
  goalLabel: { fontSize: 14, fontWeight: '500', color: Colors.textPrimary },
  goalLabelSelected: { color: Colors.accent },
  cta: { marginBottom: Spacing.sm },
  taskInput: {
    height: 56,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.accent,
    backgroundColor: Colors.surface,
    paddingHorizontal: Spacing.md,
    fontSize: 16,
    color: Colors.textPrimary,
    marginBottom: Spacing.xl,
  },
});

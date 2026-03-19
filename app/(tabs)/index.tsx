import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import { useFocusEffect, router } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { db } from '../../lib/db';
import { Task, TimeLog } from '../../lib/types';
import { Card } from '../../components/ui/Card';
import { Colors, Spacing, Typography, Radius } from '../../constants/theme';
import { useAuth } from '../../hooks/useAuth';

export default function DashboardScreen() {
  const { user, signOut } = useAuth();
  const [todayTasks, setTodayTasks] = useState<Task[]>([]);
  const [activeTimer, setActiveTimer] = useState<TimeLog | null>(null);
  const [completedToday, setCompletedToday] = useState(0);
  const [streak, setStreak] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [userName, setUserName] = useState('');

  const today = new Date().toISOString().split('T')[0];

  const load = useCallback(async () => {
    if (!user) return;

    const [tasksRes, timerRes, profileRes, streakRes] = await Promise.all([
      db('tasks')
        .select('*')
        .eq('user_id', user.id)
        .or(`due_date.eq.${today},due_date.is.null`)
        .is('completed_at', null)
        .order('priority', { ascending: false })
        .limit(10),
      db('time_logs')
        .select('*, task:tasks(title)')
        .eq('user_id', user.id)
        .is('ended_at', null)
        .single(),
      db('user_profiles').select('name').eq('id', user.id).single(),
      db('streaks').select('current_streak').eq('user_id', user.id).single(),
    ]);

    if (tasksRes.data) setTodayTasks(tasksRes.data as Task[]);
    setActiveTimer(timerRes.data as TimeLog | null);
    if (profileRes.data) setUserName(profileRes.data.name);
    if (streakRes.data) setStreak(streakRes.data.current_streak);

    // Count completed today
    const { count } = await db('tasks')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('completed_at', `${today}T00:00:00`);
    setCompletedToday(count ?? 0);
  }, [user, today]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function completeTask(taskId: string) {
    await db('tasks').update({ completed_at: new Date().toISOString() }).eq('id', taskId);
    setTodayTasks(prev => prev.filter(t => t.id !== taskId));
    setCompletedToday(n => n + 1);
  }

  const score = todayTasks.length + completedToday === 0
    ? 0
    : Math.round((completedToday / (todayTasks.length + completedToday)) * 100);

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}
    >
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>{greeting()}{userName ? `, ${userName.split(' ')[0]}` : ''} 👋</Text>
          <Text style={styles.date}>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
        </View>
        <TouchableOpacity onPress={signOut} style={styles.avatarBtn}>
          <Text style={styles.avatarText}>{(userName || user?.email || 'U')[0].toUpperCase()}</Text>
        </TouchableOpacity>
      </View>

      {/* Stats row */}
      <View style={styles.statsRow}>
        <Card style={styles.statCard}>
          <Text style={styles.statValue}>{score}%</Text>
          <Text style={styles.statLabel}>Score</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statValue}>{completedToday}</Text>
          <Text style={styles.statLabel}>Done today</Text>
        </Card>
        <Card style={styles.statCard}>
          <Text style={styles.statValue}>{streak}</Text>
          <Text style={styles.statLabel}>🔥 Streak</Text>
        </Card>
      </View>

      {/* Active Timer */}
      {activeTimer && (
        <Card style={styles.timerCard}>
          <View style={styles.timerRow}>
            <View style={styles.timerDot} />
            <View style={{ flex: 1 }}>
              <Text style={styles.timerTitle}>Timer running</Text>
              <Text style={styles.timerTask} numberOfLines={1}>
                {(activeTimer.task as any)?.title ?? 'Free timer'}
              </Text>
            </View>
            <TouchableOpacity onPress={() => router.push('/(tabs)/timer')} style={styles.timerBtn}>
              <Text style={styles.timerBtnText}>View</Text>
            </TouchableOpacity>
          </View>
        </Card>
      )}

      {/* Today's Tasks */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Today's tasks</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)/tasks')}>
            <Text style={styles.seeAll}>See all</Text>
          </TouchableOpacity>
        </View>

        {todayTasks.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text style={styles.emptyEmoji}>🎉</Text>
            <Text style={styles.emptyText}>You're all clear! Add a task to get started.</Text>
          </Card>
        ) : (
          todayTasks.map(task => (
            <TaskRow key={task.id} task={task} onComplete={() => completeTask(task.id)} />
          ))
        )}
      </View>

      {/* Quick add */}
      <TouchableOpacity style={styles.fab} onPress={() => router.push('/(tabs)/tasks')}>
        <Text style={styles.fabText}>+ New task</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

function TaskRow({ task, onComplete }: { task: Task; onComplete: () => void }) {
  const priorityColor = { high: '#D94F4F', medium: Colors.accent, low: Colors.textSecondary }[task.priority];
  return (
    <Card style={styles.taskRow}>
      <TouchableOpacity onPress={onComplete} style={styles.taskCheckbox} activeOpacity={0.7}>
        <View style={[styles.checkbox, { borderColor: priorityColor }]} />
      </TouchableOpacity>
      <Text style={styles.taskTitle} numberOfLines={1}>{task.title}</Text>
      {task.estimated_duration && (
        <Text style={styles.taskDuration}>{task.estimated_duration}m</Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Colors.bg },
  container: { padding: Spacing.md, paddingTop: 56, paddingBottom: 100, gap: Spacing.md },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  greeting: { fontSize: 20, fontWeight: '700', color: Colors.textPrimary },
  date: { ...Typography.bodySmall, marginTop: 2 },
  avatarBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '700', color: Colors.accent },
  statsRow: { flexDirection: 'row', gap: Spacing.sm },
  statCard: { flex: 1, alignItems: 'center', padding: Spacing.md },
  statValue: { fontSize: 22, fontWeight: '700', color: Colors.textPrimary },
  statLabel: { ...Typography.caption, marginTop: 2 },
  timerCard: { backgroundColor: Colors.accentLight, borderColor: Colors.accent },
  timerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  timerDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.accent },
  timerTitle: { fontSize: 12, fontWeight: '500', color: Colors.accent },
  timerTask: { fontSize: 14, fontWeight: '600', color: Colors.textPrimary },
  timerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: Colors.accent,
    borderRadius: Radius.sm,
  },
  timerBtnText: { fontSize: 13, fontWeight: '600', color: '#fff' },
  section: { gap: Spacing.sm },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { ...Typography.h3 },
  seeAll: { fontSize: 13, color: Colors.accent, fontWeight: '500' },
  emptyCard: { alignItems: 'center', padding: Spacing.xl },
  emptyEmoji: { fontSize: 32, marginBottom: Spacing.sm },
  emptyText: { ...Typography.body, color: Colors.textSecondary, textAlign: 'center' },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    marginBottom: 0,
  },
  taskCheckbox: { padding: 4 },
  checkbox: { width: 20, height: 20, borderRadius: 10, borderWidth: 2 },
  taskTitle: { flex: 1, fontSize: 15, color: Colors.textPrimary },
  taskDuration: { fontSize: 12, color: Colors.textSecondary },
  fab: {
    backgroundColor: Colors.accent,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.xl,
    paddingVertical: 14,
    alignSelf: 'center',
    marginTop: Spacing.sm,
  },
  fabText: { fontSize: 15, fontWeight: '600', color: '#fff' },
});

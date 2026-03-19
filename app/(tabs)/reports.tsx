import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { TouchableOpacity } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { db } from '../../lib/db';
import { Card } from '../../components/ui/Card';
import { Colors, Spacing, Typography, Radius } from '../../constants/theme';
import { useAuth } from '../../hooks/useAuth';

type ViewType = 'daily' | 'weekly';

function formatDuration(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

interface DayStats {
  date: string;
  completed: number;
  totalSeconds: number;
}

export default function ReportsScreen() {
  const { user } = useAuth();
  const [view, setView] = useState<ViewType>('daily');
  const [todayStats, setTodayStats] = useState({ completed: 0, totalSeconds: 0, score: 0 });
  const [weekStats, setWeekStats] = useState<DayStats[]>([]);
  const [topCategories, setTopCategories] = useState<{ name: string; colour: string; count: number }[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const today = new Date().toISOString().split('T')[0];

  const load = useCallback(async () => {
    if (!user) return;

    // Today: completed tasks + time logged
    const [completedRes, timeRes] = await Promise.all([
      db('tasks').select('*', { count: 'exact' }).eq('user_id', user.id).gte('completed_at', `${today}T00:00:00`),
      db('time_logs').select('duration_seconds').eq('user_id', user.id).gte('started_at', `${today}T00:00:00`).not('ended_at', 'is', null),
    ]);

    const completed = completedRes.count ?? 0;
    const totalSeconds = (timeRes.data ?? []).reduce((acc: number, l: any) => acc + (l.duration_seconds ?? 0), 0);
    const plannedRes = await db('tasks').select('*', { count: 'exact' }).eq('user_id', user.id).eq('due_date', today);
    const planned = plannedRes.count ?? 0;
    const score = planned === 0 ? 0 : Math.min(100, Math.round((completed / planned) * 100));
    setTodayStats({ completed, totalSeconds, score });

    // Weekly: last 7 days
    const days: DayStats[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      const [c, t] = await Promise.all([
        db('tasks').select('*', { count: 'exact' }).eq('user_id', user.id).gte('completed_at', `${dateStr}T00:00:00`).lt('completed_at', `${dateStr}T23:59:59`),
        db('time_logs').select('duration_seconds').eq('user_id', user.id).gte('started_at', `${dateStr}T00:00:00`).lt('started_at', `${dateStr}T23:59:59`).not('ended_at', 'is', null),
      ]);
      days.push({
        date: dateStr,
        completed: c.count ?? 0,
        totalSeconds: (t.data ?? []).reduce((acc: number, l: any) => acc + (l.duration_seconds ?? 0), 0),
      });
    }
    setWeekStats(days);

    // Top categories this week
    const weekStart = days[0]?.date;
    if (weekStart) {
      const { data: catData } = await supabase
        .from('tasks')
        .select('category:categories(name, colour)')
        .eq('user_id', user.id)
        .not('completed_at', 'is', null)
        .gte('completed_at', `${weekStart}T00:00:00`);

      const catMap: Record<string, { name: string; colour: string; count: number }> = {};
      (catData ?? []).forEach((t: any) => {
        if (t.category) {
          const key = t.category.name;
          catMap[key] = catMap[key]
            ? { ...catMap[key], count: catMap[key].count + 1 }
            : { name: t.category.name, colour: t.category.colour, count: 1 };
        }
      });
      setTopCategories(Object.values(catMap).sort((a, b) => b.count - a.count).slice(0, 5));
    }
  }, [user, today]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const maxCompleted = Math.max(...weekStats.map(d => d.completed), 1);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}
    >
      <Text style={styles.title}>Reports</Text>

      {/* View toggle */}
      <View style={styles.viewToggle}>
        {(['daily', 'weekly'] as ViewType[]).map(v => (
          <TouchableOpacity
            key={v}
            style={[styles.toggleChip, view === v && styles.toggleChipActive]}
            onPress={() => setView(v)}
          >
            <Text style={[styles.toggleText, view === v && styles.toggleTextActive]}>
              {v === 'daily' ? 'Today' : 'This week'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {view === 'daily' ? (
        <>
          {/* Score */}
          <Card style={styles.scoreCard}>
            <Text style={styles.scoreValue}>{todayStats.score}%</Text>
            <Text style={styles.scoreLabel}>Productivity score</Text>
            <Text style={styles.scoreSubtext}>
              {todayStats.completed} task{todayStats.completed !== 1 ? 's' : ''} completed · {formatDuration(todayStats.totalSeconds)} tracked
            </Text>
          </Card>

          {/* Stats */}
          <View style={styles.statsRow}>
            <Card style={styles.statCard}>
              <Text style={styles.statValue}>{todayStats.completed}</Text>
              <Text style={styles.statLabel}>Tasks done</Text>
            </Card>
            <Card style={styles.statCard}>
              <Text style={styles.statValue}>{formatDuration(todayStats.totalSeconds)}</Text>
              <Text style={styles.statLabel}>Time tracked</Text>
            </Card>
          </View>

          {todayStats.completed === 0 && (
            <Card style={styles.emptyCard}>
              <Text style={styles.emptyEmoji}>🌅</Text>
              <Text style={styles.emptyText}>Start completing tasks to see your daily report.</Text>
            </Card>
          )}
        </>
      ) : (
        <>
          {/* Weekly bar chart */}
          <Card style={styles.chartCard}>
            <Text style={styles.chartTitle}>Tasks completed · last 7 days</Text>
            <View style={styles.bars}>
              {weekStats.map((day) => {
                const barHeight = maxCompleted === 0 ? 0 : (day.completed / maxCompleted) * 80;
                const isToday = day.date === today;
                const label = new Date(day.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' });
                return (
                  <View key={day.date} style={styles.barCol}>
                    <Text style={styles.barValue}>{day.completed > 0 ? day.completed : ''}</Text>
                    <View style={styles.barTrack}>
                      <View style={[styles.bar, { height: Math.max(barHeight, 2), backgroundColor: isToday ? Colors.accent : Colors.accentLight }]} />
                    </View>
                    <Text style={[styles.barLabel, isToday && styles.barLabelToday]}>{label}</Text>
                  </View>
                );
              })}
            </View>
          </Card>

          {/* Weekly totals */}
          <View style={styles.statsRow}>
            <Card style={styles.statCard}>
              <Text style={styles.statValue}>{weekStats.reduce((a, d) => a + d.completed, 0)}</Text>
              <Text style={styles.statLabel}>Total tasks</Text>
            </Card>
            <Card style={styles.statCard}>
              <Text style={styles.statValue}>{formatDuration(weekStats.reduce((a, d) => a + d.totalSeconds, 0))}</Text>
              <Text style={styles.statLabel}>Total tracked</Text>
            </Card>
          </View>

          {/* Top categories */}
          {topCategories.length > 0 && (
            <Card>
              <Text style={styles.chartTitle}>Top categories this week</Text>
              <View style={{ gap: 10, marginTop: Spacing.sm }}>
                {topCategories.map(cat => (
                  <View key={cat.name} style={styles.categoryRow}>
                    <View style={[styles.categoryDot, { backgroundColor: cat.colour }]} />
                    <Text style={styles.categoryName}>{cat.name}</Text>
                    <Text style={styles.categoryCount}>{cat.count} tasks</Text>
                  </View>
                ))}
              </View>
            </Card>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: Colors.bg },
  container: { padding: Spacing.md, paddingTop: 56, paddingBottom: 100, gap: Spacing.md },
  title: { ...Typography.h2 },
  viewToggle: { flexDirection: 'row', gap: Spacing.sm },
  toggleChip: { paddingHorizontal: 20, paddingVertical: 8, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  toggleChipActive: { backgroundColor: Colors.accentLight, borderColor: Colors.accent },
  toggleText: { fontSize: 14, fontWeight: '500', color: Colors.textSecondary },
  toggleTextActive: { color: Colors.accent },
  scoreCard: { alignItems: 'center', padding: Spacing.xl },
  scoreValue: { fontSize: 56, fontWeight: '700', color: Colors.accent },
  scoreLabel: { ...Typography.h3, marginTop: 4 },
  scoreSubtext: { ...Typography.bodySmall, marginTop: 6, textAlign: 'center' },
  statsRow: { flexDirection: 'row', gap: Spacing.sm },
  statCard: { flex: 1, alignItems: 'center', padding: Spacing.md },
  statValue: { fontSize: 24, fontWeight: '700', color: Colors.textPrimary },
  statLabel: { ...Typography.caption, marginTop: 4 },
  emptyCard: { alignItems: 'center', padding: Spacing.xl },
  emptyEmoji: { fontSize: 36, marginBottom: Spacing.sm },
  emptyText: { ...Typography.body, color: Colors.textSecondary, textAlign: 'center' },
  chartCard: { padding: Spacing.md },
  chartTitle: { fontSize: 13, fontWeight: '600', color: Colors.textSecondary, marginBottom: Spacing.md },
  bars: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 120 },
  barCol: { flex: 1, alignItems: 'center', gap: 4 },
  barValue: { fontSize: 10, color: Colors.textSecondary, height: 14 },
  barTrack: { width: '60%', height: 80, justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 4, minHeight: 2 },
  barLabel: { fontSize: 10, color: Colors.textSecondary, fontWeight: '500' },
  barLabelToday: { color: Colors.accent, fontWeight: '700' },
  categoryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  categoryDot: { width: 10, height: 10, borderRadius: 5 },
  categoryName: { flex: 1, fontSize: 14, color: Colors.textPrimary },
  categoryCount: { fontSize: 13, color: Colors.textSecondary },
});

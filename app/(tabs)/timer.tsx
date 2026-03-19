import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal, FlatList,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { db } from '../../lib/db';
import { Task, TimeLog } from '../../lib/types';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Colors, Spacing, Typography, Radius } from '../../constants/theme';
import { useAuth } from '../../hooks/useAuth';

type TimerMode = 'free' | 'pomodoro';

const POMODORO_WORK = 25 * 60;
const POMODORO_BREAK = 5 * 60;

function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function formatDuration(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}h ${m % 60}m`;
  return `${m}m`;
}

export default function TimerScreen() {
  const { user } = useAuth();
  const [mode, setMode] = useState<TimerMode>('free');
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [pomodoroPhase, setPomodoroPhase] = useState<'work' | 'break'>('work');
  const [pomodoroRemaining, setPomodoroRemaining] = useState(POMODORO_WORK);
  const [pomodoroCount, setPomodoroCount] = useState(0);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [logs, setLogs] = useState<TimeLog[]>([]);
  const [showTaskPicker, setShowTaskPicker] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [activeLogId, setActiveLogId] = useState<string | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const startedAtRef = useRef<string | null>(null);

  useFocusEffect(useCallback(() => {
    loadTasks();
    loadLogs();
    checkActiveTimer();
  }, [user]));

  async function loadTasks() {
    if (!user) return;
    const { data } = await db('tasks').select('*').eq('user_id', user.id).is('completed_at', null).order('created_at', { ascending: false }).limit(50);
    setTasks((data ?? []) as Task[]);
  }

  async function loadLogs() {
    if (!user) return;
    const { data } = await db('time_logs').select('*, task:tasks(title)').eq('user_id', user.id).not('ended_at', 'is', null).order('started_at', { ascending: false }).limit(20);
    setLogs((data ?? []) as TimeLog[]);
  }

  async function checkActiveTimer() {
    if (!user) return;
    const { data } = await db('time_logs').select('*').eq('user_id', user.id).is('ended_at', null).single();
    if (data) {
      setActiveLogId(data.id);
      setRunning(true);
      startedAtRef.current = data.started_at;
      const sec = Math.floor((Date.now() - new Date(data.started_at).getTime()) / 1000);
      setElapsed(sec);
    }
  }

  useEffect(() => {
    if (running) {
      intervalRef.current = setInterval(() => {
        setElapsed(e => e + 1);
        if (mode === 'pomodoro') {
          setPomodoroRemaining(r => {
            if (r <= 1) {
              // Phase switch
              const nextPhase = pomodoroPhase === 'work' ? 'break' : 'work';
              setPomodoroPhase(nextPhase);
              if (nextPhase === 'work') setPomodoroCount(c => c + 1);
              return nextPhase === 'work' ? POMODORO_WORK : POMODORO_BREAK;
            }
            return r - 1;
          });
        }
      }, 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
    }
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, [running, mode, pomodoroPhase]);

  async function startTimer() {
    if (!user) return;
    const now = new Date().toISOString();
    startedAtRef.current = now;
    const { data } = await db('time_logs').insert({
      user_id: user.id,
      task_id: selectedTask?.id ?? undefined,
      started_at: now,
    }).select().single();
    if (data) setActiveLogId(data.id);
    setElapsed(0);
    if (mode === 'pomodoro') { setPomodoroPhase('work'); setPomodoroRemaining(POMODORO_WORK); }
    setRunning(true);
  }

  async function stopTimer() {
    setRunning(false);
    if (!activeLogId) return;
    const now = new Date().toISOString();
    await db('time_logs').update({ ended_at: now, duration_seconds: elapsed }).eq('id', activeLogId);
    setActiveLogId(null);

    // Accuracy feedback
    if (selectedTask?.estimated_duration) {
      const estimatedSec = selectedTask.estimated_duration * 60;
      const diff = Math.abs(elapsed - estimatedSec) / estimatedSec;
      // Will show coaching card in future iteration
    }
    loadLogs();
  }

  function pauseTimer() {
    setRunning(!running);
  }

  if (focusMode) {
    return (
      <View style={styles.focusContainer}>
        <TouchableOpacity style={styles.focusExit} onPress={() => setFocusMode(false)}>
          <Text style={styles.focusExitText}>✕</Text>
        </TouchableOpacity>
        {selectedTask && <Text style={styles.focusTaskName}>{selectedTask.title}</Text>}
        <Text style={styles.focusTime}>{formatTime(elapsed)}</Text>
        {mode === 'pomodoro' && (
          <Text style={styles.focusPhase}>
            {pomodoroPhase === 'work' ? '🎯 Focus' : '☕ Break'} · Round {pomodoroCount + 1}
          </Text>
        )}
        <View style={styles.focusControls}>
          <TouchableOpacity style={styles.focusBtn} onPress={pauseTimer}>
            <Text style={styles.focusBtnText}>{running ? '⏸' : '▶'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.focusBtn, styles.focusStopBtn]} onPress={() => { stopTimer(); setFocusMode(false); }}>
            <Text style={styles.focusBtnText}>⏹</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title}>Timer</Text>
        {running && (
          <TouchableOpacity style={styles.focusModeBtn} onPress={() => setFocusMode(true)}>
            <Text style={styles.focusModeBtnText}>Focus view</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Mode toggle */}
        <View style={styles.modeRow}>
          {(['free', 'pomodoro'] as TimerMode[]).map(m => (
            <TouchableOpacity
              key={m}
              style={[styles.modeChip, mode === m && styles.modeChipActive]}
              onPress={() => { if (!running) setMode(m); }}
            >
              <Text style={[styles.modeText, mode === m && styles.modeTextActive]}>
                {m === 'free' ? '⏱ Free' : '🍅 Pomodoro'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Task selector */}
        <TouchableOpacity style={styles.taskSelector} onPress={() => setShowTaskPicker(true)}>
          <Text style={styles.taskSelectorLabel}>Linked task</Text>
          <Text style={styles.taskSelectorValue} numberOfLines={1}>
            {selectedTask ? selectedTask.title : 'None (free timer)'}
          </Text>
          <Text style={styles.taskSelectorArrow}>›</Text>
        </TouchableOpacity>

        {/* Timer display */}
        <View style={styles.timerDisplay}>
          {mode === 'pomodoro' ? (
            <>
              <Text style={styles.pomodoroPhase}>
                {pomodoroPhase === 'work' ? '🎯 Focus time' : '☕ Break time'}
              </Text>
              <Text style={styles.timerText}>{formatTime(pomodoroRemaining)}</Text>
              <Text style={styles.timerSub}>Round {pomodoroCount + 1} · Total: {formatTime(elapsed)}</Text>
            </>
          ) : (
            <Text style={styles.timerText}>{formatTime(elapsed)}</Text>
          )}
        </View>

        {/* Controls */}
        <View style={styles.controls}>
          {!running && elapsed === 0 ? (
            <TouchableOpacity style={styles.startBtn} onPress={startTimer}>
              <Text style={styles.startBtnText}>▶ Start</Text>
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity style={styles.pauseBtn} onPress={pauseTimer}>
                <Text style={styles.pauseBtnText}>{running ? '⏸ Pause' : '▶ Resume'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.stopBtn} onPress={stopTimer}>
                <Text style={styles.stopBtnText}>⏹ Stop</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* History */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Recent sessions</Text>
          {logs.length === 0 ? (
            <Text style={styles.emptyText}>No sessions yet.</Text>
          ) : (
            logs.map(log => (
              <Card key={log.id} style={styles.logRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.logTask}>{(log.task as any)?.title ?? 'Free timer'}</Text>
                  <Text style={styles.logMeta}>
                    {new Date(log.started_at).toLocaleDateString()} · {formatDuration(log.duration_seconds ?? 0)}
                  </Text>
                </View>
                <Text style={styles.logDuration}>{formatDuration(log.duration_seconds ?? 0)}</Text>
              </Card>
            ))
          )}
        </View>
      </ScrollView>

      {/* Task Picker Modal */}
      <Modal visible={showTaskPicker} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowTaskPicker(false)}>
        <View style={picker.container}>
          <View style={picker.header}>
            <Text style={picker.title}>Select task</Text>
            <TouchableOpacity onPress={() => setShowTaskPicker(false)}><Text style={picker.close}>✕</Text></TouchableOpacity>
          </View>
          <FlatList
            data={[null, ...tasks]}
            keyExtractor={(item) => item?.id ?? 'free'}
            contentContainerStyle={{ padding: Spacing.md }}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[picker.item, selectedTask?.id === item?.id && picker.itemActive]}
                onPress={() => { setSelectedTask(item); setShowTaskPicker(false); }}
              >
                <Text style={picker.itemText}>{item ? item.title : 'None (free timer)'}</Text>
                {selectedTask?.id === item?.id && <Text>✓</Text>}
              </TouchableOpacity>
            )}
          />
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: Spacing.md, paddingTop: 56 },
  title: { ...Typography.h2 },
  focusModeBtn: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: Colors.accentLight, borderRadius: Radius.full },
  focusModeBtnText: { fontSize: 13, color: Colors.accent, fontWeight: '500' },
  scroll: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 100 },
  modeRow: { flexDirection: 'row', gap: Spacing.sm },
  modeChip: { flex: 1, paddingVertical: 10, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border, alignItems: 'center', backgroundColor: Colors.surface },
  modeChipActive: { backgroundColor: Colors.accentLight, borderColor: Colors.accent },
  modeText: { fontSize: 14, fontWeight: '500', color: Colors.textSecondary },
  modeTextActive: { color: Colors.accent },
  taskSelector: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, padding: Spacing.md, gap: Spacing.sm },
  taskSelectorLabel: { fontSize: 12, color: Colors.textSecondary, fontWeight: '500', marginRight: 4 },
  taskSelectorValue: { flex: 1, fontSize: 14, color: Colors.textPrimary },
  taskSelectorArrow: { fontSize: 20, color: Colors.textSecondary },
  timerDisplay: { alignItems: 'center', paddingVertical: Spacing.xl },
  pomodoroPhase: { fontSize: 16, fontWeight: '500', color: Colors.textSecondary, marginBottom: Spacing.sm },
  timerText: { fontSize: 72, fontWeight: '200', color: Colors.textPrimary, letterSpacing: -2 },
  timerSub: { fontSize: 13, color: Colors.textSecondary, marginTop: Spacing.sm },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.md },
  startBtn: { paddingHorizontal: Spacing.xxl, paddingVertical: 16, backgroundColor: Colors.accent, borderRadius: Radius.full },
  startBtnText: { fontSize: 18, fontWeight: '600', color: '#fff' },
  pauseBtn: { paddingHorizontal: Spacing.xl, paddingVertical: 14, backgroundColor: Colors.surface, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.accent },
  pauseBtnText: { fontSize: 16, fontWeight: '600', color: Colors.accent },
  stopBtn: { paddingHorizontal: Spacing.xl, paddingVertical: 14, backgroundColor: '#D94F4F20', borderRadius: Radius.full, borderWidth: 1, borderColor: '#D94F4F' },
  stopBtnText: { fontSize: 16, fontWeight: '600', color: '#D94F4F' },
  section: { gap: Spacing.sm },
  sectionTitle: { ...Typography.h3 },
  emptyText: { ...Typography.bodySmall },
  logRow: { flexDirection: 'row', alignItems: 'center', padding: Spacing.md },
  logTask: { fontSize: 14, fontWeight: '500', color: Colors.textPrimary },
  logMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  logDuration: { fontSize: 16, fontWeight: '600', color: Colors.textSecondary },
  // Focus Mode
  focusContainer: { flex: 1, backgroundColor: '#1A1814', justifyContent: 'center', alignItems: 'center' },
  focusExit: { position: 'absolute', top: 56, right: Spacing.lg },
  focusExitText: { fontSize: 22, color: '#ffffff80' },
  focusTaskName: { fontSize: 16, color: '#ffffff80', marginBottom: Spacing.sm, textAlign: 'center', paddingHorizontal: Spacing.xl },
  focusTime: { fontSize: 96, fontWeight: '100', color: '#fff', letterSpacing: -4 },
  focusPhase: { fontSize: 16, color: '#ffffff80', marginTop: Spacing.sm },
  focusControls: { flexDirection: 'row', gap: Spacing.lg, marginTop: Spacing.xl },
  focusBtn: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#ffffff20', alignItems: 'center', justifyContent: 'center' },
  focusStopBtn: { backgroundColor: '#D94F4F40' },
  focusBtnText: { fontSize: 26 },
});

const picker = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: Spacing.md, paddingTop: Spacing.lg },
  title: { ...Typography.h3 },
  close: { fontSize: 18, color: Colors.textSecondary },
  item: { padding: Spacing.md, borderRadius: Radius.md, marginBottom: Spacing.sm, backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  itemText: { fontSize: 15, color: Colors.textPrimary },
});

import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal,
  TextInput, Alert, RefreshControl, Switch,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { db } from '../../lib/db';
import { Task, Subtask, Category, Priority } from '../../lib/types';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Colors, Spacing, Typography, Radius } from '../../constants/theme';
import { useAuth } from '../../hooks/useAuth';

const PRIORITY_LABELS: Record<Priority, string> = { high: '🔴 High', medium: '🟡 Medium', low: '🟢 Low' };
const PRIORITY_COLORS: Record<Priority, string> = { high: '#D94F4F', medium: Colors.accent, low: '#4CAF7D' };

export default function TasksScreen() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [filter, setFilter] = useState<'all' | 'today' | 'completed'>('all');
  const [calmMode, setCalmMode] = useState(false);
  const [calmTaskIds, setCalmTaskIds] = useState<string[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editTask, setEditTask] = useState<Task | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const today = new Date().toISOString().split('T')[0];

  const loadTasks = useCallback(async () => {
    if (!user) return;
    let query = db('tasks').select('*, category:categories(*)').eq('user_id', user.id);
    if (filter === 'today') query = query.eq('due_date', today).is('completed_at', null);
    else if (filter === 'completed') query = query.not('completed_at', 'is', null);
    else query = query.is('completed_at', null);
    const { data } = await query.order('created_at', { ascending: false });
    setTasks((data ?? []) as Task[]);
  }, [user, filter, today]);

  const loadCategories = useCallback(async () => {
    if (!user) return;
    const { data } = await db('categories').select('*').eq('user_id', user.id);
    setCategories((data ?? []) as Category[]);
  }, [user]);

  useFocusEffect(useCallback(() => {
    loadTasks();
    loadCategories();
  }, [loadTasks, loadCategories]));

  async function onRefresh() {
    setRefreshing(true);
    await loadTasks();
    setRefreshing(false);
  }

  async function completeTask(taskId: string) {
    await db('tasks').update({ completed_at: new Date().toISOString() }).eq('id', taskId);
    setTasks(prev => prev.filter(t => t.id !== taskId));
  }

  async function deleteTask(taskId: string) {
    Alert.alert('Delete task', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive', onPress: async () => {
          await db('tasks').delete().eq('id', taskId);
          setTasks(prev => prev.filter(t => t.id !== taskId));
        },
      },
    ]);
  }

  const displayedTasks = calmMode
    ? tasks.filter(t => calmTaskIds.includes(t.id))
    : tasks;

  return (
    <View style={styles.root}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Tasks</Text>
        <View style={styles.headerRight}>
          <TouchableOpacity
            style={[styles.calmBtn, calmMode && styles.calmBtnActive]}
            onPress={() => {
              if (!calmMode && calmTaskIds.length === 0) {
                Alert.alert('Calm Mode', 'Select up to 3 tasks to focus on, then tap Calm Mode.');
                return;
              }
              setCalmMode(!calmMode);
            }}
          >
            <Text style={[styles.calmBtnText, calmMode && styles.calmBtnTextActive]}>
              {calmMode ? '✨ Calm' : 'Calm Mode'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.addBtn} onPress={() => { setEditTask(null); setShowAddModal(true); }}>
            <Text style={styles.addBtnText}>+</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Calm Mode banner */}
      {calmMode && (
        <View style={styles.calmBanner}>
          <Text style={styles.calmBannerText}>
            Focusing on {calmTaskIds.length} task{calmTaskIds.length !== 1 ? 's' : ''}. Everything else is hidden.
          </Text>
          <TouchableOpacity onPress={() => { setCalmMode(false); setCalmTaskIds([]); }}>
            <Text style={styles.calmBannerExit}>Exit</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Filters */}
      {!calmMode && (
        <View style={styles.filters}>
          {(['all', 'today', 'completed'] as const).map(f => (
            <TouchableOpacity
              key={f}
              style={[styles.filterChip, filter === f && styles.filterChipActive]}
              onPress={() => setFilter(f)}
            >
              <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>
                {f.charAt(0).toUpperCase() + f.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}
      >
        {displayedTasks.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyEmoji}>📋</Text>
            <Text style={styles.emptyText}>No tasks here.</Text>
          </View>
        ) : (
          displayedTasks.map(task => (
            <TaskCard
              key={task.id}
              task={task}
              calmMode={calmMode}
              selected={calmTaskIds.includes(task.id)}
              onToggleCalm={() => {
                setCalmTaskIds(prev =>
                  prev.includes(task.id)
                    ? prev.filter(id => id !== task.id)
                    : prev.length < 3 ? [...prev, task.id] : prev
                );
              }}
              onComplete={() => completeTask(task.id)}
              onEdit={() => { setEditTask(task); setShowAddModal(true); }}
              onDelete={() => deleteTask(task.id)}
            />
          ))
        )}
      </ScrollView>

      <TaskModal
        visible={showAddModal}
        task={editTask}
        categories={categories}
        userId={user?.id ?? ''}
        onClose={() => setShowAddModal(false)}
        onSave={() => { setShowAddModal(false); loadTasks(); }}
      />
    </View>
  );
}

// ─── TaskCard ───────────────────────────────────────────────
function TaskCard({
  task, calmMode, selected, onToggleCalm, onComplete, onEdit, onDelete,
}: {
  task: Task;
  calmMode: boolean;
  selected: boolean;
  onToggleCalm: () => void;
  onComplete: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);

  async function loadSubtasks() {
    const { data } = await db('subtasks').select('*').eq('task_id', task.id).order('sort_order');
    setSubtasks((data ?? []) as Subtask[]);
  }

  async function toggleSubtask(subtask: Subtask) {
    const val = subtask.completed_at ? null : new Date().toISOString();
    await db('subtasks').update({ completed_at: val }).eq('id', subtask.id);
    setSubtasks(prev => prev.map(s => s.id === subtask.id ? { ...s, completed_at: val ?? undefined } : s));
  }

  const priorityColor = PRIORITY_COLORS[task.priority];

  return (
    <Card style={[styles.taskCard, selected ? styles.taskCardSelected : undefined] as any}>
      <TouchableOpacity
        style={styles.taskMain}
        onPress={() => { setExpanded(!expanded); if (!expanded) loadSubtasks(); }}
        activeOpacity={0.8}
        onLongPress={calmMode ? onToggleCalm : undefined}
      >
        <View style={styles.taskLeft}>
          {calmMode ? (
            <TouchableOpacity onPress={onToggleCalm} style={styles.calmCheck}>
              <Text>{selected ? '✅' : '⬜'}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={onComplete} style={styles.checkBtn}>
              <View style={[styles.check, { borderColor: priorityColor }]} />
            </TouchableOpacity>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.taskTitle} numberOfLines={2}>{task.title}</Text>
            <View style={styles.taskMeta}>
              <Text style={styles.metaText}>{PRIORITY_LABELS[task.priority]}</Text>
              {task.due_date && <Text style={styles.metaText}>📅 {task.due_date}</Text>}
              {task.estimated_duration && <Text style={styles.metaText}>⏱ {task.estimated_duration}m</Text>}
              {task.category && (
                <View style={[styles.categoryBadge, { backgroundColor: task.category.colour + '30' }]}>
                  <Text style={[styles.categoryText, { color: task.category.colour }]}>{task.category.name}</Text>
                </View>
              )}
              {task.is_recurring && <Text style={styles.metaText}>🔁 Recurring</Text>}
            </View>
          </View>
        </View>

        {!calmMode && (
          <View style={styles.taskActions}>
            <TouchableOpacity onPress={onEdit} style={styles.actionBtn}>
              <Text style={styles.actionIcon}>✏️</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={onDelete} style={styles.actionBtn}>
              <Text style={styles.actionIcon}>🗑</Text>
            </TouchableOpacity>
          </View>
        )}
      </TouchableOpacity>

      {expanded && subtasks.length > 0 && (
        <View style={styles.subtaskList}>
          {subtasks.map(s => (
            <TouchableOpacity key={s.id} style={styles.subtaskRow} onPress={() => toggleSubtask(s)}>
              <Text>{s.completed_at ? '✅' : '⬜'}</Text>
              <Text style={[styles.subtaskTitle, s.completed_at && styles.subtaskDone]}>{s.title}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </Card>
  );
}

// ─── TaskModal ──────────────────────────────────────────────
function TaskModal({
  visible, task, categories, userId, onClose, onSave,
}: {
  visible: boolean;
  task: Task | null;
  categories: Category[];
  userId: string;
  onClose: () => void;
  onSave: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [estimatedDuration, setEstimatedDuration] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceRule, setRecurrenceRule] = useState('');
  const [subtaskTitles, setSubtaskTitles] = useState<string[]>(['']);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDescription(task.description ?? '');
      setPriority(task.priority);
      setDueDate(task.due_date ?? '');
      setEstimatedDuration(task.estimated_duration ? String(task.estimated_duration) : '');
      setCategoryId(task.category_id);
      setIsRecurring(task.is_recurring);
      setRecurrenceRule(task.recurrence_rule ?? '');
    } else {
      setTitle(''); setDescription(''); setPriority('medium');
      setDueDate(''); setEstimatedDuration(''); setCategoryId(undefined);
      setIsRecurring(false); setRecurrenceRule(''); setSubtaskTitles(['']);
    }
  }, [task, visible]);

  async function save() {
    if (!title.trim()) { Alert.alert('Title required'); return; }
    setSaving(true);

    const payload = {
      user_id: userId,
      title: title.trim(),
      description: description.trim() || undefined,
      priority,
      due_date: dueDate || undefined,
      estimated_duration: estimatedDuration ? parseInt(estimatedDuration) : undefined,
      category_id: categoryId,
      is_recurring: isRecurring,
      recurrence_rule: isRecurring ? recurrenceRule : undefined,
    };

    let taskId = task?.id;
    if (task) {
      await db('tasks').update(payload).eq('id', task.id);
    } else {
      const { data } = await db('tasks').insert(payload).select().single();
      taskId = data?.id;
    }

    // Save subtasks (only for new tasks)
    if (!task && taskId) {
      const validSubtasks = subtaskTitles.filter(t => t.trim());
      if (validSubtasks.length > 0) {
        await db('subtasks').insert(
          validSubtasks.map((t, i) => ({ task_id: taskId!, title: t.trim(), sort_order: i }))
        );
      }
    }

    setSaving(false);
    onSave();
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={modal.container}>
        <View style={modal.handle} />
        <View style={modal.header}>
          <Text style={modal.title}>{task ? 'Edit task' : 'New task'}</Text>
          <TouchableOpacity onPress={onClose}><Text style={modal.close}>✕</Text></TouchableOpacity>
        </View>

        <ScrollView style={modal.scroll} contentContainerStyle={modal.scrollContent} keyboardShouldPersistTaps="handled">
          <Input label="Title" value={title} onChangeText={setTitle} placeholder="What needs to be done?" autoFocus={!task} />
          <Input label="Description (optional)" value={description} onChangeText={setDescription} placeholder="Add details..." multiline style={{ height: 80, paddingTop: 10 }} />

          {/* Priority */}
          <Text style={modal.fieldLabel}>Priority</Text>
          <View style={modal.row}>
            {(['high', 'medium', 'low'] as Priority[]).map(p => (
              <TouchableOpacity
                key={p}
                style={[modal.priorityChip, priority === p && { backgroundColor: PRIORITY_COLORS[p] + '20', borderColor: PRIORITY_COLORS[p] }]}
                onPress={() => setPriority(p)}
              >
                <Text style={[modal.priorityText, priority === p && { color: PRIORITY_COLORS[p] }]}>{PRIORITY_LABELS[p]}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Input label="Due date (YYYY-MM-DD)" value={dueDate} onChangeText={setDueDate} placeholder="2026-03-25" keyboardType="numbers-and-punctuation" />
          <Input label="Estimated duration (minutes)" value={estimatedDuration} onChangeText={setEstimatedDuration} placeholder="30" keyboardType="number-pad" />

          {/* Category */}
          {categories.length > 0 && (
            <>
              <Text style={modal.fieldLabel}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: Spacing.md }}>
                <View style={modal.row}>
                  <TouchableOpacity
                    style={[modal.categoryChip, !categoryId && modal.categoryChipActive]}
                    onPress={() => setCategoryId(undefined)}
                  >
                    <Text style={modal.categoryText}>None</Text>
                  </TouchableOpacity>
                  {categories.map(cat => (
                    <TouchableOpacity
                      key={cat.id}
                      style={[modal.categoryChip, categoryId === cat.id && { backgroundColor: cat.colour + '20', borderColor: cat.colour }]}
                      onPress={() => setCategoryId(cat.id)}
                    >
                      <Text style={[modal.categoryText, categoryId === cat.id && { color: cat.colour }]}>{cat.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            </>
          )}

          {/* Recurring */}
          <View style={modal.switchRow}>
            <Text style={modal.fieldLabel}>Recurring task</Text>
            <Switch value={isRecurring} onValueChange={setIsRecurring} trackColor={{ true: Colors.accent }} />
          </View>
          {isRecurring && (
            <Input label="Recurrence (daily / weekly / monthly)" value={recurrenceRule} onChangeText={setRecurrenceRule} placeholder="daily" />
          )}

          {/* Subtasks (new tasks only) */}
          {!task && (
            <>
              <Text style={modal.fieldLabel}>Subtasks</Text>
              {subtaskTitles.map((s, i) => (
                <View key={i} style={modal.subtaskRow}>
                  <TextInput
                    style={modal.subtaskInput}
                    value={s}
                    onChangeText={v => setSubtaskTitles(prev => prev.map((t, j) => j === i ? v : t))}
                    placeholder={`Step ${i + 1}`}
                    placeholderTextColor={Colors.textSecondary}
                    returnKeyType="next"
                    onSubmitEditing={() => setSubtaskTitles(prev => [...prev, ''])}
                  />
                </View>
              ))}
              <TouchableOpacity onPress={() => setSubtaskTitles(prev => [...prev, ''])} style={modal.addSubtask}>
                <Text style={modal.addSubtaskText}>+ Add step</Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>

        <View style={modal.footer}>
          <Button title="Cancel" onPress={onClose} variant="secondary" style={{ flex: 1 }} />
          <Button title={task ? 'Save changes' : 'Add task'} onPress={save} loading={saving} style={{ flex: 1 }} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: Spacing.md, paddingTop: 56 },
  title: { ...Typography.h2 },
  headerRight: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' },
  calmBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  calmBtnActive: { backgroundColor: Colors.authTint, borderColor: '#9B8EC4' },
  calmBtnText: { fontSize: 13, fontWeight: '500', color: Colors.textSecondary },
  calmBtnTextActive: { color: '#7B6BA8' },
  addBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.accent, alignItems: 'center', justifyContent: 'center' },
  addBtnText: { fontSize: 22, color: '#fff', lineHeight: 26 },
  calmBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: Colors.authTint, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  calmBannerText: { fontSize: 13, color: '#7B6BA8' },
  calmBannerExit: { fontSize: 13, color: '#7B6BA8', fontWeight: '700' },
  filters: { flexDirection: 'row', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
  filterChip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  filterChipActive: { backgroundColor: Colors.accentLight, borderColor: Colors.accent },
  filterText: { fontSize: 13, fontWeight: '500', color: Colors.textSecondary },
  filterTextActive: { color: Colors.accent },
  scroll: { flex: 1 },
  scrollContent: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: 100 },
  empty: { alignItems: 'center', marginTop: 80 },
  emptyEmoji: { fontSize: 40, marginBottom: Spacing.sm },
  emptyText: { ...Typography.body, color: Colors.textSecondary },
  taskCard: { padding: 0, overflow: 'hidden' },
  taskCardSelected: { borderColor: '#9B8EC4', backgroundColor: Colors.authTint },
  taskMain: { flexDirection: 'row', alignItems: 'flex-start', padding: Spacing.md },
  taskLeft: { flex: 1, flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  checkBtn: { padding: 2, marginTop: 2 },
  calmCheck: { padding: 2, marginTop: 2 },
  check: { width: 20, height: 20, borderRadius: 10, borderWidth: 2 },
  taskTitle: { fontSize: 15, fontWeight: '500', color: Colors.textPrimary, marginBottom: 4 },
  taskMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  metaText: { fontSize: 11, color: Colors.textSecondary },
  categoryBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  categoryText: { fontSize: 11, fontWeight: '500' },
  taskActions: { flexDirection: 'row', gap: 4 },
  actionBtn: { padding: 4 },
  actionIcon: { fontSize: 16 },
  subtaskList: { borderTopWidth: 1, borderTopColor: Colors.border, padding: Spacing.md, gap: 8 },
  subtaskRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  subtaskTitle: { fontSize: 13, color: Colors.textPrimary },
  subtaskDone: { textDecorationLine: 'line-through', color: Colors.textSecondary },
});

const modal = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.bg },
  handle: { width: 40, height: 4, backgroundColor: Colors.border, borderRadius: 2, alignSelf: 'center', marginTop: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: Spacing.md, paddingTop: Spacing.sm },
  title: { ...Typography.h3 },
  close: { fontSize: 18, color: Colors.textSecondary, padding: 4 },
  scroll: { flex: 1 },
  scrollContent: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 40 },
  fieldLabel: { fontSize: 13, fontWeight: '500', color: Colors.textSecondary, marginBottom: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  priorityChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border },
  priorityText: { fontSize: 13, fontWeight: '500', color: Colors.textSecondary },
  categoryChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface },
  categoryChipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  categoryText: { fontSize: 13, fontWeight: '500', color: Colors.textSecondary },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  subtaskRow: { marginBottom: 4 },
  subtaskInput: { height: 40, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.surface, paddingHorizontal: Spacing.md, fontSize: 14, color: Colors.textPrimary },
  addSubtask: { paddingVertical: 8 },
  addSubtaskText: { fontSize: 14, color: Colors.accent, fontWeight: '500' },
  footer: { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.surface },
});

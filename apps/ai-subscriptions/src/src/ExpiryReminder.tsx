import { useCallback, useEffect, useState } from 'react';
import { Button, HelpTip, Panel, SettingsRow, Text, ToolbarActions, useToast } from '@xyzos/desk-ui';
import { listSchedules, pauseSchedule, setupSchedule, type ScheduleTask } from './bridge';
import type { Messages } from './locale';

/** 与清单 backend.schedule_actions 中的名称一致。 */
const ACTION = 'check-due';

/** 到期提醒的时间。应用不计时，只请系统打开窗口，时间和执行结果都从系统读取。 */
export function ExpiryReminder({ t, locale }: { t: Messages; locale: string }) {
  const toast = useToast();
  // undefined 表示不能使用定时任务，或者还没有读到。
  const [tasks, setTasks] = useState<ScheduleTask[]>();
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const { available, tasks: saved } = await listSchedules();
      setTasks(available ? saved.filter((task) => task.action === ACTION) : undefined);
    } catch {
      setTasks(undefined);
    }
  }, []);

  // 任务也可以在系统设置里修改，回到应用时重新读取。
  useEffect(() => {
    void refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  async function act(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      await work();
    } catch (failure) {
      toast.notify({ tone: 'error', title: failure instanceof Error ? failure.message : t.reminderFailed });
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  if (!tasks) return null;
  const [task] = tasks;
  const at = (time: number) =>
    new Date(time).toLocaleString(locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const status = !task
    ? t.reminderOff
    : task.state === 'enabled'
      ? t.reminderNext(task.when, task.nextAt ? at(task.nextAt) : '—')
      : { paused: t.reminderPaused, attention: t.reminderAttention, ended: t.reminderEnded }[task.state];
  const last =
    task?.last && ['failed', 'unknown'].includes(task.last.state)
      ? t.reminderFailed
      : task?.last?.summary && t.reminderLast(at(task.last.finishedAt), task.last.summary);

  return (
    <Panel
      data-guide="settings-reminder"
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span>{t.reminderTitle}</span>
          <HelpTip text={t.reminderTip} />
        </span>
      }
    >
      <SettingsRow grouped label={status}>
        <ToolbarActions>
          {task?.state === 'enabled' && (
            <Button type="button" variant="quiet" disabled={busy} onClick={() => void act(() => pauseSchedule(task.id))}>
              {t.reminderPause}
            </Button>
          )}
          <Button
            type="button"
            icon="calendar-days"
            disabled={busy}
            onClick={() =>
              void act(() =>
                task ? setupSchedule({}, task.id) : setupSchedule({ action: ACTION, rule: { type: 'daily', time: '09:00' } }),
              )
            }
          >
            {task ? t.reminderEdit : t.reminderSet}
          </Button>
        </ToolbarActions>
      </SettingsRow>
      {last && (
        <Text size="sm" tone="muted">
          {last}
        </Text>
      )}
    </Panel>
  );
}

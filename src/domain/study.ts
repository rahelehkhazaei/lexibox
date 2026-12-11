import type { Data, Stamp } from './model';

export function allowance(data: Data, day: string, language: string) {
  const today = data.study.filter((record) => record.day === day);
  const total = today.reduce((sum, item) => sum + item.seconds, 0);
  const used = today.filter((item) => item.language === language).reduce((sum, item) => sum + item.seconds, 0);
  const target = (data.settings.allowances[language] ?? 8) * 60;
  return { used, target, total, remaining: Math.max(0, Math.min(target - used, data.settings.dailyMinutes * 60 - total)) };
}

export function addStudyTime(data: Data, stamp: Stamp, language: string, seconds: number): Data {
  const add = Math.min(Math.floor(seconds), allowance(data, stamp.day, language).remaining);
  if (add < 1) return data;
  const id = JSON.stringify([stamp.day, language]);
  const current = data.study.find((item) => item.id === id);
  return { ...data, study: [...data.study.filter((item) => item.id !== id), { id, day: stamp.day, language, seconds: (current?.seconds ?? 0) + add }] };
}

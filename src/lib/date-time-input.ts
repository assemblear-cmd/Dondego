export function splitDateTimeInput(value: string): { date: string; time: string } {
  if (!value) return { date: '', time: '' };
  const [date = '', rawTime = ''] = value.split('T');
  const time = rawTime.slice(0, 5);
  return { date, time };
}

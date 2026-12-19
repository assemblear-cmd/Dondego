import { redirect } from 'next/navigation';

// The per-event organizer dashboard is the canonical management view.
export default async function EventDashboardPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  redirect(`/organizer/events/${params.id}`);
}

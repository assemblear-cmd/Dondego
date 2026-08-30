import { redirect } from 'next/navigation';

// The ticket list now sits as a tab next to the organizer tabs, so buyers reach
// it through the same "My events" door. Old links — checkout confirmation,
// bookmarks — land there instead of on a second, identical list.
export default function AccountTicketsPage() {
  redirect('/organizer/tickets');
}

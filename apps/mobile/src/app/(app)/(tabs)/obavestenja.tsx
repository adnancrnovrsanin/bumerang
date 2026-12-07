import { ComingSoonTab } from '@/components/coming-soon-tab';

export default function NotificationsTabScreen() {
  return (
    <ComingSoonTab
      title="Obaveštenja"
      description="Ovde će ti uskoro stizati podsetnici za preuzimanje i vraćanje opreme i važne vesti o tvojim rezervacijama."
      icon={{ ios: 'bell', android: 'notifications', web: 'notifications' }}
    />
  );
}

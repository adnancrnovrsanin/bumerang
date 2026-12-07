import { ComingSoonTab } from '@/components/coming-soon-tab';

export default function ReservationsTabScreen() {
  return (
    <ComingSoonTab
      title="Moje rezervacije"
      description="Ovde ćeš uskoro pratiti svoje rezervacije opreme, menjati primerke kad prethodnik kasni i potvrđivati preuzimanje."
      icon={{ ios: 'calendar', android: 'calendar_month', web: 'calendar_month' }}
    />
  );
}

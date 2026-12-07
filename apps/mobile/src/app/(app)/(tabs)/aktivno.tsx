import { ComingSoonTab } from '@/components/coming-soon-tab';

export default function ActiveRentalTabScreen() {
  return (
    <ComingSoonTab
      title="Aktivno iznajmljivanje"
      description="Ovde ćeš uskoro pratiti opremu koja je trenutno kod tebe, produžavati termin i potvrđivati vraćanje."
      icon={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
    />
  );
}

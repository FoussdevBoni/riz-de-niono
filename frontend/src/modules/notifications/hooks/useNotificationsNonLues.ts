import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EVENEMENT_NOTIFICATIONS_LUES, notificationService } from '../services/notificationService';

const cleNotifications = ['notifications', 'non-lues'];

export function useNotificationsNonLues(actif: boolean, cle: string): number {
  const client = useQueryClient();
  const { data } = useQuery({
    queryKey: [...cleNotifications, cle],
    queryFn: ({ signal }) => notificationService.lister(true, signal),
    enabled: actif,
    refetchInterval: 60_000,
    retry: false,
  });
  useEffect(() => {
    if (!actif) return;
    const relire = () => { void client.invalidateQueries({ queryKey: cleNotifications }); };
    window.addEventListener(EVENEMENT_NOTIFICATIONS_LUES, relire);
    return () => window.removeEventListener(EVENEMENT_NOTIFICATIONS_LUES, relire);
  }, [actif, client]);
  return actif ? data?.non_lues ?? 0 : 0;
}

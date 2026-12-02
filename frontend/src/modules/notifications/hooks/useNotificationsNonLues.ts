import { useEffect, useState } from 'react';

import { EVENEMENT_NOTIFICATIONS_LUES, notificationService } from '../services/notificationService';

const INTERVALLE = 60_000;

/**
 * Nombre de notifications non lues pour l'en-tête : relu à chaque changement de page, toutes les minutes
 * tant que l'onglet est visible, et après une lecture. Une erreur réseau laisse simplement le dernier compte.
 */
export function useNotificationsNonLues(actif: boolean, cle: string): number {
  const [nombre, setNombre] = useState(0);

  useEffect(() => {
    if (!actif) return undefined;
    const controleur = new AbortController();
    const relire = () => {
      if (document.visibilityState !== 'visible') return;
      notificationService
        .lister(true, controleur.signal)
        .then((reponse) => setNombre(reponse.non_lues))
        .catch(() => undefined);
    };
    relire();
    const minuterie = window.setInterval(relire, INTERVALLE);
    window.addEventListener(EVENEMENT_NOTIFICATIONS_LUES, relire);
    document.addEventListener('visibilitychange', relire);
    return () => {
      controleur.abort();
      window.clearInterval(minuterie);
      window.removeEventListener(EVENEMENT_NOTIFICATIONS_LUES, relire);
      document.removeEventListener('visibilitychange', relire);
    };
  }, [actif, cle]);

  return actif ? nombre : 0;
}

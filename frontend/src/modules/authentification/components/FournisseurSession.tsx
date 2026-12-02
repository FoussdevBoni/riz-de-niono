import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { Profil } from '../../profil/types/profilTypes';
import { ContexteSession, type EtatSession, type ValeurSession } from '../hooks/contexteSession';
import { authentificationService } from '../services/authentificationService';

/**
 * Tient la session de l'application : relit la session portée par le cookie au démarrage,
 * et repasse à l'état déconnecté (session expirée) dès que l'API refuse la session.
 */
export function FournisseurSession({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [etat, setEtat] = useState<EtatSession>('chargement');
  const [profil, setProfil] = useState<Profil | null>(null);
  const [sessionExpiree, setSessionExpiree] = useState(false);

  useEffect(() => {
    authentificationService.surSessionInvalide(() => {
      client.clear();
      setProfil(null);
      setEtat('deconnecte');
      setSessionExpiree(true);
    });
    let actif = true;
    authentificationService
      .restaurerSession()
      .then((lu) => {
        if (!actif) return;
        setProfil(lu);
        setEtat(lu ? 'connecte' : 'deconnecte');
      })
      .catch(() => {
        if (actif) setEtat('deconnecte');
      });
    return () => {
      actif = false;
    };
  }, [client]);

  const connecter = useCallback(async (email: string, motDePasse: string) => {
    const connecte = await authentificationService.connecter(email, motDePasse);
    setProfil(connecte);
    setEtat('connecte');
    setSessionExpiree(false);
    return connecte;
  }, []);

  const deconnecter = useCallback(async () => {
    try {
      await authentificationService.deconnecter();
    } finally {
      client.clear();
      setProfil(null);
      setEtat('deconnecte');
      setSessionExpiree(false);
    }
  }, [client]);

  const valeur = useMemo<ValeurSession>(
    () => ({ etat, profil, sessionExpiree, connecter, deconnecter, mettreAJourProfil: setProfil }),
    [etat, profil, sessionExpiree, connecter, deconnecter],
  );
  return <ContexteSession.Provider value={valeur}>{children}</ContexteSession.Provider>;
}

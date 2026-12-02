import { useCallback, useId, type DependencyList } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

/** Erreur renvoyée par un service : statut HTTP et code de l'API quand ils existent. */
type ErreurRequete = Error & { statut?: number; code?: string };

export interface EtatRequete<T> {
  donnees: T | null;
  erreur: ErreurRequete | null;
  chargement: boolean;
  recharger: () => void;
}

/**
 * État de chargement d'un appel de service (jamais d'appel HTTP direct ici).
 * L'appel précédent est abandonné quand les dépendances changent.
 */
export function useRequete<T>(charger: (signal: AbortSignal) => Promise<T>, dependances: DependencyList): EtatRequete<T> {
  const instance = useId();
  const requete = useQuery({
    queryKey: ['ecran', instance, ...dependances],
    queryFn: async ({ signal }) => (await charger(signal)) ?? null,
    placeholderData: keepPreviousData,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const { refetch } = requete;
  const recharger = useCallback(() => { void refetch(); }, [refetch]);
  return {
    donnees: requete.data ?? null,
    erreur: requete.error,
    chargement: requete.isFetching,
    recharger,
  };
}

import { useMutation } from '@tanstack/react-query';
import type { ApiSite } from '../types/site';

export function useEnvoiPublic(api: ApiSite | undefined, type: string) {
  return useMutation({
    mutationFn: async ({ cle, donnees }: { cle: string; donnees: Record<string, unknown> }) => {
      if (!api) throw new Error('Service momentanément indisponible.');
      const resultat = await api<{ reference: string }>(type, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': cle },
        body: JSON.stringify(donnees),
      });
      if (!resultat) throw new Error('Réponse du serveur indisponible.');
      return resultat;
    },
  });
}

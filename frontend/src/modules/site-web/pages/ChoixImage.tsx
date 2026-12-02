import { ChampSelection } from '../../../components/ChampSelection';
import type { MediaSite } from '../types/siteTypes';

/** Choix d'une image de la médiathèque (ou aucune). */
export function ChoixImage({ libelle, valeur, medias, onChange, disabled }: { libelle: string; valeur?: string | null; medias: MediaSite[]; onChange: (id: string | null) => void; disabled?: boolean }) {
  return (
    <ChampSelection
      libelle={libelle}
      value={valeur ?? ''}
      disabled={disabled}
      libelleVide="Aucune image"
      onChange={(event) => onChange(event.target.value || null)}
      options={medias.map((media) => ({ valeur: media._id, libelle: media.nom }))}
    />
  );
}

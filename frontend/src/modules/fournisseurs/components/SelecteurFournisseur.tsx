import { useEffect, useState } from 'react';

import { Alerte } from '../../../components/Alerte';
import { ChampFormulaire } from '../../../components/ChampFormulaire';
import { ChampSelection } from '../../../components/ChampSelection';
import { messageErreur } from '../../../utils/erreurs';
import { fournisseurService } from '../services/fournisseurService';
import type { Fournisseur } from '../types/fournisseurTypes';

/**
 * Choix du fournisseur ou création rapide sans quitter le formulaire (CDC §05). Les fiches proches (même
 * téléphone, nom proche) sont proposées avant de créer ; la fiche créée est aussitôt sélectionnée.
 */
export function SelecteurFournisseur({
  fournisseurs,
  fournisseurId,
  onChange,
  peutCreer,
  erreur,
}: {
  fournisseurs: Fournisseur[];
  fournisseurId: string;
  onChange: (id: string) => void;
  peutCreer: boolean;
  erreur?: string | null;
}) {
  const [creation, setCreation] = useState(false);
  const [nom, setNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [proches, setProches] = useState<{ _id: string; nom: string; raisons: string[] }[]>([]);
  const [ajoutes, setAjoutes] = useState<Fournisseur[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const [erreurCreation, setErreurCreation] = useState('');

  useEffect(() => {
    const nomSaisi = nom.trim();
    const telephoneSaisi = telephone.trim();
    if (!creation || (nomSaisi.length < 3 && telephoneSaisi.length < 8)) {
      setProches([]);
      return undefined;
    }
    const controle = new AbortController();
    const delai = window.setTimeout(() => {
      fournisseurService
        .rapprocher({ nom: nomSaisi || undefined, telephone: telephoneSaisi || undefined }, controle.signal)
        .then((resultat) => setProches(resultat.items))
        .catch(() => setProches([]));
    }, 350);
    return () => {
      controle.abort();
      window.clearTimeout(delai);
    };
  }, [creation, nom, telephone]);

  async function creer() {
    setEnvoi(true);
    setErreurCreation('');
    try {
      const fournisseur = await fournisseurService.creer({ nom: nom.trim(), telephone: telephone.trim() || null });
      setAjoutes((avant) => [...avant, fournisseur]);
      onChange(fournisseur._id);
      setCreation(false);
      setNom('');
      setTelephone('');
    } catch (cause) {
      setErreurCreation(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  if (creation) {
    return (
      <fieldset className="champ champ-cases">
        <legend className="champ__libelle">Nouveau fournisseur</legend>
        {erreurCreation && <Alerte ton="erreur">{erreurCreation}</Alerte>}
        <div className="grille-champs">
          <ChampFormulaire libelle="Nom ou entreprise" required maxLength={150} value={nom} onChange={(e) => setNom(e.target.value)} />
          <ChampFormulaire libelle="Téléphone" inputMode="tel" maxLength={30} value={telephone} onChange={(e) => setTelephone(e.target.value)} />
        </div>
        {proches.length > 0 && (
          <Alerte titre="Fournisseur déjà enregistré ?">
            {proches.map((proche) => (
              <button
                key={proche._id}
                type="button"
                className="bouton bouton--secondaire bouton--petit"
                onClick={() => {
                  onChange(proche._id);
                  setCreation(false);
                }}
              >
                Choisir {proche.nom} ({proche.raisons.join(', ')})
              </button>
            ))}
          </Alerte>
        )}
        <div className="formulaire__actions">
          <button type="button" className="bouton bouton--fantome-sombre bouton--petit" onClick={() => setCreation(false)}>
            Choisir un fournisseur existant
          </button>
          <button type="button" className="bouton bouton--secondaire bouton--petit" disabled={envoi || !nom.trim()} onClick={() => void creer()}>
            {envoi ? 'Création…' : 'Créer le fournisseur'}
          </button>
        </div>
      </fieldset>
    );
  }

  const tous = [...fournisseurs, ...ajoutes.filter((ajoute) => !fournisseurs.some((f) => f._id === ajoute._id))];
  const options = tous.filter((f) => f.actif || f._id === fournisseurId).map((f) => ({ valeur: f._id, libelle: f.telephone ? `${f.nom} · ${f.telephone}` : f.nom }));
  return (
    <div className="champ">
      <ChampSelection
        libelle="Fournisseur"
        required
        options={options}
        value={fournisseurId}
        onChange={(e) => onChange(e.target.value)}
        erreur={erreur ?? undefined}
        aide={tous.length === 0 && !peutCreer ? 'Aucun fournisseur accessible.' : undefined}
      />
      {peutCreer && (
        <button type="button" className="bouton bouton--fantome-sombre bouton--petit" onClick={() => setCreation(true)}>
          Nouveau fournisseur
        </button>
      )}
    </div>
  );
}

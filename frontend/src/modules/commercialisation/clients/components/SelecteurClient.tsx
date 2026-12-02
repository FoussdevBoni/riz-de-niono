import { useEffect, useState } from 'react';

import { Alerte } from '../../../../components/Alerte';
import { ChampFormulaire } from '../../../../components/ChampFormulaire';
import { ChampSelection } from '../../../../components/ChampSelection';
import { clientService } from '../services/clientService';
import type { Client } from '../types/clientTypes';

export interface NouveauClient {
  nom: string;
  telephone: string;
}

/**
 * Choix du client ou création rapide sans quitter le formulaire (CDC §03). Les clients existants proches
 * (même téléphone, nom proche) sont proposés pendant la saisie ; le rapprochement n'est jamais imposé.
 */
export function SelecteurClient({
  clients,
  clientId,
  onClient,
  nouveau,
  onNouveau,
  peutCreer,
  erreur,
}: {
  clients: Client[];
  clientId: string;
  onClient: (id: string) => void;
  nouveau: NouveauClient | null;
  onNouveau: (nouveau: NouveauClient | null) => void;
  peutCreer: boolean;
  erreur?: string | null;
}) {
  const [proches, setProches] = useState<{ _id: string; nom: string; raisons: string[] }[]>([]);
  const nom = nouveau?.nom.trim() ?? '';
  const telephone = nouveau?.telephone.trim() ?? '';

  useEffect(() => {
    if (!nouveau || (nom.length < 3 && telephone.length < 8)) {
      setProches([]);
      return;
    }
    const controle = new AbortController();
    const delai = window.setTimeout(() => {
      clientService
        .rapprocher({ nom: nom || undefined, telephone: telephone || undefined }, controle.signal)
        .then((resultat) => setProches(resultat.items))
        .catch(() => setProches([]));
    }, 350);
    return () => {
      controle.abort();
      window.clearTimeout(delai);
    };
  }, [nouveau, nom, telephone]);

  if (nouveau) {
    return (
      <fieldset className="champ champ-cases">
        <legend className="champ__libelle">Nouveau client</legend>
        <div className="grille-champs">
          <ChampFormulaire libelle="Nom ou entreprise" required value={nouveau.nom} onChange={(e) => onNouveau({ ...nouveau, nom: e.target.value })} erreur={erreur ?? undefined} />
          <ChampFormulaire libelle="Téléphone" inputMode="tel" value={nouveau.telephone} onChange={(e) => onNouveau({ ...nouveau, telephone: e.target.value })} />
        </div>
        {proches.length > 0 && (
          <Alerte titre="Client déjà enregistré ?">
            {proches.map((proche) => (
              <button
                key={proche._id}
                type="button"
                className="bouton bouton--secondaire bouton--petit"
                onClick={() => {
                  onNouveau(null);
                  onClient(proche._id);
                }}
              >
                Choisir {proche.nom} ({proche.raisons.join(', ')})
              </button>
            ))}
          </Alerte>
        )}
        <button type="button" className="bouton bouton--fantome-sombre bouton--petit" onClick={() => onNouveau(null)}>
          Choisir un client existant
        </button>
      </fieldset>
    );
  }

  const options = clients.filter((client) => client.actif || client._id === clientId).map((client) => ({ valeur: client._id, libelle: client.telephone ? `${client.nom} · ${client.telephone}` : client.nom }));
  return (
    <div className="champ">
      <ChampSelection libelle="Client" required options={options} value={clientId} onChange={(e) => onClient(e.target.value)} erreur={erreur ?? undefined} />
      {peutCreer && (
        <button type="button" className="bouton bouton--fantome-sombre bouton--petit" onClick={() => onNouveau({ nom: '', telephone: '' })}>
          Nouveau client
        </button>
      )}
    </div>
  );
}

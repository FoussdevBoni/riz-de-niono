import { Search } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { BlocRequete } from '../../components/BlocRequete';
import { ChampFormulaire } from '../../components/ChampFormulaire';
import { EnTetePage } from '../../components/EnTetePage';
import { EtatVide } from '../../components/EtatVide';
import { useRequete } from '../../hooks/useRequete';
import { rechercheService, type ResultatRecherche } from '../../modules/recherche/services/rechercheService';

/** Recherche globale : clients, fournisseurs, produits, devis, commandes, livraisons, ventes et achats autorisés. */
export function RecherchePage() {
  const [parametres, setParametres] = useSearchParams();
  const q = parametres.get('q') ?? '';
  const [saisie, setSaisie] = useState(q);
  const requete = useRequete((signal) => (q.length < 2 ? Promise.resolve({ items: [] as ResultatRecherche[] }) : rechercheService.rechercher(q, signal)), [q]);

  const groupes = new Map<string, ResultatRecherche[]>();
  for (const resultat of requete.donnees?.items ?? []) groupes.set(resultat.type, [...(groupes.get(resultat.type) ?? []), resultat]);

  return (
    <section>
      <EnTetePage titre="Rechercher" sousTitre="Nom, référence, téléphone ou e-mail" />
      <form
        className="panneau formulaire"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setParametres({ q: saisie.trim() });
        }}
      >
        <div className="grille-champs">
          <ChampFormulaire autoFocus libelle="Rechercher" type="search" value={saisie} minLength={2} maxLength={80} onChange={(event) => setSaisie(event.target.value)} />
        </div>
        <div className="formulaire__actions">
          <button type="submit" className="bouton" disabled={saisie.trim().length < 2}>
            <Search size={16} aria-hidden="true" /> Rechercher
          </button>
        </div>
      </form>
      {q.length >= 2 && (
        <BlocRequete {...requete} cartes={0} libelleChargement="Recherche en cours…">
          {({ items }) =>
            items.length ? (
              <>
                {[...groupes.entries()].map(([type, resultats]) => (
                  <section key={type} className="panneau">
                    <h2 className="panneau__titre">{type}</h2>
                    <ul className="liste-a-traiter">
                      {resultats.map((resultat) => (
                        <li key={resultat.lien + resultat.libelle}>
                          <Link to={resultat.lien}>
                            <strong>{resultat.libelle}</strong>
                            {resultat.detail && <span className="texte-doux">{resultat.detail}</span>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </>
            ) : (
              <EtatVide titre="Aucun résultat" icone={Search}>
                Essayez un autre nom, une référence ou un numéro de téléphone.
              </EtatVide>
            )
          }
        </BlocRequete>
      )}
    </section>
  );
}
